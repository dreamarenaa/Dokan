import { describe, expect, it } from 'vitest';
import { Address, beginCell } from '@ton/core';
import { decodeV3Transaction, logicalTime, normalizeHash, validatePage, transactionUrl } from '../../server/depositScanner.js';

const treasury=new Address(0,Buffer.alloc(32,1)).toRawString();
const source=new Address(0,Buffer.alloc(32,2)).toRawString();
const scope={network:'testnet' as const,treasury};
const invoice='DA:'+'a'.repeat(48);
const tx={
  account:treasury,emulated:false,mc_block_seqno:5,lt:'9007199254740994',
  hash:'a'.repeat(64),prev_trans_lt:'0',prev_trans_hash:'0'.repeat(64),
  description:{aborted:false,compute_ph:{success:true},action:{success:true}},
  in_msg:{source,destination:treasury,bounced:false,value:'1200000000',
    message_content:{body:beginCell().storeUint(0,32).storeStringTail(invoice).endCell().toBoc().toString('base64')}}
};
describe('TON v3 deposit validation',()=>{
  it('uses integer logical time and canonical hashes',()=>{
    expect(logicalTime(tx.lt)).toBe(tx.lt);
    expect(normalizeHash(Buffer.alloc(32,1).toString('base64'))).toBe('01'.repeat(32));
    expect(()=>logicalTime('18446744073709551616')).toThrow();
  });
  it('decodes native invoice and refuses unfinalized or broken history',()=>{
    expect(decodeV3Transaction(tx,scope).payload).toMatchObject({amount:'1200000000',invoice});
    expect(()=>decodeV3Transaction({...tx,emulated:true},scope)).toThrow();
    expect(()=>validatePage([tx],scope,{lt:'1',hash:null})).toThrow();
    expect(validatePage([tx],scope,{lt:'0',hash:null})).toHaveLength(1);
    expect(new URL(transactionUrl(scope,tx.lt)).searchParams.get('start_lt')).toBe('9007199254740995');
  });
  it('never credits bounced, aborted, wrong destination or missing invoice',()=>{
    for (const changed of [
      {...tx,in_msg:{...tx.in_msg,bounced:true}},
      {...tx,description:{...tx.description,aborted:true}},
      {...tx,in_msg:{...tx.in_msg,destination:source}}
    ]) expect(decodeV3Transaction(changed,scope).status).toBe('ignored');
    expect(decodeV3Transaction({...tx,in_msg:{...tx.in_msg,message_content:null}},scope).status).toBe('unmatched');
  });
});
