import pg from 'pg';
import {scanOnce} from './scanner';
// Optional operator-run testnet-only worker. Not part of default web service.
async function run(){
 if(process.env.TON_NETWORK!=='testnet'||process.env.DA_TESTNET_SCANNER_ENABLED!=='yes'||process.env.AUTO_WITHDRAW_ENABLED!=='false')throw Error('Scanner disabled');
 const url=new URL(process.env.DA_SCANNER_DATABASE_URL||'');
 if(!['127.0.0.1','localhost','[::1]'].includes(url.hostname)||url.pathname!=='/dreamarena_testnet'||url.username!=='dreamarena_scanner'||url.search||url.hash)throw Error('Dedicated testnet scanner account required');
 const key=process.env.DEPOSIT_TONCENTER_API_KEY;if(!key||key===process.env.WITHDRAW_TONCENTER_API_KEY)throw Error('Independent deposit key required');
 const pool=new pg.Pool({connectionString:url.href,max:1,connectionTimeoutMillis:3000,statement_timeout:10000});
 try{const n=await scanOnce(pool,key);console.log('Finalized transactions processed:',n);}finally{await pool.end();}
}
run().catch(()=>{console.error('Scanner failed; cursor persisted or rolled back.');process.exitCode=1;});
