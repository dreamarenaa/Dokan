import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { once } from 'node:events';
import { createStageApp, loadStageConfig, databaseReady } from '../../server/stage';
import { isFinancialOperationAvailable } from '../lib/releasePolicy';

const env = { TON_NETWORK: 'testnet', AUTO_WITHDRAW_ENABLED: 'false',
  DREAMARENA_STAGE_SUPABASE_URL: 'https://stage.example.invalid',
  DREAMARENA_STAGE_SUPABASE_ANON_KEY: 'sb_publishable_test_fixture' };
const config = loadStageConfig(env);
test('stage rejects mainnet, automatic withdrawals, absent and privileged configuration', () => {
  assert.throws(() => loadStageConfig({ ...env, TON_NETWORK: 'mainnet' }));
  assert.throws(() => loadStageConfig({ ...env, AUTO_WITHDRAW_ENABLED: 'true' }));
  assert.throws(() => loadStageConfig({ ...env, HOT_WALLET_MNEMONIC: 'not-a-real-secret' }));
  assert.throws(() => loadStageConfig({ ...env, DREAMARENA_STAGE_SUPABASE_ANON_KEY: 'sb_secret_fixture' }));
  assert.throws(() => loadStageConfig({ ...env, DREAMARENA_STAGE_SUPABASE_URL: '' }));
  assert.equal(isFinancialOperationAvailable(), false);
});
test('readiness refuses database errors and checks all required tables', async () => {
  const seen = new Set<string>();
  const unavailable: typeof fetch = async (url) => {
    seen.add(String(url));
    return new Response(null, { status: 503 });
  };
  assert.equal(await databaseReady(config, unavailable), false);
  assert.equal(seen.size, 3);
});
test('protected stage cannot disclose private metrics or perform mutations; unhealthy DB returns 503', async () => {
  const server = createStageApp(config, path.resolve('public'), async () => false).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Test server unavailable');
  const origin = `http://127.0.0.1:${address.port}`;
  try {
    const health = await fetch(origin + '/api/health-check');
    assert.equal(health.status, 503);
    assert.equal((await health.json()).ok, false);
    const cfg = await fetch(origin + '/api/config');
    assert.equal(cfg.status, 200);
    assert.equal((await cfg.json()).financialOperationsEnabled, false);
    for (const api of ['/api/admin/metrics', '/api/admin/config', '/api/withdraw', '/api/verify-deposit', '/api/tournaments/join']) {
      assert.equal((await fetch(origin + api, { method: 'POST' })).status, 503);
    }
    assert.equal((await fetch(origin + '/api/admin/metrics')).status, 503);
    assert.equal((await fetch(origin + '/server.cjs')).status, 404);
    assert.equal((await fetch(origin + '/.env')).status, 404);
  } finally { server.close(); }
});
