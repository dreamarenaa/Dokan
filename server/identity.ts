import {createHash,createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
import {Address,Cell,contractAddress,loadStateInit,domainSignVerify} from '@ton/core';
export const digest = (v:string) => createHash('sha256').update(v).digest('hex');
export const token = () => randomBytes(32).toString('base64url');
export function equalHex(a:string,b:string) {
  return /^[a-f0-9]{64}$/.test(a) && /^[a-f0-9]{64}$/.test(b) && timingSafeEqual(Buffer.from(a,'hex'),Buffer.from(b,'hex'));
}
export function verifyTelegram(raw:unknown, botToken:string, now=Math.floor(Date.now()/1000)) {
  if(typeof raw!=='string' || raw.length>8192 || !botToken) return null;
  try {
    const fields = new URLSearchParams(raw);
    const keys = [...fields.keys()];
    if(new Set(keys).size !== keys.length) return null;
    const hash=fields.get('hash') || '';
    const auth=fields.get('auth_date') || '';
    if(!/^\d{1,12}$/.test(auth) || Number(auth)>now+30 || now-Number(auth)>300) return null;
    const check = keys.filter(k=>k!=='hash').sort().map(k=>k+'='+fields.get(k)).join('\n');
    const secret=createHmac('sha256','WebAppData').update(botToken).digest();
    if(!equalHex(hash,createHmac('sha256',secret).update(check).digest('hex'))) return null;
    const user=JSON.parse(fields.get('user')||'null');
    if(!Number.isSafeInteger(user?.id)||user.id<=0||typeof user.first_name!=='string') return null;
    return {telegramId:String(user.id),displayName:user.first_name.slice(0,256),replay:hash};
  } catch{return null;}
}
// Explicitly limited to immutable V4R2 wallet code from the reviewed SDK.
// No caller-supplied public key is trusted. Unsupported contracts fail closed.
export function verifyWalletProof(input:any, domain:string, challenge:string, now=Math.floor(Date.now()/1000)):string|null {
  try {
    if(input?.network!=='-3'||typeof input.address!=='string'||input.address.length>100||typeof input.stateInit!=='string'||input.stateInit.length>10000) return null;
    const p=input.proof;
    if(!p||!Number.isSafeInteger(p.timestamp)||p.timestamp>now+30||now-p.timestamp>300||
      p.payload!==challenge||!/^[-_A-Za-z0-9]{43}$/.test(challenge)||p.domain?.value!==domain||
      p.domain.lengthBytes!==Buffer.byteLength(domain)||typeof p.signature!=='string'||p.signature.length>100) return null;
    const address=Address.parse(input.address), init=loadStateInit(Cell.fromBase64(input.stateInit).beginParse());
    if(address.workChain!==0||!init.code||!init.data||!contractAddress(address.workChain,init).equals(address)) return null;
    const d=init.data.beginParse();
    if(d.loadUint(32)!==0) return null;
    d.loadUint(32); const key=d.loadBuffer(32);
    // V4R2 SDK code hash; initial state must contain no plugins or trailing data.
    if(init.code.hash().toString('hex')!=='feb5ff6820e2ff0d9483e7e0d62c817d846789fb4ae580c878866d959dabd5c0'||d.loadBit()||d.remainingBits||d.remainingRefs) return null;
    const wc=Buffer.alloc(4);wc.writeInt32BE(address.workChain);
    const len=Buffer.alloc(4);len.writeUInt32LE(Buffer.byteLength(domain));
    const ts=Buffer.alloc(8);ts.writeBigUInt64LE(BigInt(p.timestamp));
    const message=createHash('sha256').update(Buffer.concat([Buffer.from('ton-proof-item-v2/'),wc,address.hash,len,Buffer.from(domain),ts,Buffer.from(challenge)])).digest();
    const hash=createHash('sha256').update(Buffer.concat([Buffer.from([255,255]),Buffer.from('ton-connect'),message])).digest();
    const sig=Buffer.from(p.signature,'base64');
    if(sig.length!==64||!domainSignVerify({data:hash,signature:sig,publicKey:key,domain:{type:'empty'}})) return null;
    return address.toRawString();
  } catch{return null;}
}
