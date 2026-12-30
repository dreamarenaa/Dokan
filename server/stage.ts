import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { TOURNAMENT_TIER_LIST } from '../src/lib/tournamentEngine.js';

export type StageConfig = { supabaseUrl: string; supabaseAnonKey: string };
export function loadStageConfig(env: NodeJS.ProcessEnv): StageConfig {
  if (env.TON_NETWORK !== 'testnet' || env.AUTO_WITHDRAW_ENABLED !== 'false') {
    throw new Error('Stage requires explicit testnet and disabled withdrawals.');
  }
  for (const name of ['HOT_WALLET_MNEMONIC', 'TON_HOT_WALLET_MNEMONIC', 'SUPABASE_SERVICE_ROLE_KEY', 'TELEGRAM_BOT_TOKEN', 'WITHDRAW_TONCENTER_API_KEY', 'DEPOSIT_TONCENTER_API_KEY']) {
    if (env[name]) throw new Error('Privileged credentials must not be supplied to the controlled stage.');
  }
  const url = new URL(env.DREAMARENA_STAGE_SUPABASE_URL || '');
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || url.pathname !== '/' || url.hostname.includes('placeholder')) {
    throw new Error('Invalid isolated staging Supabase URL.');
  }
  const key = env.DREAMARENA_STAGE_SUPABASE_ANON_KEY?.trim() || '';
  // Only publishable or legacy anon JWT keys may be delivered to the browser.
  if (!key.startsWith('sb_publishable_')) {
    let role: string | undefined;
    try { role = JSON.parse(Buffer.from(key.split('.')[1] || '', 'base64url').toString()).role; } catch {}
    if (role !== 'anon' || key.split('.').length !== 3) throw new Error('Stage requires a public anon/publishable key.');
  }
  return { supabaseUrl: url.origin, supabaseAnonKey: key };
}

export async function databaseReady(config: StageConfig, checkFetch: typeof fetch = fetch): Promise<boolean> {
  try {
    // Read-only, no result body, no information about keys or account state in the response.
    const headers: Record<string, string> = { apikey: config.supabaseAnonKey };
    if (!config.supabaseAnonKey.startsWith('sb_publishable_')) headers.Authorization = `Bearer ${config.supabaseAnonKey}`;
    const checks = await Promise.all(['users', 'blockchain_transactions', 'withdrawals'].map(async table => {
      const response = await checkFetch(`${config.supabaseUrl}/rest/v1/${table}?select=*&limit=0`, {
        method: 'HEAD', headers, signal: AbortSignal.timeout(5000), redirect: 'error',
      });
      return response.ok;
    }));
    return checks.every(Boolean);
  } catch { return false; }
}

export function createStageApp(config: StageConfig, clientDir: string, readiness = () => databaseReady(config)) {
  const app = express();
  app.disable('x-powered-by');
  app.set('query parser', false);
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  app.get('/api/health-check', async (_req, res) => {
    const ready = await readiness().catch(() => false);
    res.status(ready ? 200 : 503).json({ ok: ready, mode: 'protected-stage', databaseReady: ready, financialOperationsEnabled: false });
  });
  app.get('/api/config', (_req, res) => res.json({
    ok: true, mode: 'protected-stage', financialOperationsEnabled: false, systemConfig: {},
  }));
  app.get('/api/network/status', (_req, res) => res.json({
    ok: true, mode: 'protected-stage', network: 'testnet', isTestnet: true,
    financialOperationsEnabled: false, autoWithdrawConfigured: false, autoWithdrawEnabled: false,
    depositScannerKeyConfigured: false, withdrawalKeyConfigured: false,
  }));
  app.get('/api/tournaments/tiers', (_req, res) => res.json({
    ok: true, source: 'source-catalog', tiers: TOURNAMENT_TIER_LIST, financialOperationsEnabled: false,
  }));
  // All other APIs, including admin/metrics, identity, financial and tournament
  // mutation actions, are deliberately unavailable. No legacy handler or WS runs.
  app.use('/api', (_req, res) => res.status(503).json({ ok: false, error: 'Unavailable in controlled stage.' }));
  app.get('/runtime-config.js', (_req, res) => {
    res.type('application/javascript').send('window.__DREAMARENA_PUBLIC_CONFIG__=' + JSON.stringify(config).replace(/</g, '\\u003c') + ';');
  });
  app.use((req, res, next) => {
    if (!['GET', 'HEAD'].includes(req.method) || /\.(?:map|cjs|ts|pem|key|env|log|sql)$/i.test(req.path) || req.path.split('/').some(p => p.startsWith('.'))) {
      return res.sendStatus(404);
    }
    next();
  });
  app.use(express.static(clientDir, { dotfiles: 'deny', index: false }));
  app.get('*', (req, res) => {
    if (path.extname(req.path)) return res.sendStatus(404);
    res.sendFile(path.join(clientDir, 'index.html'));
  });
  return app;
}

export function startStage() {
  const config = loadStageConfig(process.env);
  const clientDir = path.resolve(process.cwd(), 'dist/client');
  if (!fs.existsSync(path.join(clientDir, 'index.html'))) throw new Error('Client build missing.');
  const port = 4317;
  createStageApp(config, clientDir).listen(port, '127.0.0.1', () => {
    console.log('Dream Arena protected stage listening on loopback.');
  });
}
