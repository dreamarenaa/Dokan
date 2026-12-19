import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
const systemdAppKey = () => {
  const directory = process.env.CREDENTIALS_DIRECTORY;
  if (!directory) return '';
  try { return readFileSync(join(directory,'appkey'),'utf8').trim(); } catch { return ''; }
};
const encryptionSecret = process.env.APP_ENCRYPTION_KEY || systemdAppKey() || (process.env.NODE_ENV === 'production' ? '' : 'development-only-key');
if (!encryptionSecret) throw new Error('APP_ENCRYPTION_KEY is required in production');
const key = crypto.createHash('sha256').update(encryptionSecret).digest();
export const hashToken=(v:string)=>crypto.createHash('sha256').update(v).digest('hex');
export const randomToken=(n=32)=>crypto.randomBytes(n).toString('hex');
export function encryptSecret(value:string){const iv=crypto.randomBytes(12);const c=crypto.createCipheriv('aes-256-gcm',key,iv);const enc=Buffer.concat([c.update(value,'utf8'),c.final()]);return [iv.toString('base64'),c.getAuthTag().toString('base64'),enc.toString('base64')].join('.');}
export function decryptSecret(value:string){const [i,t,e]=value.split('.');const d=crypto.createDecipheriv('aes-256-gcm',key,Buffer.from(i,'base64'));d.setAuthTag(Buffer.from(t,'base64'));return Buffer.concat([d.update(Buffer.from(e,'base64')),d.final()]).toString('utf8');}

export function hashPassword(value:string){const salt=crypto.randomBytes(16).toString('hex');const hash=crypto.scryptSync(value,salt,64).toString('hex');return `${salt}:${hash}`;}
export function verifyPassword(value:string,stored:string){try{const [salt,expected]=stored.split(':');if(!salt||!expected)return false;const actual=crypto.scryptSync(value,salt,64);const exp=Buffer.from(expected,'hex');return exp.length===actual.length&&crypto.timingSafeEqual(exp,actual);}catch{return false;}}

export function verifyAdminKey(value:unknown){
  const key=process.env.ADMIN_API_KEY;
  if(!key||typeof value!=='string')return false;
  const fingerprint=(input:string)=>crypto.createHash('sha256').update(input).digest();
  return crypto.timingSafeEqual(fingerprint(value),fingerprint(key));
}
