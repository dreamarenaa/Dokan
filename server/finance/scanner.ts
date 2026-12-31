import {Address,Cell} from '@ton/core';
import type pg from 'pg';
const ROOT='https://testnet.toncenter.com/api/v3';
export const ZERO_HASH='0'.repeat(64);
export function rawAddress(input:unknown):string|null {
 try {return typeof input==='string' && Address.parse(input).workChain===0?Address.parse(input).toRawString():null;}catch{return null;}
}
export function hash32(input:unknown):string {
 if(typeof input!=='string')throw Error('Invalid transaction hash');
 if(/^[a-fA-F0-9]{64}$/.test(input))return input.toLowerCase();
 if(!/^[A-Za-z0-9+/_-]{43}=?$/.test(input))throw Error('Invalid transaction hash');
 const b=Buffer.from(input,'base64');if(b.length!==32)throw Error('Invalid transaction hash');return b.toString('hex');
}
function uint(input:unknown):bigint {
 if(typeof input!=='string'||!/^(0|[1-9]\d{0,19})$/.test(input))throw Error('Invalid chain integer');
 return BigInt(input);
}
export function inspectTransaction(tx:any, treasury:string,latestMc:number) {
 const hash=hash32(tx.hash),lt=uint(tx.lt),prevLt=uint(tx.prev_trans_lt),prevHash=hash32(tx.prev_trans_hash);
 if(rawAddress(tx.account)!==treasury||lt<=prevLt||!Number.isSafeInteger(tx.mc_block_seqno)||tx.mc_block_seqno<=0||tx.mc_block_seqno>latestMc||!Number.isSafeInteger(tx.now)||tx.now<=0)throw Error('Transaction is not finalized or invalid');
 const msg=tx.in_msg,desc=tx.description;
 // Any missing transaction detail is an unverified observation, not a financial credit.
 if(!desc||typeof desc.aborted!=='boolean'||typeof desc.destroyed!=='boolean')throw Error('Incomplete transaction');
 let invoice:string|null=null,amount:bigint|null=null,source:string|null=null;
 if(msg&&rawAddress(msg.destination)===treasury&&msg.bounced===false&&msg.opcode===0&&desc.aborted===false&&desc.destroyed===false&&desc.compute_ph?.success===true&&(!desc.action||desc.action.success===true)&&Array.isArray(tx.out_msgs)&&tx.out_msgs.length===0&&msg.value_extra_currencies&&Object.keys(msg.value_extra_currencies).length===0) {
  source=rawAddress(msg.source);
  try{
   const v=uint(msg.value);
   if(v>0n&&v<=9223372036854775807n&&source)amount=v;
   if(amount!==null&&typeof msg.message_content?.body==='string'&&msg.message_content.body.length<1024){
    const c=Cell.fromBase64(msg.message_content.body).beginParse();
    if(c.loadUint(32)===0&&c.remainingRefs===0){
     const comment=c.loadStringTail();
     if(/^DA1:[0-9a-f]{32}$/.test(comment)){invoice=comment.slice(4);amount=v;}
    }
   }
  }catch{invoice=null;}
 }
 return {hash,lt,prevLt,prevHash,mc:tx.mc_block_seqno as number,time:new Date(tx.now*1000),source,invoice,amount};
}
export function verifyPage(rows:any[],anchor:{lt:bigint;hash:string},treasury:string,latestMc:number) {
 if(!Array.isArray(rows)||rows.length>100)throw Error('Invalid page');
 const verified=rows.map(r=>inspectTransaction(r,treasury,latestMc));
 let prev=anchor;
 for(const t of verified){if(t.prevLt!==prev.lt||t.prevHash!==prev.hash)throw Error('Account chain discontinuity; cursor retained');prev={lt:t.lt,hash:t.hash};}
 return verified;
}
// DB-independent provider with DB-persisted global pacing before every HTTP call.
// No client-selected URL, no redirects, no secrets in errors.
export class TonCenterTestnet {
 constructor(private key:string,private gate:()=>Promise<void>,private request:typeof fetch=fetch){if(!key||key.length>512)throw Error('Deposit API key required');}
 async get(path:'masterchainInfo'|'transactions'|'accountStates'|'transactionsByMessage', params:Record<string,string>={}){
  await this.gate();
  const url=new URL(ROOT+'/'+path);for(const [k,v] of Object.entries(params))url.searchParams.set(k,v);
  let r:Response;
  try {r=await this.request(url,{headers:{'X-API-Key':this.key},signal:AbortSignal.timeout(10000),redirect:'error'});}catch{throw Error('TON Center unavailable');}
  if(!r.ok)throw Error('TON Center HTTP '+r.status);
  const bytes=await r.text();if(bytes.length>5_000_000)throw Error('Provider response too large');
  return JSON.parse(bytes);
 }
}
export async function scanOnce(db:pg.Pool,key:string,request:typeof fetch=fetch){
 const c=await db.connect();let locked=false;
 try{
  const {rows:[l]}=await c.query('SELECT pg_try_advisory_lock(69172501) AS locked');locked=l.locked;if(!locked)return 0;
  const {rows:[settings]}=await c.query('SELECT treasury,deposits_enabled FROM dreamarena.finance_settings WHERE singleton');
  if(!settings?.deposits_enabled)return 0;
  const treasury=rawAddress(settings.treasury);if(!treasury||treasury!==settings.treasury)throw Error('Invalid treasury config');
  const {rows:[cursor]}=await c.query("SELECT last_lt::text,last_tx_hash FROM dreamarena.scanner_cursors WHERE scanner_name='testnet-gram'");
  if(!cursor||cursor.last_lt===null||cursor.last_tx_hash===null)throw Error('Owner-verified cursor anchor required');
  const provider=new TonCenterTestnet(key,async()=>{
   const {rowCount}=await c.query("INSERT INTO dreamarena.scanner_rate(service,next_at) VALUES('toncenter-testnet',clock_timestamp()+interval '1100 milliseconds') ON CONFLICT(service) DO UPDATE SET next_at=clock_timestamp()+interval '1100 milliseconds' WHERE dreamarena.scanner_rate.next_at<=clock_timestamp()");
   if(!rowCount){await new Promise(r=>setTimeout(r,1200));const {rowCount:n}=await c.query("UPDATE dreamarena.scanner_rate SET next_at=clock_timestamp()+interval '1100 milliseconds' WHERE service='toncenter-testnet' AND next_at<=clock_timestamp()");if(!n)throw Error('Central rate limit');}
  },request);
  const master=await provider.get('masterchainInfo');
  if(master.last?.global_id!==-3||master.last?.workchain!==-1||!Number.isSafeInteger(master.last?.seqno)||master.last.seqno<=0)throw Error('Testnet masterchain identity unverified');
  const anchor={lt:uint(cursor.last_lt),hash:hash32(cursor.last_tx_hash)};
  const page=await provider.get('transactions',{account:treasury,start_lt:String(anchor.lt+1n),sort:'asc',limit:'100'});
  const data=verifyPage(page.transactions,anchor,treasury,master.last.seqno);
  await c.query('BEGIN');
  try{
   const {rows:[current]}=await c.query("SELECT last_lt::text,last_tx_hash FROM dreamarena.scanner_cursors WHERE scanner_name='testnet-gram' FOR UPDATE");
   if(current.last_lt!==cursor.last_lt||current.last_tx_hash!==cursor.last_tx_hash)throw Error('Cursor changed');
   for(const t of data){
    if(t.invoice&&t.amount!==null&&t.source)await c.query('SELECT dreamarena.credit_verified_deposit($1,$2,$3,$4,$5,$6,$7,$8)',[t.hash,String(t.lt),t.mc,treasury,t.source,t.invoice,String(t.amount),t.time]);
    else await c.query("INSERT INTO dreamarena.chain_observations(tx_hash,account,lt,master_seqno,source,amount_nano,classification) VALUES($1,$2,$3,$4,$5,$6,$7)",[t.hash,treasury,String(t.lt),t.mc,t.source,t.amount===null?null:String(t.amount),t.amount===null?'ignored':'unmatched']);
    await c.query("UPDATE dreamarena.scanner_cursors SET last_lt=$1,last_tx_hash=$2,updated_at=now() WHERE scanner_name='testnet-gram'",[String(t.lt),t.hash]);
   }
   await c.query('COMMIT');
  }catch(e){await c.query('ROLLBACK');throw e;}
  return data.length;
 }finally{if(locked)await c.query('SELECT pg_advisory_unlock(69172501)').catch(()=>{});c.release();}
}
