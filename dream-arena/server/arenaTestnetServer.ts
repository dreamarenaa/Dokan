import express from 'express';
import { Address } from '@ton/core';
import path from 'node:path';
import { createArenaGateway } from './arenaGateway.js';
import { networkOrigin } from './arenaNetwork.js';
import { PaymentLedger } from './paymentLedger.js';
import { DepositStore } from './depositStore.js';
import { BicycleClient, processWithdrawals, scanDeposits } from './paymentWorker.js';

// This server cannot run on mainnet. Production money flows need independent review.
if (process.env.TON_NETWORK !== 'testnet' || process.env.PAYMENT_WORKER_ENABLED !== 'true')
  throw new Error('Explicit testnet and payment worker configuration required');
const origin = networkOrigin('testnet', {
  TESTNET_ARENA_ORIGIN: process.env.TESTNET_ARENA_ORIGIN || process.env.ARENA_ORIGIN
});
const treasuryText = process.env.PAYMENT_TREASURY_ADDRESS || '';
const treasury = Address.parseFriendly(treasuryText);
const file = process.env.PAYMENT_LEDGER_PATH || '';
if (!treasury.isTestOnly || !path.isAbsolute(file) || !process.env.TONCENTER_API_KEY)
  throw new Error('Test-only treasury, absolute ledger path and TON Center key required');
const gateway = createArenaGateway({ file, origin, treasury: treasuryText });
const ledger = new PaymentLedger(file);
const batchEnabled=process.env.DEPOSIT_SCANNER_ENABLED==='true';
const depositStore=batchEnabled ? new DepositStore(process.env.DEPOSIT_DATABASE_URL || '') : null;
const depositScope={network:'testnet' as const,treasury:treasury.address.toRawString()};
if (batchEnabled) ledger.bindDepositScope('testnet',depositScope.treasury);
const withdrawalEnabled = process.env.BICYCLE_WITHDRAWALS_ENABLED === 'true';
const bicycle = withdrawalEnabled
  ? new BicycleClient(process.env.BICYCLE_URL || '', process.env.BICYCLE_API_TOKEN || '') : null;
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 'loopback');
let scannerHealthy = false;
app.get('/api/arena-v1/readiness', (_req, res) => res.json({
  network: 'testnet', paymentsEnabled: scannerHealthy, withdrawalsEnabled: scannerHealthy && withdrawalEnabled
}));
app.use('/api/arena-v1', (req, res, next) => {
  if (!scannerHealthy && req.method === 'POST' && ['/invoice','/enter','/withdraw'].includes(req.path))
    return res.status(503).json({ error: 'Payment scanner is unavailable' });
  next();
}, gateway.router);
app.get('/api/health', (_req, res) => {
  try {
    const database = batchEnabled ? scannerHealthy : Boolean(ledger.cursor());
    return res.status(database && scannerHealthy ? 200 : 503)
      .json({ ok: database && scannerHealthy, network: 'testnet', database, scannerHealthy });
  } catch { return res.status(503).json({ ok: false, network: 'testnet' }); }
});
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
    if (depositStore) scannerHealthy=await depositStore.healthy(depositScope);
    else {
      await scanDeposits(ledger, treasury.address, 'https://testnet.toncenter.com/api/v2');
      scannerHealthy = Boolean(ledger.cursor());
    }
    if (bicycle) await processWithdrawals(ledger, bicycle);
  } catch { scannerHealthy = false; console.error('[Arena testnet] Payment cycle requires attention'); }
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
      gateway.close(); ledger.close(); if (depositStore) void depositStore.close();
    };
    finish();
  });
}
process.once('SIGTERM', stop);
process.once('SIGINT', stop);
