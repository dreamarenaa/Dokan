#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
[[ "${TON_NETWORK:-testnet}" == testnet ]] || { echo "Testnet only; refusing." >&2; exit 2; }
ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
command -v node >/dev/null || { echo "Node.js required" >&2; exit 2; }
node --input-type=module - "$ROOT" <<'NODE'
import {createInterface} from 'node:readline/promises';
import {stdin,stdout} from 'node:process';
import {mkdir,open,readFile,stat} from 'node:fs/promises';
import {randomBytes,scryptSync,createCipheriv,createDecipheriv} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mnemonicNew,mnemonicToPrivateKey} from '@ton/crypto';
import {WalletContractV4,TonClient} from '@ton/ton';
import {Address,toNano,fromNano} from '@ton/core';
const rl=createInterface({input:stdin,output:stdout}),ask=q=>rl.question(q);
const dir=process.env.DA_WALLET_DIR||process.env.HOME+'/.config/dreamarena-testnet',file=dir+'/wallet.enc';
const client=new TonClient({endpoint:'https://testnet.toncenter.com/api/v2/',apiKey:process.env.TESTNET_TONCENTER_API_KEY||undefined});
const secret=()=>execFileSync('bash',['-c','read -rsp "Encryption passphrase: " v </dev/tty; printf "%s" "$v"'],{encoding:'utf8'});
async function words(){const x=JSON.parse(await readFile(file,'utf8')),p=secret();console.log();const k=scryptSync(p,Buffer.from(x.salt,'base64'),32),d=createDecipheriv('aes-256-gcm',k,Buffer.from(x.iv,'base64'));d.setAuthTag(Buffer.from(x.tag,'base64'));return d.update(Buffer.from(x.data,'base64')).toString()+d.final().toString();}
async function keyWallet(){const kp=await mnemonicToPrivateKey((await words()).trim().split(/\\s+/));return {kp,w:WalletContractV4.create({workchain:0,publicKey:kp.publicKey})};}
try{while(true){console.log('\\nDream Arena Testnet Wallet\\n1 Create wallet\\n2 Public address\\n3 Balance/status\\n4 Faucet instructions\\n5 Transfer Testnet coins\\n6 TON Center check\\n0 Exit');const c=await ask('Select: ');if(c==='0')break;
if(c==='1'){try{await stat(file);throw Error('Wallet exists; refusing overwrite.');}catch(e){if(e.code!=='ENOENT')throw e;}const m=await mnemonicNew(24),p=secret();console.log();const salt=randomBytes(16),iv=randomBytes(12),d=createCipheriv('aes-256-gcm',scryptSync(p,salt,32),iv),data=Buffer.concat([d.update(m.join(' ')),d.final()]);await mkdir(dir,{recursive:true,mode:0o700});const h=await open(file,'wx',0o600);try{await h.writeFile(JSON.stringify({v:1,salt:salt.toString('base64'),iv:iv.toString('base64'),tag:d.getAuthTag().toString('base64'),data:data.toString('base64')})+'\\n');await h.sync();}finally{await h.close();}console.log('Encrypted Testnet wallet created; recovery phrase not displayed.');}
else if(c==='2'){const {kp,w}=await keyWallet();kp.secretKey.fill(0);console.log(w.address.toString({testOnly:true,bounceable:true}));}
else if(c==='3'){const {kp,w}=await keyWallet();kp.secretKey.fill(0);const s=await client.getContractState(w.address);console.log('Testnet status:',s.state,'balance:',fromNano(s.balance),'TON test coins');}
else if(c==='4'){console.log('No TON Center faucet API is assumed. Use the official Testnet faucet instructions from https://docs.ton.org/ and verify Testnet network before requesting coins.');}
else if(c==='5'){const dest=Address.parse(await ask('Destination Testnet address: '));const friendly=dest.toString({testOnly:true});if(!['kQ','0Q'].some(x=>friendly.startsWith(x)))throw Error('Destination is not a friendly Testnet address.');const amount=await ask('Amount in TON: ');if(!/^(0|[1-9]\\d*)(\\.\\d{1,9})?$/.test(amount)||Number(amount)<=0)throw Error('Invalid amount');if(await ask('Type SEND to confirm: ')!=='SEND')throw Error('Cancelled');const {kp,w}=await keyWallet();try{const opened=client.open(w),seq=await opened.getSeqno();await opened.sendTransfer({seqno:seq,secretKey:kp.secretKey,sendMode:3,messages:[{to:dest,value:toNano(amount)}]});console.log('Submitted to Testnet; not yet confirmed. Seqno:',seq);}finally{kp.secretKey.fill(0);}}
else if(c==='6'){const m=await client.getMasterchainInfo();if(m.last.globalId!==-3||m.last.seqno<=0)throw Error('Testnet identity check failed');console.log('TON Center reachable; global_id:',m.last.globalId,'seqno:',m.last.seqno);}
else console.log('Unknown option');}}catch(e){console.error('Failed:',e.message);process.exitCode=1;}finally{rl.close();}
NODE