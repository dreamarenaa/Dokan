import {Address,beginCell,external,internal,SendMode,storeMessage} from '@ton/core';
import {WalletContractV4} from '@ton/ton';
import {keyPairFromSeed} from '@ton/crypto';
import type pg from 'pg';
import {buildWithdrawalBody,classifyWithdrawal} from './withdrawalEvidence.js';
import {TonCenterTestnet,hash32,rawAddress} from './scanner.js';

export function signedWithdrawalEnvelope(input:{seed:Buffer,operator:string,treasury:string,destination:string,id:bigint,amount:bigint,seqno:number,now:number}) {
 if(input.seed.length!==32||!Number.isSafeInteger(input.seqno)||input.seqno<=0||input.seqno>=2**32||!Number.isSafeInteger(input.now)||input.now<=0)throw Error('Invalid signer input');
 const key=keyPairFromSeed(input.seed);
 try{
  const wallet=WalletContractV4.create({workchain:0,publicKey:key.publicKey});
  if(wallet.address.toRawString()!==input.operator||rawAddress(input.treasury)!==input.treasury||input.treasury===input.operator||input.destination===input.operator||input.destination===input.treasury)throw Error('Invalid treasury roles');
  const body=wallet.createTransfer({seqno:input.seqno,secretKey:key.secretKey,timeout:input.now+60,sendMode:SendMode.PAY_GAS_SEPARATELY,messages:[internal({to:Address.parse(input.treasury),value:50000000n,bounce:true,body:buildWithdrawalBody(input.id,input.destination,input.amount)})]});
  const envelope=beginCell().store(storeMessage(external({to:wallet.address,body}))).endCell();
  return {hash:envelope.hash().toString('hex'),boc:envelope.toBoc().toString('base64')};
 }finally{key.secretKey.fill(0);}
}
const root='https://testnet.toncenter.com/api/v2/';
type Fetch=typeof fetch;
async function pace(c:pg.PoolClient){
 for(let attempt=0;attempt<5;attempt++){
  const r=await c.query("INSERT INTO dreamarena.scanner_rate(service,next_at) VALUES('toncenter-testnet',clock_timestamp()+interval '1100 milliseconds') ON CONFLICT(service) DO UPDATE SET next_at=clock_timestamp()+interval '1100 milliseconds' WHERE dreamarena.scanner_rate.next_at<=clock_timestamp()");
  if(r.rowCount)return;
  await new Promise(r=>setTimeout(r,1200));
 }
 throw Error('Provider pacing unavailable');
}
async function rpc(c:pg.PoolClient,key:string,method:'getWalletInformation'|'sendBoc',args:Record<string,string>,request:Fetch){
 await pace(c);
 const url=new URL(method,root);
 const init:RequestInit={redirect:'error',signal:AbortSignal.timeout(10000),headers:{'X-API-Key':key,'Content-Type':'application/json'}};
 init.method='POST';init.body=JSON.stringify(args);
 const res=await request(url,init);if(!res.ok)throw Error('Testnet RPC failed');
 const data=await res.json();if(data.ok!==true)throw Error('Testnet RPC rejected');return data.result;
}
async function network(api:TonCenterTestnet){
 const m=await api.get('masterchainInfo');if(m.last?.global_id!==-3||m.last?.workchain!==-1||!Number.isSafeInteger(m.last?.seqno)||m.last.seqno<=0)throw Error('Testnet identity not verified');return m.last.seqno as number;
}
export async function dispatchOne(db:pg.Pool,config:{network:string;allow:boolean;key:string;seed:Buffer;operator:string;treasuryCodeHash:string},request:Fetch=fetch) {
 if(config.network!=='testnet'||!config.allow||!config.key||!/^[0-9a-f]{64}$/.test(config.treasuryCodeHash))throw Error('Explicit reviewed Testnet signer configuration required');
 const c=await db.connect();let locked=false;
 try{
  const l=await c.query('SELECT pg_try_advisory_lock(75218399) AS ok');locked=l.rows[0].ok;if(!locked)return false;
  const {rows:[s]}=await c.query('SELECT treasury,withdrawals_enabled FROM dreamarena.finance_settings WHERE singleton');
  if(!s?.withdrawals_enabled)return false;
  const {rows:[w]}=await c.query("SELECT id,chain_query_id,destination,amount_nano FROM dreamarena.withdrawals WHERE status='pending' AND fee_nano=100000000 AND NOT EXISTS(SELECT 1 FROM dreamarena.withdrawals WHERE status IN ('unknown','submitted')) ORDER BY chain_query_id LIMIT 1");
  if(!w)return false;
  const provider=new TonCenterTestnet(config.key,()=>pace(c),request);await network(provider);
  const account=await provider.get('accountStates',{address:s.treasury});
  const treasury=account.accounts?.find((x:any)=>rawAddress(x.address)===s.treasury);
  if(!treasury||hash32(treasury.code_hash)!==config.treasuryCodeHash||!/^\d+$/.test(treasury.last_transaction_lt)||treasury.status!=='active'||treasury.suspended===true)throw Error('Treasury state/code not verified');
  const wallet=await rpc(c,config.key,'getWalletInformation',{address:config.operator},request);
  if(wallet?.wallet!==true||wallet.account_state!=='active'||!Number.isSafeInteger(wallet.seqno)||wallet.seqno<=0||BigInt(wallet.balance)<60000000n)throw Error('Operator not ready; no automatic funding');
  const envelope=signedWithdrawalEnvelope({seed:config.seed,operator:config.operator,treasury:s.treasury,destination:w.destination,id:BigInt(w.chain_query_id),amount:BigInt(w.amount_nano),seqno:wallet.seqno,now:Math.floor(Date.now()/1000)});
  // This statement autocommits before sendBoc. Any error/crash leaves UNKNOWN.
  await c.query('SELECT dreamarena.prepare_withdrawal_dispatch($1,$2,$3,$4,$5)',[w.id,envelope.hash,treasury.last_transaction_lt,s.treasury,config.operator]);
  await rpc(c,config.key,'sendBoc',{boc:envelope.boc},request);
  return true;
 }finally{if(locked)await c.query('SELECT pg_advisory_unlock(75218399)').catch(()=>{});c.release();}
}
// A separate restricted worker scans finalized treasury transactions since
// dispatch anchor. Missing pages or ambiguous traces never release reserves.
export async function finalizeOne(db:pg.Pool,config:{network:string;key:string},request:Fetch=fetch) {
 if(config.network!=='testnet'||!config.key)throw Error('Testnet reconciler required');
 const c=await db.connect();
 try{
  const {rows:[w]}=await c.query("SELECT w.id,w.chain_query_id,w.destination,w.amount_nano,d.operator_address,d.treasury_anchor_lt::text,d.treasury_address AS treasury FROM dreamarena.withdrawals w JOIN dreamarena.withdrawal_dispatch d ON d.withdrawal_id=w.id CROSS JOIN dreamarena.finance_settings s WHERE w.status='unknown' AND s.singleton ORDER BY w.chain_query_id LIMIT 1");
  if(!w)return false;
  const provider=new TonCenterTestnet(config.key,()=>pace(c),request),latest=await network(provider);
  const expected={id:BigInt(w.chain_query_id),treasury:w.treasury,operator:w.operator_address,destination:w.destination,amount:BigInt(w.amount_nano)};
  // bounded history scan; no cursor advancement or negative inference.
  for(let offset=0;offset<1000;offset+=100){
   const page=await provider.get('transactions',{account:w.treasury,start_lt:String(BigInt(w.treasury_anchor_lt)+1n),sort:'asc',limit:'100',offset:String(offset)});
   if(!Array.isArray(page.transactions))throw Error('Invalid transaction page');
   for(const tx of page.transactions){
    if(rawAddress(tx.in_msg?.source)!==w.operator_address)continue;
    let outcome=classifyWithdrawal(expected,latest,tx);
    let fees=[tx];
    if(outcome.status==='unknown'&&Array.isArray(tx.out_msgs)){
     for(const msg of tx.out_msgs.filter((x:any)=>rawAddress(x.destination)===w.destination)){
      const a=await provider.get('transactionsByMessage',{msg_hash:hash32(msg.hash),direction:'in'});
      if(!Array.isArray(a.transactions)||a.transactions.length!==1)continue;
      const recipient=a.transactions[0];fees=[tx,recipient];outcome=classifyWithdrawal(expected,latest,tx,recipient);
      if(outcome.status==='unknown'&&Array.isArray(recipient.out_msgs)){
       for(const ret of recipient.out_msgs.filter((x:any)=>rawAddress(x.destination)===w.treasury&&x.bounced===true)){
        const b=await provider.get('transactionsByMessage',{msg_hash:hash32(ret.hash),direction:'in'});
        if(!Array.isArray(b.transactions)||b.transactions.length!==1)continue;
        outcome=classifyWithdrawal(expected,latest,tx,recipient,b.transactions[0]);fees=[tx,recipient,b.transactions[0]];
        if(outcome.status!=='unknown')break;
       }
      }
      if(outcome.status!=='unknown')break;
     }
    }
    if(outcome.status!=='unknown'&&outcome.chainHash&&fees.every(x=>typeof x.total_fees==='string'&&/^\d+$/.test(x.total_fees))){
     const gas=fees.reduce((n,x)=>n+BigInt(x.total_fees),0n);
     await c.query('SELECT dreamarena.resolve_withdrawal($1,$2,$3,$4)',[w.id,outcome.status,outcome.chainHash,String(gas)]);return true;
    }
   }
   if(page.transactions.length<100)break;
  }
  return false;
 }finally{c.release();}
}
