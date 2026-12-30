import { describe, expect, it } from 'vitest';
import { beginCell, storeStateInit } from '@ton/core';
import { WalletContractV4, WalletContractV5R1 } from '@ton/ton';
import { keyPairFromSeed, sign } from '@ton/crypto';
import { proofDigest, verifyArenaProof } from '../../server/arenaProof';

describe('TON proof verification', () => {
  const keys = keyPairFromSeed(Buffer.alloc(32, 7));
  const wallet = WalletContractV4.create({ workchain: 0, publicKey: keys.publicKey });
  const stateInit = beginCell().store(storeStateInit(wallet.init)).endCell().toBoc().toString('base64');
  const proof = {
    timestamp: 1800000000,
    domain: { lengthBytes: 14, value: 'dreamarena.one' },
    payload: 'server-nonce',
    signature: ''
  };
  proof.signature = sign(proofDigest(wallet.address, proof), keys.secretKey).toString('base64');
  const input = {
    address: wallet.address.toString(), stateInit, proof, domain: 'dreamarena.one',
    expectedPayload: 'server-nonce', nowSeconds: 1800000000
  };
  it('accepts a matching wallet and signature', () => {
    expect(verifyArenaProof(input)).toBe(wallet.address.toRawString());
  });
  it('rejects altered domain, nonce, timestamp and signature', () => {
    expect(verifyArenaProof({ ...input, domain: 'evil.example' })).toBeNull();
    expect(verifyArenaProof({ ...input, expectedPayload: 'other' })).toBeNull();
    expect(verifyArenaProof({ ...input, nowSeconds: 1800000500 })).toBeNull();
    expect(verifyArenaProof({ ...input, proof: { ...proof, signature: Buffer.alloc(64).toString('base64') } })).toBeNull();
    expect(verifyArenaProof({ ...input, proof: { ...proof, domain: { ...proof.domain, lengthBytes: 1 } } })).toBeNull();
  });
  it('rejects a different wallet address', () => {
    const other = WalletContractV4.create({ workchain: 0, publicKey: keyPairFromSeed(Buffer.alloc(32, 8)).publicKey });
    expect(verifyArenaProof({ ...input, address: other.address.toString() })).toBeNull();
  });
});

import { ArenaSessions } from '../../server/arenaSessions';
describe('single-use wallet sessions', () => {
  it('consumes the nonce and expires and revokes sessions', () => {
    const keys = keyPairFromSeed(Buffer.alloc(32, 7));
    const wallet = WalletContractV4.create({ workchain: 0, publicKey: keys.publicKey });
    const stateInit = beginCell().store(storeStateInit(wallet.init)).endCell().toBoc().toString('base64');
    const proof = { timestamp: 1800000000, domain: { lengthBytes: 14, value: 'dreamarena.one' }, payload: '', signature: '' };
    const sessions = new ArenaSessions(':memory:', 'dreamarena.one');
    try {
      const now = 1800000000000;
      const payload = sessions.issue(now);
      const signed = { ...proof, payload, signature: '' };
      signed.signature = sign(proofDigest(wallet.address, signed), keys.secretKey).toString('base64');
      const request = { address: wallet.address.toString(), stateInit, proof: signed };
      const auth = sessions.authenticate(request, now);
      expect(auth?.address).toBe(wallet.address.toRawString());
      expect(sessions.authenticate(request, now)).toBeNull();
      expect(sessions.resolve(auth!.session, now)).toBe(auth!.address);
      expect(sessions.resolve(auth!.session, now + 3600001)).toBeNull();
      sessions.revoke(auth!.session);
      expect(sessions.resolve(auth!.session, now)).toBeNull();
    } finally { sessions.close(); }
  });
});

it('verifies a V5R1 wallet state init', () => {
  const keys = keyPairFromSeed(Buffer.alloc(32, 9));
  const wallet = WalletContractV5R1.create({ publicKey: keys.publicKey });
  const stateInit = beginCell().store(storeStateInit(wallet.init)).endCell().toBoc().toString('base64');
  const proof = { timestamp: 1800000000, domain: { lengthBytes: 14, value: 'dreamarena.one' }, payload: 'nonce', signature: '' };
  proof.signature = sign(proofDigest(wallet.address, proof), keys.secretKey).toString('base64');
  expect(verifyArenaProof({ address: wallet.address.toString(), stateInit, proof, domain: 'dreamarena.one',
    expectedPayload: 'nonce', nowSeconds: 1800000000 })).toBe(wallet.address.toRawString());
});
