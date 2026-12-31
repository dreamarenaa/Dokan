import assert from 'node:assert/strict';
import pg from 'pg';
import {beginCell} from '@ton/core';
import {WalletContractV4} from '@ton/ton';
import {keyPairFromSeed} from '@ton/crypto';
import {dispatchOne,finalizeOne} from '../../server/finance/withdrawalWorker';
import {buildWithdrawalBody,MARKER_OPCODE} from '../../server/finance/withdrawalEvidence';
if(process.env.DREAMARENA_TEST_DISPOSABLE!=='yes'||new URL(process.env.DREAMARENA_MIGRATION_URL!).hostname!=='127.0.0.1')throw Error('Disposable localhost database required');
const db=new pg.Pool({connectionString:process.env.DREAMARENA_MIGRATION_URL,max:3});
const app=new pg.Pool({connectionString:process.env.DREAMARENA_DATABASE_URL,max:1});
const q=(sql:string,args:any[]=[])=>db.query(sql,args);
const treasury='0:'+'1'.repeat(64),destination='0:'+'2'.repeat(64),seed=Buffer.alloc(32,44),operator=WalletContractV4.create({workchain:0,publicKey:keyPairFromSeed(seed).publicKey}).address.toRawString(),code='9'.repeat(64);
try{
 const {rows:[u]}=await q('SELECT user_id FROM dreamarena.wallets WHERE address=$1',[destination]);
 const {rows:[w]}=await q("SELECT dreamarena.reserve_withdrawal($1,$2,1000000000) AS id",['0'.repeat(32),u.user_id]);
 const {rows:[r]}=await q('SELECT chain_query_id FROM dreamarena.withdrawals WHERE id=$1',[w.id]);const id=BigInt(r.chain_query_id);
 const desc={aborted:false,destroyed:false,compute_ph:{success:true},action:{success:true}};
 const payment={hash:'a'.repeat(64),source:treasury,destination,bounced:false,value:'1000000000',value_extra_currencies:{},message_content:{body:beginCell().storeUint(MARKER_OPCODE,32).storeUint(id,64).endCell().toBoc().toString('base64')}};
 const tx={hash:'b'.repeat(64),account:treasury,mc_block_seqno:5,total_fees:'10',description:desc,in_msg:{source:operator,destination:treasury,bounced:false,message_content:{body:buildWithdrawalBody(id,destination,1000000000n).toBoc().toString('base64')}},out_msgs:[payment]};
 const recipient={hash:'c'.repeat(64),account:destination,mc_block_seqno:5,total_fees:'20',description:desc,in_msg:payment,out_msgs:[]};
 let send=0,visible=false;
 const provider:typeof fetch=async(url,init)=>{
  const p=new URL(String(url));assert.equal(p.hostname,'testnet.toncenter.com');
  if(p.pathname.endsWith('masterchainInfo'))return Response.json({last:{global_id:-3,workchain:-1,seqno:5}});
  if(p.pathname.endsWith('accountStates'))return Response.json({accounts:[{address:treasury,code_hash:code,last_transaction_lt:'8',status:'active'}]});
  if(p.pathname.endsWith('getWalletInformation'))return Response.json({ok:true,result:{wallet:true,account_state:'active',seqno:3,balance:'1000000000'}});
  if(p.pathname.endsWith('sendBoc')){
   send++;assert.equal(init?.method,'POST');assert.equal((await q('SELECT status FROM dreamarena.withdrawals WHERE id=$1',[w.id])).rows[0].status,'unknown');
   return new Response('synthetic timeout',{status:503});
  }
  if(p.pathname.endsWith('transactionsByMessage'))return Response.json({transactions:visible?[recipient]:[]});
  if(p.pathname.endsWith('transactions'))return Response.json({transactions:[tx]});
  throw Error('Unexpected fixture request');
 };
 const conf={network:'testnet',allow:true,key:'synthetic-fixture',seed,operator,treasuryCodeHash:code};
 await assert.rejects(dispatchOne(db,{...conf,network:'mainnet'},provider));assert.equal(send,0);
 await assert.rejects(dispatchOne(db,conf,provider));assert.equal(send,1);
 assert.equal(await dispatchOne(db,conf,provider),false);assert.equal(send,1);
 assert.equal(await finalizeOne(db,{network:'testnet',key:conf.key},provider),false);
 assert.equal((await q('SELECT status FROM dreamarena.withdrawals WHERE id=$1',[w.id])).rows[0].status,'unknown');
 visible=true;assert.equal(await finalizeOne(db,{network:'testnet',key:conf.key},provider),true);
 assert.equal(await finalizeOne(db,{network:'testnet',key:conf.key},provider),false);
 assert.deepEqual((await q('SELECT status,network_fee_nano::text FROM dreamarena.withdrawals WHERE id=$1',[w.id])).rows[0],{status:'confirmed',network_fee_nano:'30'});
 await assert.rejects(app.query("SELECT dreamarena.prepare_withdrawal_dispatch($1,$2,8,$3,$4)",[w.id,code,treasury,operator]));
 console.log('Withdrawal worker: actual PostgreSQL outbox before fixture broadcast, failed send UNKNOWN, no retry, incomplete evidence preserved, finalization once, no mainnet, app denied passed.');
}finally{seed.fill(0);await app.end();await db.end();}
