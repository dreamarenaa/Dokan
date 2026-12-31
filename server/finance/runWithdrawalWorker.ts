import pg from 'pg';
import {dispatchOne,finalizeOne} from './withdrawalWorker.js';
import fs from 'node:fs/promises';
// Separate optional owner-operated testnet lab processes, never web service.
async function run(){
 const mode=process.argv[2];if(!['sign','reconcile'].includes(mode)||process.env.TON_NETWORK!=='testnet'||process.env.DA_TESTNET_WITHDRAWAL_LAB!=='yes')throw Error('Explicit Testnet lab opt-in required');
 const role=mode==='sign'?'dreamarena_signer':'dreamarena_reconciler';
 const url=new URL(process.env.DA_WITHDRAW_DATABASE_URL||'');
 if(!['127.0.0.1','localhost','[::1]'].includes(url.hostname)||url.pathname!=='/dreamarena_testnet'||url.username!==role||url.search||url.hash)throw Error('Dedicated restricted role required');
 const key=process.env.WITHDRAW_TONCENTER_API_KEY;if(!key||key===process.env.DEPOSIT_TONCENTER_API_KEY)throw Error('Independent withdrawal API key required');
 const pool=new pg.Pool({connectionString:url.href,max:1,connectionTimeoutMillis:3000,statement_timeout:10000});
 try{
  if(mode==='reconcile'){console.log('Finalized withdrawal:',await finalizeOne(pool,{network:'testnet',key}));return;}
  if(process.env.DA_TESTNET_BROADCAST_APPROVED!=='yes')throw Error('Owner broadcast opt-in required');
  const file=process.env.DA_OPERATOR_SEED_FILE||'';
  if(!file.startsWith('/etc/dreamarena-private/'))throw Error('Protected operator seed file required');
  const st=await fs.lstat(file);if(!st.isFile()||(st.mode&0o077)!==0)throw Error('Operator seed permissions invalid');
  const seed=await fs.readFile(file);try{
   console.log('Testnet send accepted (not final):',await dispatchOne(pool,{network:'testnet',allow:true,key,seed,operator:process.env.DA_OPERATOR_ADDRESS||'',treasuryCodeHash:process.env.DA_TREASURY_CODE_HASH||''}));
  }finally{seed.fill(0);}
 }finally{await pool.end();}
}
run().catch(()=>{console.error('Withdrawal worker stopped; ambiguous sends remain UNKNOWN.');process.exitCode=1;});
