import { Address, Cell, loadTransaction } from '@ton/core';
import axios from 'axios';
import { PaymentLedger } from './paymentLedger.js';
import { toncenterRead } from './toncenterTransport.js';
import dotenv from 'dotenv';
dotenv.config();

type Cursor = { lt: string; hash: string };
export function decodeDeposit(raw: any, treasury: Address) {
  const tx = loadTransaction(Cell.fromBase64(raw.data).beginParse());
  const info = tx.inMessage?.info;
  const desc = tx.description;
  if (desc.type !== 'generic' || desc.aborted || desc.destroyed || desc.bouncePhase ||
      desc.computePhase.type !== 'vm' || !desc.computePhase.success ||
      (desc.actionPhase && !desc.actionPhase.success) ||
      !info || info.type !== 'internal' || info.bounced || !info.dest.equals(treasury)) return null;
  const body = tx.inMessage!.body.beginParse();
  if (body.remainingBits < 32 || body.loadUint(32) !== 0) return null;
  let invoice: string;
  try { invoice = body.loadStringTail(); } catch { return null; }
  if (!/^DA:[a-f0-9]{48}$/.test(invoice)) return null;
  const amount = Number(info.value.coins);
  if (!Number.isSafeInteger(amount) || amount <= 0) return null;
  const hash = tx.hash().toString('base64');
  if (hash !== raw.transaction_id?.hash || tx.lt.toString() !== raw.transaction_id?.lt)
    throw new Error('Transaction identity mismatch');
  return { hash, lt: tx.lt.toString(), amount, invoice };
}

export async function scanDeposits(ledger: PaymentLedger, treasury: Address, base: string) {
  const page = async (cursor?: Cursor) => {
    const url = new URL(base + '/getTransactions');
    url.searchParams.set('address', treasury.toRawString());
    url.searchParams.set('limit', '100');
    url.searchParams.set('archival', 'true');
    if (cursor) { url.searchParams.set('lt', cursor.lt); url.searchParams.set('hash', cursor.hash); }
    const result = await toncenterRead(url.toString());
    if (!result?.ok || !Array.isArray(result.result)) throw new Error('Invalid TON Center response');
    return result.result as any[];
  };
  const id = (r: any): Cursor => {
    const x = r?.transaction_id;
    if (!x || !/^\d+$/.test(x.lt) || typeof x.hash !== 'string') throw new Error('Invalid transaction cursor');
    return { lt: x.lt, hash: x.hash };
  };
  const first = await page();
  if (!first.length) return;
  const newest = JSON.stringify(id(first[0]));
  const saved = ledger.cursor();
  // First run establishes a baseline. No invoices can exist before initialization.
  if (!saved) { ledger.setInitialCursor(newest); return; }
  if (saved === newest) return;
  const collected: any[] = [];
  let current = first;
  let found = false;
  let previousPageEnd = '';
  for (let n = 0; n < 1000; n++) {
    for (const row of current) {
      if (JSON.stringify(id(row)) === saved) { found = true; break; }
      if (!collected.length || JSON.stringify(id(collected[collected.length-1])) !== JSON.stringify(id(row)))
        collected.push(row);
    }
    if (found) break;
    if (!current.length) break;
    const end = id(current[current.length - 1]);
    const endKey = JSON.stringify(end);
    if (endKey === previousPageEnd) break;
    previousPageEnd = endKey;
    current = await page(end);
  }
  if (!found) throw new Error('Scanner gap detected. Cursor retained for reconciliation.');
  const deposits = collected.reverse().map(r => decodeDeposit(r, treasury)).filter((r): r is NonNullable<typeof r> => r !== null);
  ledger.applyBatch(saved, newest, deposits);
}

export class BicycleClient {
  constructor(private url: string, private token: string) {
    const u = new URL(url);
    if (!token || !['127.0.0.1', 'localhost', 'payment-processor'].includes(u.hostname))
      throw new Error('Bicycle must be configured on a private host');
  }
  async send(id: string, user: string, destination: string, amount: number) {
    return axios.post(this.url + '/v1/withdrawal/send', {
      user_id: user, query_id: id, currency: 'TON', amount, destination, comment: id
    }, { headers: { Authorization: 'Bearer ' + this.token }, timeout: 15000, maxRedirects: 0 });
  }
  async status(id: string) {
    return (await axios.get(this.url + '/v1/withdrawal/status', {
      params: { id }, headers: { Authorization: 'Bearer ' + this.token }, timeout: 15000, maxRedirects: 0
    })).data;
  }
}

export async function processWithdrawals(ledger: PaymentLedger, bicycle: BicycleClient) {
  for (const wd of ledger.pending()) {
    if (wd.status === 'queued') {
      if (!ledger.claim(wd.id)) continue;
      try {
        await bicycle.send(wd.id, wd.user_id, wd.destination, wd.net);
        ledger.mark(wd.id, 'processing');
      } catch {
        // A timeout may happen after acceptance. Never send a new payment ID.
        ledger.mark(wd.id, 'processing');
      }
    }
    try {
      const response = await bicycle.status(wd.id);
      const status = response?.data?.status ?? response?.status;
      if (status === 'processed') ledger.mark(wd.id, 'paid');
      else if (status === 'failed') ledger.mark(wd.id, 'review');
    } catch { /* retain for reconciliation */ }
  }
}

async function main() {
  if (process.env.PAYMENT_WORKER_ENABLED !== 'true') throw new Error('Payment worker is disabled');
  const treasury = Address.parse(process.env.PAYMENT_TREASURY_ADDRESS || '');
  const network = process.env.TON_NETWORK;
  if (network !== 'testnet' && network !== 'mainnet') throw new Error('Set TON_NETWORK explicitly');
  const base = network === 'testnet' ? 'https://testnet.toncenter.com/api/v2' : 'https://toncenter.com/api/v2';
  const ledger = new PaymentLedger(process.env.PAYMENT_LEDGER_PATH || './payments.sqlite');
  const bicycle = process.env.BICYCLE_URL && process.env.BICYCLE_API_TOKEN
    ? new BicycleClient(process.env.BICYCLE_URL, process.env.BICYCLE_API_TOKEN) : null;
  let stopping = false;
  process.on('SIGTERM', () => { stopping = true; });
  process.on('SIGINT', () => { stopping = true; });
  try {
    while (!stopping) {
      try {
        await scanDeposits(ledger, treasury, base);
        if (bicycle && process.env.BICYCLE_WITHDRAWALS_ENABLED === 'true') await processWithdrawals(ledger, bicycle);
      } catch (e) { console.error('[Payments] Worker cycle failed:', e instanceof Error ? e.message : 'unknown error'); }
      await new Promise(resolve => setTimeout(resolve, 15000));
    }
  } finally { ledger.close(); }
}
if (process.argv[1] && /paymentWorker\.(ts|js)$/.test(process.argv[1])) {
  void main().catch(e => { console.error(e.message); process.exitCode = 1; });
}
