import express from 'express';
import { Address } from '@ton/core';
import path from 'node:path';
import { createArenaGateway } from './arenaGateway.js';
import { PaymentLedger } from './paymentLedger.js';
import { BicycleClient, processWithdrawals, scanDeposits } from './paymentWorker.js';

// This server cannot run on mainnet. Production money flows need independent review.
if (process.env.TON_NETWORK !== 'testnet' || process.env.PAYMENT_WORKER_ENABLED !== 'true')
  throw new Error('Explicit testnet and payment worker configuration required');
const origin = process.env.ARENA_ORIGIN || '';
const treasuryText = process.env.PAYMENT_TREASURY_ADDRESS || '';
const treasury = Address.parseFriendly(treasuryText);
const file = process.env.PAYMENT_LEDGER_PATH || '';
if (!treasury.isTestOnly || !path.isAbsolute(file) || !process.env.TONCENTER_API_KEY)
  throw new Error('Test-only treasury, absolute ledger path and TON Center key required');
const gateway = createArenaGateway({ file, origin, treasury: treasuryText });
const ledger = new PaymentLedger(file);
const withdrawalEnabled = process.env.BICYCLE_WITHDRAWALS_ENABLED === 'true';
const bicycle = withdrawalEnabled
  ? new BicycleClient(process.env.BICYCLE_URL || '', process.env.BICYCLE_API_TOKEN || '') : null;
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 'loopback');
app.use('/api/arena-v1', gateway.router);
app.get('/api/health', (_req, res) => res.json({ ok: true, network: 'testnet' }));
app.get('/tonconnect-manifest.json', (_req, res) => res.json({
  url: origin, name: 'Dream Arena Testnet',
  iconUrl: new URL('/assets/aistudio/file_000000000184821091404c3fe2b319b0_22d148e4.png', origin).toString()
}));
const dist = path.resolve(process.env.ARENA_DIST_DIR || 'dist');
app.use(express.static(dist));
app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
let running = false;
async function cycle() {
  if (running) return;
  running = true;
  try {
    await scanDeposits(ledger, treasury.address, 'https://testnet.toncenter.com/api/v2');
    if (bicycle) await processWithdrawals(ledger, bicycle);
  } catch { console.error('[Arena testnet] Payment cycle requires attention'); }
  finally { running = false; }
}
const server = app.listen(Number(process.env.PORT || 3101), '127.0.0.1', () => {
  console.log('Dream Arena testnet listening on loopback');
  void cycle();
});
const timer = setInterval(() => void cycle(), 15000);
function stop() {
  clearInterval(timer);
  server.close(() => {
    const finish = () => {
      if (running) { setTimeout(finish, 100); return; }
      gateway.close(); ledger.close();
    };
    finish();
  });
}
process.once('SIGTERM', stop);
process.once('SIGINT', stop);
