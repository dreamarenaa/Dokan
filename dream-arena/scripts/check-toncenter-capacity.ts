// Explicit, read-only provider probe. Uses the same shared quota as production.
import { Address } from '@ton/core';
import { performance } from 'node:perf_hooks';
import { transactionUrl } from '../server/depositScanner.js';
import axios from 'axios';
import { toncenterAdapter } from '../server/toncenterTransport.js';
import { sharedRedis } from '../server/toncenterDistributed.js';

async function main() {
  if (!process.argv.includes('--live')) throw new Error('Pass --live to authorize three read-only requests');
  const network=process.env.TON_NETWORK;
  if (network!=='testnet' && network!=='mainnet') throw new Error('Explicit TON_NETWORK required');
  if (!process.env.TONCENTER_API_KEY) throw new Error('TONCENTER_API_KEY required');
  const wallet=Address.parseFriendly(process.env.PAYMENT_TREASURY_ADDRESS || '');
  if (wallet.isTestOnly !== (network==='testnet')) throw new Error('Treasury network mismatch');
  const redis=await sharedRedis();
  try {
    await redis.ping();
    const url=new URL(transactionUrl({network,treasury:wallet.address.toRawString()},'0'));
    url.searchParams.set('limit','1000');
    for(let i=0;i<3;i++) {
      const start=performance.now();
      const response=(await axios.get(url.toString(),{adapter:toncenterAdapter,timeout:15000})).data;
      if (!Array.isArray(response?.transactions)) throw new Error('Invalid provider response');
      console.log(JSON.stringify({sample:i+1,rows:response.transactions.length,elapsedMs:Math.round(performance.now()-start)}));
    }
  } finally { if(redis.isOpen) await redis.quit(); }
}
void main().catch(()=>{console.error('Provider probe failed; check configuration and provider health');process.exitCode=1;});
