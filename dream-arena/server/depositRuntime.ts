import path from 'node:path';
import { Address } from '@ton/core';
import { DepositStore, type Scope } from './depositStore.js';
import { logicalTime, normalizeHash, scanDepositsV3, reconcileDepositsV3 } from './depositScanner.js';
import { PaymentLedger } from './paymentLedger.js';
import { sharedRedis } from './toncenterDistributed.js';

export function depositScope(): Scope {
  const network=process.env.TON_NETWORK;
  if (network!=='testnet' && network!=='mainnet') throw new Error('Explicit TON_NETWORK required');
  const friendly=Address.parseFriendly(process.env.PAYMENT_TREASURY_ADDRESS || '');
  if (friendly.isTestOnly !== (network==='testnet') || friendly.address.workChain!==0)
    throw new Error('Treasury network mismatch');
  return {network,treasury:friendly.address.toRawString()};
}
export function ledgerPath() {
  const file=process.env.PAYMENT_LEDGER_PATH || '';
  if (!path.isAbsolute(file)) throw new Error('Absolute PAYMENT_LEDGER_PATH required');
  return file;
}
async function main() {
  const mode=process.argv[2];
  const store=new DepositStore(process.env.DEPOSIT_DATABASE_URL || '');
  let ledger: PaymentLedger | undefined;
  let stopping=false;
  process.on('SIGTERM',()=>{stopping=true;});
  process.on('SIGINT',()=>{stopping=true;});
  try {
    if (mode==='migrate') { await store.migrate(); return; }
    if (process.env.DEPOSIT_SCANNER_ENABLED!=='true') throw new Error('Deposit scanner disabled');
    const scope=depositScope();
    // Mainnet must remain disabled until a separate reviewed launch gate is approved.
    if (scope.network!=='testnet') throw new Error('Mainnet deposit processing is not enabled');
    if (mode==='init') {
      const lt=logicalTime(process.env.DEPOSIT_START_LT);
      const hash=lt==='0' ? null : normalizeHash(process.env.DEPOSIT_START_HASH);
      await store.initialize(scope,{lt,hash}); return;
    }
    await (await sharedRedis()).ping();
    await store.cursor(scope);
    if (mode==='work') {
      ledger=new PaymentLedger(ledgerPath());
      ledger.bindDepositScope(scope.network,scope.treasury);
    } else if (mode==='scan' || mode==='reconcile') {
      if (!process.env.TONCENTER_API_KEY) throw new Error('TONCENTER_API_KEY required');
    } else throw new Error('Unknown deposit mode');
    const once=process.env.DEPOSIT_ONCE==='true' || mode==='reconcile';
    const workers=Math.max(1,Math.min(16,Number(process.env.DEPOSIT_WORKERS || 4) || 4));
    let lastReconciliation=Date.now();
    while (!stopping) {
      try {
        if (mode==='scan') {
          await scanDepositsV3(store,scope);
          if (Date.now()-lastReconciliation>=15*60*1000) {
            await reconcileDepositsV3(store,scope);
            lastReconciliation=Date.now();
          }
        }
        else if (mode==='reconcile') await reconcileDepositsV3(store,scope);
        else if (mode==='work' && ledger) {
          const active=ledger;
          await Promise.all(Array.from({length:workers},() => store.processChunk(scope,row=>active.creditVerifiedDeposit(row))));
        }
      } catch {
        if (once) throw new Error('Deposit operation failed; inspect database and provider health');
        console.error('[Deposits] Cycle failed; retained durable cursor and inbox');
      }
      if (once) break;
      await new Promise(resolve=>setTimeout(resolve,mode==='scan'?15000:1000));
    }
  } finally { ledger?.close(); await store.close(); }
}
if (process.argv[1] && /depositRuntime\.(ts|js)$/.test(process.argv[1]))
  void main().catch(()=>{console.error('[Deposits] Startup or operation failed'); process.exitCode=1;});
