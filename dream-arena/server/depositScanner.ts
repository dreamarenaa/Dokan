import { Address, Cell } from '@ton/core';
import { type Checkpoint, type InboxRow, type Scope, DepositStore } from './depositStore.js';
import { toncenterRead, configuredFailover } from './toncenterTransport.js';

const MAX_LT = (1n << 64n) - 1n;
export function logicalTime(value: unknown): string {
  if (typeof value !== 'string' || !/^\d{1,20}$/.test(value) || BigInt(value)>MAX_LT)
    throw new Error('Invalid logical time');
  return BigInt(value).toString();
}
export function normalizeHash(value: unknown): string {
  if (typeof value !== 'string') throw new Error('Invalid transaction hash');
  if (/^[a-fA-F0-9]{64}$/.test(value)) return value.toLowerCase();
  if (!/^[a-zA-Z0-9+/_-]{43}=?$/.test(value)) throw new Error('Invalid transaction hash');
  const bytes=Buffer.from(value,'base64');
  if (bytes.length!==32 || bytes.toString('base64').replace(/=+$/,'') !== value.replace(/-/g,'+').replace(/_/g,'/').replace(/=+$/,''))
    throw new Error('Invalid transaction hash');
  return bytes.toString('hex');
}
function rawAddress(value: unknown): string | null {
  try { return typeof value === 'string' ? Address.parse(value).toRawString() : null; } catch { return null; }
}
function invoiceComment(body: unknown): string | null {
  try {
    if (typeof body !== 'string' || body.length>8192) return null;
    const slice=Cell.fromBase64(body).beginParse();
    if (slice.remainingBits<32 || slice.loadUint(32)!==0) return null;
    const text=slice.loadStringTail();
    return /^DA:[a-f0-9]{48}$/.test(text) ? text : null;
  } catch { return null; }
}
export function decodeV3Transaction(tx: any, scope: Scope): InboxRow {
  if (!tx || rawAddress(tx.account)!==scope.treasury || tx.emulated!==false ||
      !Number.isSafeInteger(tx.mc_block_seqno) || tx.mc_block_seqno<=0)
    throw new Error('Transaction finality or account not verified');
  const lt=logicalTime(tx.lt), hash=normalizeHash(tx.hash), prev_lt=logicalTime(tx.prev_trans_lt);
  const prev_hash=prev_lt==='0' ? null : normalizeHash(tx.prev_trans_hash);
  if (BigInt(lt)<=BigInt(prev_lt)) throw new Error('Invalid transaction chain');
  const msg=tx.in_msg, desc=tx.description;
  const ignored=(reason:string): InboxRow => ({lt,hash,prev_lt,prev_hash,status:'ignored',payload:{amount:'0',invoice:null,reason}});
  if (!msg || !rawAddress(msg.source) || rawAddress(msg.destination)!==scope.treasury ||
      msg.bounced!==false || !desc || desc.aborted!==false ||
      desc.compute_ph?.success!==true || (desc.action && desc.action.success!==true))
    return ignored('Not a successful incoming native transfer');
  if (typeof msg.value!=='string' || !/^\d{1,20}$/.test(msg.value) || BigInt(msg.value)<=0n)
    return ignored('No native value');
  const amount=BigInt(msg.value).toString();
  const invoice=invoiceComment(msg.message_content?.body);
  return {lt,hash,prev_lt,prev_hash,status:invoice?'pending':'unmatched',
    payload:{amount,invoice,reason:invoice?null:'Missing or invalid invoice'}};
}
export function validatePage(raw: unknown, scope: Scope, anchor: Checkpoint): InboxRow[] {
  if (!Array.isArray(raw) || raw.length>1000) throw new Error('Invalid transaction page');
  let previous=anchor;
  return raw.map(tx => {
    const row=decodeV3Transaction(tx,scope);
    if (row.prev_lt!==previous.lt || row.prev_hash!==previous.hash || BigInt(row.lt)<=BigInt(previous.lt))
      throw new Error('Transaction history gap; cursor retained');
    previous={lt:row.lt,hash:row.hash};
    return row;
  });
}
export function transactionUrl(scope: Scope, after: string, base?: string) {
  const root=base || (scope.network==='testnet'?'https://testnet.toncenter.com/api/v3':'https://toncenter.com/api/v3');
  const url=new URL(root.replace(/\/$/,'')+'/transactions');
  url.searchParams.set('account',scope.treasury);
  url.searchParams.set('limit','1000');
  url.searchParams.set('sort','asc');
  url.searchParams.set('start_lt',(BigInt(logicalTime(after))+1n).toString());
  return url.toString();
}
async function readPage(scope: Scope, after: string, read: typeof toncenterRead) {
  try { return await read(transactionUrl(scope,after)); }
  catch (e: any) {
    // A failover shares the same limiter. Never fail over to bypass a 429.
    const fallback=configuredFailover();
    const transient=(e?.response?.status>=500 && e?.response?.status<=599) ||
      ['ECONNABORTED','ETIMEDOUT','ECONNRESET','EAI_AGAIN'].includes(e?.code);
    if (!fallback || !transient || fallback.origin===(scope.network==='testnet'?'https://testnet.toncenter.com':'https://toncenter.com')) throw e;
    if (scope.network!=='mainnet') throw e; // A mainnet fallback must never serve testnet.
    return read(transactionUrl(scope,after,fallback.toString()));
  }
}
export async function scanDepositsV3(store: DepositStore, scope: Scope, read: typeof toncenterRead=toncenterRead) {
  return store.withScannerLock(scope, async (client,assertLease) => {
    let cursor=await store.cursor(scope,client), total=0;
    for (;;) {
      await assertLease();
      const response=await readPage(scope,cursor.lt,read);
      const rows=validatePage(response?.transactions,scope,cursor);
      await assertLease();
      if (rows.length) {
        await store.persist(client,scope,cursor,rows,true);
        const last=rows[rows.length-1];
        cursor={lt:last.lt,hash:last.hash};
        total+=rows.length;
      }
      if (rows.length<1000) break;
    }
    await store.touch(scope);
    return total;
  });
}
export async function reconcileDepositsV3(store: DepositStore, scope: Scope, read: typeof toncenterRead=toncenterRead) {
  return store.withScannerLock(scope, async (client,assertLease) => {
    const end=await store.cursor(scope,client);
    let cursor=await store.overlapStart(scope), total=0;
    while (BigInt(cursor.lt)<BigInt(end.lt)) {
      await assertLease();
      const response=await readPage(scope,cursor.lt,read);
      const raw=response?.transactions;
      if (!Array.isArray(raw)) throw new Error('Invalid reconciliation page');
      const bounded=raw.filter(tx => BigInt(logicalTime(tx.lt))<=BigInt(end.lt));
      const rows=validatePage(bounded,scope,cursor);
      if (!rows.length) throw new Error('Reconciliation history gap');
      await assertLease();
      await store.persist(client,scope,cursor,rows,false);
      const last=rows[rows.length-1]; cursor={lt:last.lt,hash:last.hash}; total+=rows.length;
    }
    if (cursor.hash!==end.hash) throw new Error('Reconciliation hash mismatch');
    return total;
  });
}
