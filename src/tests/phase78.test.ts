import test from 'node:test';
import assert from 'node:assert/strict';
import {Address,Cell,loadMessage} from '@ton/core';
import {WalletContractV4} from '@ton/ton';
import {keyPairFromSeed} from '@ton/crypto';
import {signedWithdrawalEnvelope} from '../../server/finance/withdrawalWorker.js';
import {startOrRestartOfficialSession,processCupBooAnswer} from '../../server/cupBooSession.js';
test('official timer is continuous over reveal and rest and rejects noninteger choices',()=>{
 const started=startOrRestartOfficialSession(undefined,'room','wallet',100000);assert(started.ok);
 const s=started.session;
 const r=s.activeRound!;
 assert.equal(processCupBooAnswer(s,{sessionToken:s.sessionToken,roundNumber:r.roundNumber,roundToken:r.roundToken,selectedSlot:0.9,nowMs:r.issuedAtMs+r.choreographyMs}).ok,false);
 for(let i=0;i<2;i++){
  const r=s.activeRound!;const now=r.issuedAtMs+r.choreographyMs+900;
  assert(processCupBooAnswer(s,{sessionToken:s.sessionToken,roundNumber:r.roundNumber,roundToken:r.roundToken,selectedSlot:r.expectedEndSlot,nowMs:now}).ok);
  assert.equal(s.lastValidTimeMs,now-100000);
 }
});
test('operator signs one exact bound treasury envelope; mainnet mode not implicit',()=>{
 const seed=Buffer.alloc(32,23),key=keyPairFromSeed(seed),operator=WalletContractV4.create({workchain:0,publicKey:key.publicKey}).address.toRawString();
 const opts={seed,operator,treasury:'0:'+'1'.repeat(64),destination:'0:'+'2'.repeat(64),id:5n,amount:1000000000n,seqno:1,now:1700000000};
 const e=signedWithdrawalEnvelope(opts);const cell=Cell.fromBase64(e.boc);assert.equal(cell.hash().toString('hex'),e.hash);
 const msg=loadMessage(cell.beginParse());assert.equal(msg.info.type,'external-in');if(msg.info.type==='external-in')assert(msg.info.dest.equals(Address.parse(operator)));
 assert.throws(()=>signedWithdrawalEnvelope({...opts,operator:opts.treasury}));
 assert.throws(()=>signedWithdrawalEnvelope({...opts,amount:1200000000001n}));
 assert.throws(()=>signedWithdrawalEnvelope({...opts,destination:operator}));
});
