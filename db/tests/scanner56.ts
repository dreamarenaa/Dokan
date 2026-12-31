import assert from 'node:assert/strict';
import pg from 'pg';
import {beginCell} from '@ton/core';
import {scanOnce} from '../../server/finance/scanner';
if(process.env.DREAMARENA_TEST_DISPOSABLE!=='yes')throw Error('Disposable database required');
const db=new pg.Pool({connectionString:process.env.DREAMARENA_MIGRATION_URL,max:2});
const treasury='0:'+'1'.repeat(64),sender='0:'+'2'.repeat(64),invoice='9'.repeat(32);
try{
 const {rows:[u]}=await db.query('SELECT user_id FROM dreamarena.wallets WHERE address=$1',[sender]);
 await db.query('SELECT dreamarena.create_deposit_invoice($1,$2,1000000000)',[invoice,u.user_id]);
 await db.query("INSERT INTO dreamarena.scanner_cursors(scanner_name,last_lt,last_tx_hash) VALUES('testnet-gram',4,$1)",['4'.repeat(64)]);
 const payload=beginCell().storeUint(0,32).storeStringTail('DA1:'+invoice).endCell().toBoc().toString('base64');
 const tx=(n:number,bounced=false)=>({account:treasury,hash:String(n).repeat(64),lt:String(n),prev_trans_lt:String(n-1),prev_trans_hash:String(n-1).repeat(64),mc_block_seqno:5,now:Math.floor(Date.now()/1000),description:{aborted:false,destroyed:false,compute_ph:{success:true},action:{success:true}},out_msgs:[],in_msg:{destination:treasury,source:sender,bounced,opcode:0,value:'1000000000',value_extra_currencies:{},message_content:{body:payload}}});
 let mode='valid';const times:number[]=[];
 const provider:typeof fetch=async(url)=>{
  times.push(Date.now());const u=new URL(String(url));assert.equal(u.hostname,'testnet.toncenter.com');
  if(u.pathname.endsWith('masterchainInfo'))return Response.json({last:{global_id:-3,workchain:-1,seqno:5}});
  if(mode==='failure')return new Response('unavailable',{status:503});
  if(mode==='gap')return Response.json({transactions:[tx(7)]});
  return Response.json({transactions:[tx(mode==='valid'?5:6,mode!=='valid')]});
 };
 const cursor=async()=> (await db.query("SELECT last_lt::text FROM dreamarena.scanner_cursors WHERE scanner_name='testnet-gram'")).rows[0].last_lt;
 assert.equal(await scanOnce(db,'fixture',provider),1);assert.equal(await cursor(),'5');
 mode='failure';await assert.rejects(scanOnce(db,'fixture',provider));assert.equal(await cursor(),'5');
 mode='gap';await assert.rejects(scanOnce(db,'fixture',provider));assert.equal(await cursor(),'5');
 mode='recover';assert.equal(await scanOnce(db,'fixture',provider),1);assert.equal(await cursor(),'6');
 assert.equal((await db.query('SELECT count(*)::int AS n FROM dreamarena.deposits WHERE invoice_id=$1',[invoice])).rows[0].n,1);
 for(let i=1;i<times.length;i++)assert.ok(times[i]-times[i-1]>=1050,'durable request pacing');
 console.log('Central scanner + actual PostgreSQL, fixture provider: durable cursor, API failure/recovery, gap detection, bounce and global pacing passed.');
}finally{await db.end();}
