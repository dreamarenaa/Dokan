import express from 'express';
import path from 'node:path';
import { ARENA_CATALOG } from './arenaCatalog.js';
import { mainnetPreviewConfig } from './arenaNetwork.js';

// Read-only deployment. It never opens a ledger, loads a signer or submits a transaction.
export function createMainnetPreview(env: NodeJS.ProcessEnv) {
  const config = mainnetPreviewConfig(env);
  const app = express();
  app.disable('x-powered-by');
  app.get('/api/health', (_req, res) => res.json({
    ok: true, network: config.network, paymentsEnabled: false, database: 'not_configured', websocket: 'not_configured'
  }));
  app.get('/api/arena-v1/readiness', (_req, res) => res.json({ network: config.network, paymentsEnabled: false }));
  app.get('/api/arena-v1/tournaments', (_req, res) => res.json({
    tournaments: Object.entries(ARENA_CATALOG).map(([tier, value]) => ({ tier, ...value }))
  }));
  app.use('/api', (_req, res) => res.status(503).json({ error: 'Mainnet transactions are disabled pending approval' }));
  app.get('/tonconnect-manifest.json', (_req, res) => res.json({
    url: config.origin, name: 'Dream Arena',
    iconUrl: new URL('/assets/aistudio/file_000000000184821091404c3fe2b319b0_22d148e4.png', config.origin).toString()
  }));
  const dist = path.resolve(env.ARENA_DIST_DIR || 'dist');
  app.use(express.static(dist));
  app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  return app;
}
