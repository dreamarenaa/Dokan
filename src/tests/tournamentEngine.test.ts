import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TOURNAMENT_TIERS,
  INITIAL_EXPIRY_MS,
  MAX_TOTAL_EXPIRY_MS,
  centsToGramString,
  gramToCents,
  centsToNanoGram,
  findEligibleOpenRoom,
  canPlayerReenterTier,
  evaluateRoomExpiry,
  rankParticipants,
  formatRankingTime,
  buildCompletionSettlementPlan,
  buildRefundPlan,
  projectLeaderboard,
  TOURNAMENT_RULES_SECTIONS,
  type TournamentRoom,
  type TournamentParticipant,
} from '../lib/tournamentEngine';

function makeParticipant(idx: number, overrides: Partial<TournamentParticipant> = {}): TournamentParticipant {
  return {
    address: `UQ_PLAYER_${String(idx).padStart(3, '0')}`,
    displayTag: `UQP${idx}...${idx}`,
    joinedAt: 1000 + idx,
    referrerAddress: null,
    entryIdempotencyKey: `entry_${idx}`,
    score: 1000 - idx,
    durationMs: 30000 + idx * 10,
    submittedAt: 5000 + idx,
    rank: null,
    prizeCents: 0,
    referralPaidCents: 0,
    ...overrides,
  };
}

function makeRoom(overrides: Partial<TournamentRoom> = {}): TournamentRoom {
  return {
    id: 'room-1',
    roomNumber: 1,
    name: 'Math Match Cup #1',
    tierId: 'tier_1_20',
    status: 'active',
    maxPlayers: 100,
    createdAt: 0,
    expiresAt: INITIAL_EXPIRY_MS,
    extendedOnce: false,
    settledAt: null,
    participants: [],
    platformNetRevenueCents: 0,
    totalReferralPaidCents: 0,
    totalPrizePaidCents: 0,
    totalRefundedCents: 0,
    ...overrides,
  };
}

test('tier prize sums and fee economics balance to exact integer totals', () => {
  const t1 = TOURNAMENT_TIERS.tier_1_20;
  assert.equal(t1.entryCents, t1.baseStakeCents + t1.platformFeeCents);
  assert.equal(t1.prizeByRankCents.reduce((a, b) => a + b, 0), t1.prizePoolCents);
  assert.equal(t1.prizePoolCents, 10000);
  assert.equal(t1.referralRewardCents, 10);
  assert.equal(t1.platformFeeCents - t1.referralRewardCents, 10);

  const t2 = TOURNAMENT_TIERS.tier_6_00;
  assert.equal(t2.entryCents, t2.baseStakeCents + t2.platformFeeCents);
  assert.equal(t2.prizeByRankCents.reduce((a, b) => a + b, 0), t2.prizePoolCents);
  assert.equal(t2.prizePoolCents, 50000);
  assert.equal(t2.referralRewardCents, 50);
  assert.equal(t2.platformFeeCents - t2.referralRewardCents, 50);
});

test('integer gram conversion avoids floating-point drift', () => {
  assert.equal(gramToCents('1.20'), 120);
  assert.equal(gramToCents(6.0), 600);
  assert.equal(centsToGramString(120), '1.20');
  assert.equal(centsToGramString(10), '0.10');
  assert.equal(centsToNanoGram(120), 1_200_000_000n);
});

test('selects oldest open eligible room where player has not joined yet', () => {
  const olderJoined = makeRoom({
    id: 'r-old-joined',
    roomNumber: 1,
    createdAt: 100,
    participants: [makeParticipant(1, { address: 'UQ_ME' })],
  });
  const olderEligible = makeRoom({
    id: 'r-old-ok',
    roomNumber: 2,
    createdAt: 200,
    participants: [makeParticipant(2, { address: 'UQ_OTHER' })],
  });
  const newerEligible = makeRoom({
    id: 'r-new-ok',
    roomNumber: 3,
    createdAt: 300,
    participants: [],
  });

  const picked = findEligibleOpenRoom([newerEligible, olderEligible, olderJoined], 'tier_1_20', 'UQ_ME', 500);
  assert.equal(picked?.id, 'r-old-ok');
});

test('re-entry is blocked only while player has an unplayed active entry in that tier', () => {
  const unplayed = makeRoom({
    id: 'r1',
    participants: [makeParticipant(1, { address: 'UQ_ME', score: null, submittedAt: null })],
  });
  assert.deepEqual(canPlayerReenterTier([unplayed], 'tier_1_20', 'UQ_ME'), {
    allowed: false,
    unplayedRoomId: 'r1',
  });

  const played = makeRoom({
    id: 'r1',
    participants: [makeParticipant(1, { address: 'UQ_ME', score: 42, submittedAt: 9999 })],
  });
  assert.deepEqual(canPlayerReenterTier([played], 'tier_1_20', 'UQ_ME'), {
    allowed: true,
    unplayedRoomId: null,
  });
});

test('room expiry boundary tests: 49 refunds, 50 and 99 extend once, 144h refunds <100, 100 never refunds', () => {
  const room49 = makeRoom({
    participants: Array.from({ length: 49 }, (_, i) => makeParticipant(i)),
  });
  assert.equal(evaluateRoomExpiry(room49, INITIAL_EXPIRY_MS), 'refund');

  const room50 = makeRoom({
    participants: Array.from({ length: 50 }, (_, i) => makeParticipant(i)),
  });
  assert.equal(evaluateRoomExpiry(room50, INITIAL_EXPIRY_MS), 'extend');

  const room99 = makeRoom({
    participants: Array.from({ length: 99 }, (_, i) => makeParticipant(i)),
  });
  assert.equal(evaluateRoomExpiry(room99, INITIAL_EXPIRY_MS), 'extend');

  const room50Extended = makeRoom({
    participants: Array.from({ length: 50 }, (_, i) => makeParticipant(i)),
    extendedOnce: true,
    extensionCount: 1,
    expiresAt: MAX_TOTAL_EXPIRY_MS,
  });
  assert.equal(evaluateRoomExpiry(room50Extended, MAX_TOTAL_EXPIRY_MS), 'refund');

  const room99Extended = makeRoom({
    participants: Array.from({ length: 99 }, (_, i) => makeParticipant(i)),
    extendedOnce: true,
    extensionCount: 1,
    expiresAt: MAX_TOTAL_EXPIRY_MS,
  });
  assert.equal(evaluateRoomExpiry(room99Extended, MAX_TOTAL_EXPIRY_MS), 'refund');

  // 100 players is complete (not eligible for refund when settled)
  const room100Completed = makeRoom({
    status: 'completed',
    participants: Array.from({ length: 100 }, (_, i) => makeParticipant(i)),
  });
  assert.equal(evaluateRoomExpiry(room100Completed, MAX_TOTAL_EXPIRY_MS), 'none');
});

test('tie-breaking uses centiseconds (2 decimals), assigns shared ranks, and splits prizes equally', () => {
  const participants: TournamentParticipant[] = [
    // Tied for 1st on both score (12) and 2-decimal time (42.34s -> 4234 centis)
    makeParticipant(0, { address: 'UQ_TIE_A', score: 12, durationMs: 42341, submittedAt: 100 }),
    makeParticipant(1, { address: 'UQ_TIE_B', score: 12, durationMs: 42349, submittedAt: 200 }),
    // Faster 3rd distinct entry gets rank 3 (skips 2!)
    makeParticipant(2, { address: 'UQ_THIRD', score: 12, durationMs: 42350, submittedAt: 300 }),
    // Suspicious player at rank 4 should be held from automatic payout
    makeParticipant(3, {
      address: 'UQ_SUS',
      score: 10,
      durationMs: 25000,
      submittedAt: 400,
      suspicious: true,
      suspiciousReason: 'impossible_speed_round_1',
    }),
  ];

  const ranked = rankParticipants(participants);
  assert.equal(ranked[0].rank, 1);
  assert.equal(ranked[1].rank, 1);
  assert.equal(ranked[2].rank, 3);
  assert.equal(ranked[3].rank, 4);
  assert.equal(formatRankingTime(42349, 2), '42.34s');

  const room = makeRoom({ participants });
  const plan = buildCompletionSettlementPlan(room);

  // Rank 1 (3000) + Rank 2 (2000) = 5000 split equally -> 2500 each
  const tieA = plan.prizePayouts.find((p) => p.address === 'UQ_TIE_A');
  const tieB = plan.prizePayouts.find((p) => p.address === 'UQ_TIE_B');
  const third = plan.prizePayouts.find((p) => p.address === 'UQ_THIRD');
  assert.equal(tieA?.amountCents, 2500);
  assert.equal(tieB?.amountCents, 2500);
  assert.equal(third?.amountCents, 1500);

  // Suspicious entry at rank 4 is held from automatic payout
  assert.equal(plan.prizePayouts.some((p) => p.address === 'UQ_SUS'), false);
  assert.equal(plan.heldPrizeReviews.length, 1);
  assert.equal(plan.heldPrizeReviews[0].address, 'UQ_SUS');
  assert.equal(plan.heldPrizeReviews[0].amountCents, 500);

  // Leaderboard reflects shared rank
  const lb = projectLeaderboard(makeRoom({ status: 'completed', participants }), 'UQ_TIE_A');
  assert.equal(lb[0].isSharedRank, true);
  assert.equal(lb[1].isSharedRank, true);
  assert.equal(lb[2].isSharedRank, false);
});

test('completion settlement pays top 10, credits valid referrals only, blocks self-referral', () => {
  const participants = Array.from({ length: 100 }, (_, i) =>
    makeParticipant(i, {
      referrerAddress:
        i === 0 ? 'UQ_REF_A' : i === 1 ? `UQ_PLAYER_${String(i).padStart(3, '0')}` : null, // idx 1 is self-referral
    })
  );
  const room = makeRoom({ participants });
  const plan = buildCompletionSettlementPlan(room);

  assert.equal(plan.prizePayouts.length, 10);
  assert.equal(plan.totalPrizePaidCents, 10000);
  assert.equal(plan.referralPayouts.length, 1); // self-referral excluded
  assert.equal(plan.totalReferralPaidCents, 10);
  assert.equal(plan.platformNetRevenueCents, 100 * 20 - 10);
});

test('refund plan refunds 100% of entry fee with zero referral payout', () => {
  const participants = [
    makeParticipant(0, { referrerAddress: 'UQ_REF_A' }),
    makeParticipant(1, { referrerAddress: 'UQ_REF_B' }),
  ];
  const room = makeRoom({ tierId: 'tier_6_00', participants });
  const refundPlan = buildRefundPlan(room);

  assert.equal(refundPlan.length, 2);
  assert.equal(refundPlan[0].amountCents, 600);
  assert.equal(refundPlan[1].amountCents, 600);
});

test('leaderboard blurs other players scores while active and reveals all when completed', () => {
  const participants = [
    makeParticipant(0, { address: 'UQ_OTHER', score: 90 }),
    makeParticipant(1, { address: 'UQ_ME', score: 75 }),
  ];
  const activeRoom = makeRoom({ status: 'active', participants });
  const activeView = projectLeaderboard(activeRoom, 'UQ_ME');

  const otherActive = activeView.find((r) => !r.isSelf)!;
  const selfActive = activeView.find((r) => r.isSelf)!;
  assert.equal(otherActive.scoreMasked, true);
  assert.equal(otherActive.score, null);
  assert.equal(selfActive.scoreMasked, false);
  assert.equal(selfActive.score, 75);

  const completedRoom = makeRoom({ status: 'completed', participants });
  const completedView = projectLeaderboard(completedRoom, 'UQ_ME');
  const otherDone = completedView.find((r) => !r.isSelf)!;
  assert.equal(otherDone.scoreMasked, false);
  assert.equal(otherDone.score, 90);
});

test('rules contain all 15 sections including overriding Room Extension and Disconnection policies', () => {
  assert.equal(TOURNAMENT_RULES_SECTIONS.length, 15);
  assert.equal(TOURNAMENT_RULES_SECTIONS[0].number, 1);
  assert.equal(TOURNAMENT_RULES_SECTIONS[14].number, 15);
  assert.match(TOURNAMENT_RULES_SECTIONS[6].body, /50 to 99 participants/);
  assert.match(TOURNAMENT_RULES_SECTIONS[6].body, /fewer than 50 participants/);
  assert.match(TOURNAMENT_RULES_SECTIONS[6].body, /fewer than 100 participants/);
  assert.match(TOURNAMENT_RULES_SECTIONS[14].body, /one free retry per tournament room/);
  assert.match(TOURNAMENT_RULES_SECTIONS[14].body, /disconnects a second time/);
  assert.match(TOURNAMENT_RULES_SECTIONS[14].body, /Practice mode disconnections do not affect this limit/);
});
