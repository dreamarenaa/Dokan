// Offline integration test. Requires disposable PostgreSQL and Redis instances.
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Address, beginCell } from '@ton/core';
import { DepositStore, type Scope } from '../server/depositStore.js';
import { scanDepositsV3, reconcileDepositsV3 } from '../server/depositScanner.js';
import { PaymentLedger } from '../server/paymentLedger.js';
import { acquireTonSlot, sharedRedis } from '../server/toncenterDistributed.js';

const digest=(s:string)=>createHash('sha256').update(s).digest('hex');
const store=new DepositStore(process.env.DEPOSIT_DATABASE_URL || '');
const root=mkdtempSync(path.join(tmpdir(),'dream-deposit-test-'));
const source=new Address(0,Buffer.alloc(32,9)).toRawString();
const invoice=(i:number)=>'DA:'+digest('invoice:'+i).slice(0,48);
async function run(n:number) {
  const started=Date.now();
  const scope:Scope={network:'testnet',treasury:new Address(0,randomBytes(32)).toRawString()};
  const file=path.join(root,n+'.sqlite');
  const ledger=new PaymentLedger(file);
  ledger.bindDepositScope(scope.network,scope.treasury);
  const fixture=new DatabaseSync(file);
  fixture.exec('BEGIN IMMEDIATE');
  const insert=fixture.prepare('INSERT INTO invoices(id,user_id,amount) VALUES (?,?,?)');
  for(let i=1;i<=n;i++) insert.run(invoice(i),'test-user',1000000000);
  fixture.exec('COMMIT');
  const hash=(i:number)=>digest(scope.treasury+':'+i);
  const tx=(i:number)=>({
    account:scope.treasury,emulated:false,mc_block_seqno:1,lt:String(i),hash:hash(i),
    prev_trans_lt:String(i-1),prev_trans_hash:i===1?'0'.repeat(64):hash(i-1),
    description:{aborted:false,compute_ph:{success:true},action:{success:true}},
    in_msg:{source,destination:scope.treasury,bounced:false,value:'1000000000',
      message_content:{body:beginCell().storeUint(0,32).storeStringTail(invoice(i)).endCell().toBoc().toString('base64')}}
  });
  let calls=0;
  const read=async (url:string)=>{
    calls++;
    const start=Number(new URL(url).searchParams.get('start_lt'));
    return {transactions:Array.from({length:Math.max(0,Math.min(1000,n-start+1))},(_,j)=>tx(start+j))};
  };
  await store.initialize(scope,{lt:'0',hash:null});
  try {
    // A bad page must leave both cursor and inbox untouched.
    await assert.rejects(scanDepositsV3(store,scope,async()=>({transactions:[tx(2)]})));
    assert.equal((await store.cursor(scope)).lt,'0');
    // A second scanner cannot enter while the first owns the lock.
    let unlock!:()=>void, entered!:()=>void;
    const ready=new Promise<void>(r=>{entered=r;});
    const held=store.withScannerLock(scope,async()=>{entered(); await new Promise<void>(r=>{unlock=r;});});
    await ready;
    assert.equal(await store.withScannerLock(scope,async()=>true),undefined);
    unlock(); await held;
    assert.equal(await scanDepositsV3(store,scope,read),n);
    assert.equal((await store.cursor(scope)).lt,String(n));
    assert.equal(await scanDepositsV3(store,scope,read),0);
    await reconcileDepositsV3(store,scope,read);
    // Simulate a crash after a ledger commit but before the inbox acknowledgement.
    await assert.rejects(store.processChunk(scope,row=>{
      ledger.creditVerifiedDeposit(row); throw new Error('simulated crash');
    },1));
    let processed=0;
    for (;;) {
      const counts=await Promise.all(Array.from({length:4},()=>store.processChunk(scope,row=>ledger.creditVerifiedDeposit(row),100)));
      const count=counts.reduce((a,b)=>a+b,0); processed+=count;
      if (!count) break;
    }
    const balance=fixture.prepare("SELECT balance FROM accounts WHERE id='test-user'").get() as any;
    const deposits=fixture.prepare('SELECT count(*) n FROM deposits').get() as any;
    const inbox=await store.pool.query('SELECT status,count(*)::int n FROM da_deposit_inbox WHERE network=$1 AND treasury=$2 GROUP BY status',[scope.network,scope.treasury]);
    assert.equal(balance.balance,n*1000000000);
    assert.equal(deposits.n,n);
    assert.equal(processed,n);
    assert.deepEqual(inbox.rows.sort((a,b)=>a.status.localeCompare(b.status)),[{status:'credited',n:n-1},{status:'duplicate',n:1}]);
    console.log(JSON.stringify({transactions:n,simulatedApiCalls:calls,credited:deposits.n,elapsedMs:Date.now()-started}));
  } finally { fixture.close(); ledger.close(); }
}
try {
  await store.migrate();
  const times:number[]=[];
  const redis=await sharedRedis();
  await Promise.all(Array.from({length:3},async()=>{await acquireTonSlot(redis); times.push(Date.now());}));
  times.sort((a,b)=>a-b);
  assert.ok(times[2]-times[0]>=2100);
  await assert.rejects(acquireTonSlot({eval:async()=>{throw new Error('Redis unavailable');}} as any));
  console.log(JSON.stringify({rateLimitIntervalsMs:times.slice(1).map((t,i)=>t-times[i]),failClosed:true}));
  for(const n of [1000,10000,100000]) await run(n);
} finally {
  await store.close();
  const redis=await sharedRedis().catch(()=>null);
  if(redis?.isOpen) await redis.quit();
  rmSync(root,{recursive:true,force:true});
}
