import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac,createHash} from 'node:crypto';
import {Address,beginCell,storeStateInit,domainSign} from '@ton/core';
import {WalletContractV4} from '@ton/ton';
import {keyPairFromSeed} from '@ton/crypto';
import {verifyTelegram,verifyWalletProof,token} from '../../server/identity';
import {loadStageConfig} from '../../server/stage';
import {createPool} from '../../server/privateDb';
import {isFinancialOperationAvailable} from '../lib/releasePolicy';
const fixture='fixture-only-not-a-real-bot-token';
const now=1700000000;
function telegram(time=now){
 const p=new URLSearchParams({auth_date:String(time),user:JSON.stringify({id:42,first_name:'Fixture'})});
 const check=[...p.keys()].sort().map(k=>k+'='+p.get(k)).join('\n');
 p.set('hash',createHmac('sha256',createHmac('sha256','WebAppData').update(fixture).digest()).update(check).digest('hex'));
 return p;
}
test('Telegram cryptographic verification rejects forgery, expired and duplicate data',()=>{
 const p=telegram();
 assert.equal(verifyTelegram(p.toString(),fixture,now)?.telegramId,'42');
 assert.equal(verifyTelegram(p.toString(),'different',now),null);
 p.set('user',JSON.stringify({id:43,first_name:'Fixture'}));assert.equal(verifyTelegram(p.toString(),fixture,now),null);
 assert.equal(verifyTelegram(telegram(now-301).toString(),fixture,now),null);
 assert.equal(verifyTelegram(telegram().toString()+'&auth_date='+now,fixture,now),null);
});
test('TON proof binds signature to challenge, wallet code, address and domain',()=>{
 const keys=keyPairFromSeed(Buffer.alloc(32,7));
 const wallet=WalletContractV4.create({workchain:0,publicKey:keys.publicKey});
 const challenge=token(),domain='dreamarena.one',ts=Buffer.alloc(8),len=Buffer.alloc(4),wc=Buffer.alloc(4);
 ts.writeBigUInt64LE(BigInt(now));len.writeUInt32LE(Buffer.byteLength(domain));
 const msg=createHash('sha256').update(Buffer.concat([Buffer.from('ton-proof-item-v2/'),wc,wallet.address.hash,len,Buffer.from(domain),ts,Buffer.from(challenge)])).digest();
 const hash=createHash('sha256').update(Buffer.concat([Buffer.from([255,255]),Buffer.from('ton-connect'),msg])).digest();
 const signature=domainSign({data:hash,secretKey:keys.secretKey,domain:{type:'empty'}}).toString('base64');
 const input={address:wallet.address.toRawString(),network:'-3',stateInit:beginCell().store(storeStateInit(wallet.init)).endCell().toBoc().toString('base64'),proof:{timestamp:now,domain:{value:domain,lengthBytes:len.readUInt32LE()},payload:challenge,signature}};
 assert.equal(verifyWalletProof(input,domain,challenge,now),wallet.address.toRawString());
 assert.equal(verifyWalletProof({...input,address:new Address(0,Buffer.alloc(32,4)).toRawString()},domain,challenge,now),null);
 assert.equal(verifyWalletProof({...input,network:'-239'},domain,challenge,now),null);
 assert.equal(verifyWalletProof(input,'other.example',challenge,now),null);
 assert.equal(verifyWalletProof(input,domain,token(),now),null);
 assert.equal(verifyWalletProof(input,domain,challenge,now+301),null);
});
test('stage rejects mainnet, withdrawals, remote DB and missing credentials',()=>{
 const env={TON_NETWORK:'testnet',AUTO_WITHDRAW_ENABLED:'false',DREAMARENA_ORIGIN:'https://dreamarena.one',DREAMARENA_DATABASE_URL:'postgresql://dreamarena_app@127.0.0.1/dreamarena_testnet',TELEGRAM_BOT_TOKEN:fixture};
 assert.equal(loadStageConfig(env).origin,env.DREAMARENA_ORIGIN);
 assert.throws(()=>loadStageConfig({...env,TON_NETWORK:'mainnet'}));
 assert.throws(()=>loadStageConfig({...env,AUTO_WITHDRAW_ENABLED:'true'}));
 assert.throws(()=>loadStageConfig({...env,HOT_WALLET_MNEMONIC:'fixture'}));
 assert.throws(()=>createPool('postgresql://dreamarena_app@example.com/dreamarena_testnet'));
 assert.throws(()=>createPool('postgresql://postgres@localhost/dreamarena_testnet'));
 assert.equal(isFinancialOperationAvailable(),false);
});
