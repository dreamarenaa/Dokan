import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  isTonTestnetConfigured,
  getHotWalletConfig,
  getHotWalletStatus,
} from '../../server/hotWallet';
import {
  CUP_BOO_CHRISTMAS_ICON_PATH,
} from '../lib/christmasIcons';
import {
  TOURNAMENT_TIERS,
  buildCompletionSettlementPlan,
  buildRefundPlan,
  type TournamentRoom,
  type TournamentParticipant,
} from '../lib/tournamentEngine';

test('isTonTestnetConfigured honors TON_NETWORK=testnet and routes RPC to testnet.toncenter.com', () => {
  const prevNet = process.env.TON_NETWORK;
  const prevViteNet = process.env.VITE_TON_NETWORK;
  const prevRpc = process.env.TON_RPC_URL;
  try {
    process.env.TON_NETWORK = 'testnet';
    delete process.env.VITE_TON_NETWORK;
    delete process.env.TON_RPC_URL;

    assert.equal(isTonTestnetConfigured(), true);
    const cfg = getHotWalletConfig();
    assert.equal(cfg.network, 'testnet');
    assert.equal(cfg.isTestnet, true);
    assert.equal(cfg.rpcUrl, 'https://testnet.toncenter.com/api/v2/jsonRPC');

    process.env.TON_NETWORK = 'mainnet';
    assert.equal(isTonTestnetConfigured(), false);
    const mainCfg = getHotWalletConfig();
    assert.equal(mainCfg.network, 'mainnet');
    assert.equal(mainCfg.rpcUrl, 'https://toncenter.com/api/v2/jsonRPC');
  } finally {
    if (prevNet === undefined) delete process.env.TON_NETWORK;
    else process.env.TON_NETWORK = prevNet;
    if (prevViteNet === undefined) delete process.env.VITE_TON_NETWORK;
    else process.env.VITE_TON_NETWORK = prevViteNet;
    if (prevRpc === undefined) delete process.env.TON_RPC_URL;
    else process.env.TON_RPC_URL = prevRpc;
  }
});

test('getHotWalletStatus never exposes apiKey or mnemonic fields', async () => {
  const status = await getHotWalletStatus();
  assert.equal('apiKey' in status, false);
  assert.equal('mnemonic' in status, false);
  assert.ok(status.network === 'testnet' || status.network === 'mainnet');
  assert.equal(typeof status.rpcEndpoint, 'string');
});

test('Cup & Boo Christmas icon asset exists and matches public path', () => {
  const relPath = CUP_BOO_CHRISTMAS_ICON_PATH.replace(/^\/+/, '');
  const fullPath = path.join(process.cwd(), 'public', relPath);
  assert.equal(fs.existsSync(fullPath), true);
  const svg = fs.readFileSync(fullPath, 'utf-8');
  assert.equal(svg.includes('<svg'), true);
});

test('Settlement plan enforces exact referral tiers, blocks self-referral, and zeros refunds', () => {
  const makeP = (
    addr: string,
    score: number,
    ref: string | null,
    suspicious = false
  ): TournamentParticipant => ({
    address: addr,
    displayTag: addr.slice(0, 6),
    joinedAt: 1000,
    referrerAddress: ref,
    entryIdempotencyKey: `k-${addr}`,
    score,
    durationMs: 12000,
    submittedAt: 2000,
    suspicious,
    rank: null,
    prizeCents: 0,
    referralPaidCents: 0,
  });

  const tiers = [
    { id: 'tier_1_20' as const, expectedRef: 10 },
    { id: 'tier_6_00' as const, expectedRef: 50 },
    { id: 'tier_12_00' as const, expectedRef: 100 },
  ];

  for (const t of tiers) {
    const cfg = TOURNAMENT_TIERS[t.id];
    const room: TournamentRoom = {
      id: `TEST-${t.id}`,
      roomNumber: 1,
      name: cfg.title,
      tierId: t.id,
      status: 'active',
      maxPlayers: 3,
      createdAt: 0,
      expiresAt: 100000,
      extendedOnce: false,
      settledAt: null,
      participants: [
        makeP('EQ_PLAYER_1', 20, 'EQ_REF_A', false),
        makeP('EQ_PLAYER_2', 15, 'EQ_PLAYER_2', false), // self-referral -> ignored
        makeP('EQ_PLAYER_3', 25, 'EQ_REF_B', true), // suspicious -> prize held
      ],
      platformNetRevenueCents: 0,
      totalReferralPaidCents: 0,
      totalPrizePaidCents: 0,
      totalRefundedCents: 0,
    };

    const plan = buildCompletionSettlementPlan(room);
    assert.equal(plan.referralPayouts.length, 2);
    assert.equal(plan.referralPayouts[0].amountCents, t.expectedRef);
    assert.equal(plan.referralPayouts[1].amountCents, t.expectedRef);
    assert.equal(plan.heldPrizeReviews.length, 1);
    assert.equal(plan.heldPrizeReviews[0].address, 'EQ_PLAYER_3');
    assert.equal(plan.totalReferralPaidCents, t.expectedRef * 2);

    const refunds = buildRefundPlan(room);
    assert.equal(refunds.length, 3);
    assert.equal(refunds[0].amountCents, cfg.entryCents);
  }
});
