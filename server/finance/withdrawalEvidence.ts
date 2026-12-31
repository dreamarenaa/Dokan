import {Address,beginCell,Cell} from '@ton/core';
import {MAX_WITHDRAWAL} from './gram';
import {hash32,rawAddress} from './scanner';
export const PAY_OPCODE=0x44410004, MARKER_OPCODE=0x44410006;
export function buildWithdrawalBody(id:bigint,destination:string,amount:bigint) {
 if(id<=0n||id>0xffffffffffffffffn||amount<=0n||amount>MAX_WITHDRAWAL||!rawAddress(destination))throw Error('Invalid treasury withdrawal');
 return beginCell().storeUint(PAY_OPCODE,32).storeUint(id,64).storeAddress(Address.parse(destination)).storeCoins(amount).endCell();
}
type Expected={id:bigint;treasury:string;operator:string;destination:string;amount:bigint};
type Outcome={status:'confirmed'|'failed'|'unknown';chainHash?:string};
function finalized(tx:any,account:string,latest:number){
 return tx&&rawAddress(tx.account)===account&&Number.isSafeInteger(tx.mc_block_seqno)&&tx.mc_block_seqno>0&&tx.mc_block_seqno<=latest&&tx.description&&typeof tx.description.aborted==='boolean'&&typeof tx.description.destroyed==='boolean';
}
function body(msg:any){if(typeof msg?.message_content?.body!=='string'||msg.message_content.body.length>1024)throw Error('Invalid body');return Cell.fromBase64(msg.message_content.body).beginParse();}
function marker(msg:any,id:bigint){const s=body(msg);return s.loadUint(32)===MARKER_OPCODE&&s.loadUintBig(64)===id&&s.remainingBits===0&&s.remainingRefs===0;}
function success(tx:any){return tx.description.aborted===false&&tx.description.destroyed===false&&tx.description.compute_ph?.success===true&&(!tx.description.action||tx.description.action.success===true);}
function native(msg:any){return msg?.value_extra_currencies&&Object.keys(msg.value_extra_currencies).length===0;}
/** Strict trace classifier: any missing or ambiguous evidence means UNKNOWN, never retry. */
export function classifyWithdrawal(expected:Expected,latestMc:number,treasuryTx:any,recipientTx?:any,bounceTx?:any):Outcome {
 try{
  if(!finalized(treasuryTx,expected.treasury,latestMc))return {status:'unknown'};
  const p=treasuryTx.in_msg;
  if(rawAddress(p?.source)!==expected.operator||rawAddress(p?.destination)!==expected.treasury||p.bounced!==false)return {status:'unknown'};
  const s=body(p);
  if(s.loadUint(32)!==PAY_OPCODE||s.loadUintBig(64)!==expected.id||s.loadAddress().toRawString()!==expected.destination||s.loadCoins()!==expected.amount||s.remainingBits||s.remainingRefs)return {status:'unknown'};
  const out=treasuryTx.out_msgs;if(!Array.isArray(out))return {status:'unknown'};
  const matches=out.filter(m=>rawAddress(m.destination)===expected.destination&&rawAddress(m.source)===expected.treasury&&native(m)&&m.bounced===false&&BigInt(m.value)===expected.amount&&marker(m,expected.id));
  // Aborted contract transaction with no payout message: only definite failure under proof of this exact request.
  if(treasuryTx.description.aborted===true&&matches.length===0&&out.every(m=>rawAddress(m.destination)===expected.operator))return {status:'failed',chainHash:hash32(treasuryTx.hash)};
  if(!success(treasuryTx)||matches.length!==1||!finalized(recipientTx,expected.destination,latestMc))return {status:'unknown'};
  const payment=matches[0],received=recipientTx.in_msg;
  if(hash32(payment.hash)!==hash32(received?.hash)||rawAddress(received.source)!==expected.treasury||rawAddress(received.destination)!==expected.destination||received.bounced!==false||!native(received)||BigInt(received.value)!==expected.amount||!marker(received,expected.id))return {status:'unknown'};
  if(success(recipientTx))return {status:'confirmed',chainHash:hash32(treasuryTx.hash)};
  // A bounce is conclusive only once the linked return reached the treasury in a successful finalized transaction.
  if(recipientTx.description.aborted===true&&finalized(bounceTx,expected.treasury,latestMc)&&success(bounceTx)){
   const ret=bounceTx.in_msg;
   if(ret?.bounced===true&&rawAddress(ret.source)===expected.destination&&rawAddress(ret.destination)===expected.treasury&&Array.isArray(recipientTx.out_msgs)&&recipientTx.out_msgs.some((m:any)=>hash32(m.hash)===hash32(ret.hash))){
    const b=body(ret);if(b.loadUint(32)===0xffffffff&&b.loadUint(32)===MARKER_OPCODE&&b.loadUintBig(64)===expected.id)return {status:'failed',chainHash:hash32(treasuryTx.hash)};
   }
  }
  return {status:'unknown'};
 }catch{return {status:'unknown'};}
}
