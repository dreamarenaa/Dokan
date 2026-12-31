import test from 'node:test';
import assert from 'node:assert/strict';
import {beginCell} from '@ton/core';
import {parseGram,tournamentTerms,NANO,WITHDRAWAL_FEE,MAX_WITHDRAWAL} from '../../server/finance/gram';
import {inspectTransaction,verifyPage,ZERO_HASH,TonCenterTestnet} from '../../server/finance/scanner';
const treasury='0:'+'1'.repeat(64),sender='0:'+'2'.repeat(64),invoice='a'.repeat(32);
const makeTx=()=>({account:treasury,hash:'3'.repeat(64),lt:'10',prev_trans_lt:'0',prev_trans_hash:ZERO_HASH,mc_block_seqno:5,now:1700000000,description:{aborted:false,destroyed:false,compute_ph:{success:true},action:{success:true}},out_msgs:[],in_msg:{destination:treasury,source:sender,bounced:false,opcode:0,value:'1200000000',value_extra_currencies:{},message_content:{body:beginCell().storeUint(0,32).storeStringTail('DA1:'+invoice).endCell().toBoc().toString('base64')}}});
test('native GRAM integer terms and fees are exact',()=>{
 assert.equal(parseGram('1.20'),1200000000n);
 assert.throws(()=>parseGram('0.0000000001'));assert.throws(()=>parseGram('1e3'));
 assert.equal(MAX_WITHDRAWAL,1200n*NANO);assert.equal(WITHDRAWAL_FEE,NANO/10n);
 for(const b of [NANO,5n*NANO,10n*NANO]){
  const t=tournamentTerms(b,true);assert.equal(t.paid,t.prize+t.referral+t.platform);assert.equal(t.refund,t.paid);
  const x=tournamentTerms(b,false);assert.equal(x.referral,0n);assert.equal(x.platform,b/5n);
 }
});
test('finalized native deposit requires invoice, success, correct treasury and chain continuity',()=>{
 const tx=makeTx();const t=inspectTransaction(tx,treasury,5);assert.equal(t.invoice,invoice);assert.equal(t.amount,1200000000n);
 assert.equal(verifyPage([tx],{lt:0n,hash:ZERO_HASH},treasury,5).length,1);
 assert.throws(()=>verifyPage([tx,tx],{lt:0n,hash:ZERO_HASH},treasury,5));
 assert.throws(()=>verifyPage([tx],{lt:1n,hash:ZERO_HASH},treasury,5));
 assert.throws(()=>inspectTransaction(tx,treasury,4));
 for(const patch of [{bounced:true},{opcode:0x7362d09c},{destination:sender},{value_extra_currencies:{fake:'1'}}]){
  assert.equal(inspectTransaction({...tx,in_msg:{...tx.in_msg,...patch}},treasury,5).invoice,null);
 }
 assert.equal(inspectTransaction({...tx,description:{...tx.description,aborted:true}},treasury,5).invoice,null);
});
test('TON Center requests are gated and provider errors are not mistaken for empty data',async()=>{
 let gates=0,calls=0;
 const provider=new TonCenterTestnet('test-fixture',async()=>{gates++;},async(url,init)=>{
  calls++;assert.equal(new URL(String(url)).hostname,'testnet.toncenter.com');assert.equal(init?.redirect,'error');
  return new Response('unavailable',{status:503});
 });
 await assert.rejects(provider.get('transactions'));assert.equal(gates,1);assert.equal(calls,1);
});
import {buildWithdrawalBody,classifyWithdrawal,MARKER_OPCODE} from '../../server/finance/withdrawalEvidence';
test('withdrawal trace is unknown until correlated recipient confirmation; replay body bound to id',()=>{
 const operator='0:'+'4'.repeat(64),destination=sender,id=12n,amount=NANO;
 const expected={id,amount,operator,destination,treasury};
 const body=buildWithdrawalBody(id,destination,amount).toBoc().toString('base64');
 assert.throws(()=>buildWithdrawalBody(id,destination,MAX_WITHDRAWAL+1n));
 const payment={hash:'5'.repeat(64),source:treasury,destination,bounced:false,value:String(amount),value_extra_currencies:{},message_content:{body:beginCell().storeUint(MARKER_OPCODE,32).storeUint(id,64).endCell().toBoc().toString('base64')}};
 const desc={aborted:false,destroyed:false,compute_ph:{success:true},action:{success:true}};
 const tx={hash:'6'.repeat(64),account:treasury,mc_block_seqno:5,description:desc,in_msg:{source:operator,destination:treasury,bounced:false,message_content:{body}},out_msgs:[payment]};
 assert.equal(classifyWithdrawal(expected,5,tx).status,'unknown');
 const recipient={hash:'7'.repeat(64),account:destination,mc_block_seqno:5,description:desc,in_msg:payment,out_msgs:[]};
 assert.equal(classifyWithdrawal(expected,5,tx,recipient).status,'confirmed');
 assert.equal(classifyWithdrawal(expected,5,tx,{...recipient,mc_block_seqno:6}).status,'unknown');
 assert.equal(classifyWithdrawal(expected,5,tx,{...recipient,description:{...desc,aborted:true}}).status,'unknown');
 assert.equal(classifyWithdrawal({...expected,id:13n},5,tx,recipient).status,'unknown');
});
