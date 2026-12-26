import { describe, expect, it } from 'vitest';
import { networkOrigin, mainnetPreviewConfig, NETWORKS, assertLegacyTestnetSigner } from '../../server/arenaNetwork';
import { createMainnetPreview } from '../../server/arenaMainnetPreview';
import { PaymentLedger } from '../../server/paymentLedger';
import { scanDeposits, hasMasterchainInclusion } from '../../server/paymentWorker';
import { createHash } from 'node:crypto';
import { Address } from '@ton/core';

describe('network isolation and launch gate', () => {
  it('requires an independent HTTPS origin for each network', () => {
    const env = { TESTNET_ARENA_ORIGIN: 'https://test.example', MAINNET_ARENA_ORIGIN: 'https://main.example' };
    expect(networkOrigin('testnet', env)).toBe('https://test.example');
    expect(networkOrigin('mainnet', env)).toBe('https://main.example');
    expect(() => networkOrigin('mainnet', { TESTNET_ARENA_ORIGIN: env.TESTNET_ARENA_ORIGIN })).toThrow();
    expect(() => networkOrigin('mainnet', { MAINNET_ARENA_ORIGIN: 'http://main.example' })).toThrow();
    expect(NETWORKS.mainnet.chain).not.toBe(NETWORKS.testnet.chain);
  });

  it('rejects transaction activation and blocks write routes', async () => {
    const env = { TON_NETWORK: 'mainnet', MAINNET_ARENA_ORIGIN: 'https://main.example' };
    expect(() => mainnetPreviewConfig({ ...env, PAYMENT_WORKER_ENABLED: 'true' })).toThrow();
    expect(() => mainnetPreviewConfig({ ...env, BICYCLE_WITHDRAWALS_ENABLED: 'true' })).toThrow();
    expect(() => mainnetPreviewConfig({ ...env, TON_NETWORK: 'testnet' })).toThrow();
    const server = createMainnetPreview(env).listen(0, '127.0.0.1');
    await new Promise<void>(resolve => server.once('listening', resolve));
    try {
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('No listener');
      const base = 'http://127.0.0.1:' + address.port;
      const health = await (await fetch(base + '/api/health')).json();
      expect(health).toMatchObject({ network: 'mainnet', paymentsEnabled: false });
      for (const route of ['/invoice','/withdraw','/enter','/proof']) {
        expect((await fetch(base + '/api/arena-v1' + route, { method: 'POST' })).status).toBe(503);
      }
    } finally { await new Promise<void>((resolve, reject) => server.close(e => e ? reject(e) : resolve())); }
  });

  it('never allows the legacy signer on mainnet or an unapproved endpoint', () => {
    const endpoint = NETWORKS.testnet.toncenter + '/jsonRPC';
    expect(() => assertLegacyTestnetSigner({ TON_NETWORK: 'mainnet', LEGACY_TESTNET_SIGNER_ENABLED: 'true' }, endpoint)).toThrow();
    expect(() => assertLegacyTestnetSigner({ TON_NETWORK: 'testnet' }, endpoint)).toThrow();
    expect(() => assertLegacyTestnetSigner({ TON_NETWORK: 'testnet', LEGACY_TESTNET_SIGNER_ENABLED: 'true' }, NETWORKS.mainnet.toncenter + '/jsonRPC')).toThrow();
    expect(() => assertLegacyTestnetSigner({ TON_NETWORK: 'testnet', LEGACY_TESTNET_SIGNER_ENABLED: 'true' }, endpoint)).not.toThrow();
  });

  it('requires matching non-emulated masterchain inclusion metadata', () => {
    const address = new Address(0, Buffer.alloc(32));
    const hash = createHash('sha256').update('unit-test metadata').digest('base64');
    const row = { account: address.toRawString(), hash, lt: '1', emulated: false, mc_block_seqno: 1 };
    expect(hasMasterchainInclusion(row, address, hash, '1')).toBe(true);
    expect(hasMasterchainInclusion({ ...row, emulated: true }, address, hash, '1')).toBe(false);
    expect(hasMasterchainInclusion({ ...row, mc_block_seqno: 0 }, address, hash, '1')).toBe(false);
    expect(hasMasterchainInclusion(row, address, hash, '2')).toBe(false);
  });

  it('initializes an empty scanner without requiring a transfer', async () => {
    const ledger = new PaymentLedger(':memory:');
    try {
      // The address is never sent anywhere. The injected reader returns an empty list.
      const address = new Address(0, Buffer.alloc(32));
      await scanDeposits(ledger, address, 'https://testnet.toncenter.com/api/v2', async () => ({ ok: true, result: [] }));
      expect(ledger.cursor()).toBe('empty');
    } finally { ledger.close(); }
  });
});
