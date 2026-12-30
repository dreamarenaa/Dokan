import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CUP_BOO_THEMES,
  CUP_BOO_SLOGANS,
  getRoundDifficulty,
  resolveBallSlot,
  mixHex,
} from '../lib/cupBooEngine';
import {
  generateServerRoundSequence,
  startOrRestartOfficialSession,
  processCupBooAnswer,
  processCupBooDisconnect,
  sanitizeSessionForClient,
} from '../../server/cupBooSession';

test('Cup & Boo preserves all 12 pastel themes and exact slogan list without banned copy', () => {
  assert.equal(CUP_BOO_THEMES.length, 12);
  CUP_BOO_THEMES.forEach((tuple) => {
    assert.equal(tuple.length, 6);
    tuple.forEach((hex) => assert.match(hex, /^#[0-9a-f]{6}$/i));
  });
  assert.ok(CUP_BOO_SLOGANS.includes('Pure magic!'));
  assert.ok(CUP_BOO_SLOGANS.includes('The stars are yours!'));
  assert.equal(CUP_BOO_SLOGANS.some((s) => /amazing effort/i.test(s)), false);
});

test('difficulty scaling matches reference HTML algorithm', () => {
  assert.deepEqual(getRoundDifficulty(1), { count: 5, speed: 590, rotationChance: 0 });
  assert.equal(getRoundDifficulty(4).count, 7);
  assert.ok(getRoundDifficulty(4).rotationChance > 0);
  assert.equal(getRoundDifficulty(30).count, 16);
  assert.equal(getRoundDifficulty(40).speed, 190);
});

test('resolveBallSlot deterministically tracks swaps and 3-cup rotations', () => {
  assert.equal(
    resolveBallSlot(0, [
      { dest: [1, 0, 2] }, // 0 -> 1
      { dest: [2, 0, 1] }, // rotation dir=2: 1 -> 0
      { dest: [1, 2, 0] }, // rotation dir=1: 0 -> 1
    ]),
    1
  );
  for (let level = 1; level <= 20; level++) {
    const seq = generateServerRoundSequence(level);
    assert.ok(seq.ballStartSlot >= 0 && seq.ballStartSlot <= 2);
    assert.ok(seq.expectedEndSlot >= 0 && seq.expectedEndSlot <= 2);
    assert.equal(resolveBallSlot(seq.ballStartSlot, seq.moves), seq.expectedEndSlot);
  }
  assert.equal(mixHex('#000000', '#ffffff', 0.5), '#808080');
});

test('server session sanitizes secrets and never leaks expectedEndSlot', () => {
  const started = startOrRestartOfficialSession(undefined, 'DA-120-0001', 'UQ_USER_A', 1000);
  assert.equal(started.ok, true);
  if (!started.ok) return;
  const pub = sanitizeSessionForClient(started.session)!;
  assert.ok(pub.activeRound);
  assert.equal('expectedEndSlot' in (pub.activeRound as any), false);
  assert.equal('auditLog' in (pub as any), false);
});

test('official session validates correct answer, blocks replay/tampering, and flags impossible speed', () => {
  const t0 = 10_000;
  const started = startOrRestartOfficialSession(undefined, 'DA-120-0002', 'UQ_USER_B', t0);
  assert.equal(started.ok, true);
  if (!started.ok) return;
  const session = started.session;
  const round1 = session.activeRound!;

  // Wrong round token rejected & flagged suspicious
  const badToken = processCupBooAnswer(session, {
    sessionToken: session.sessionToken,
    roundToken: 'tampered',
    roundNumber: 1,
    selectedSlot: round1.expectedEndSlot,
    nowMs: t0 + round1.choreographyMs + 500,
  });
  assert.equal(badToken.ok, false);
  assert.equal(session.suspicious, true);

  // Answer submitted validly in time -> advances to level 2, score 1
  const r1Ans = processCupBooAnswer(session, {
    sessionToken: session.sessionToken,
    roundToken: round1.roundToken,
    roundNumber: 1,
    selectedSlot: round1.expectedEndSlot,
    nowMs: t0 + round1.choreographyMs + 900,
  });
  assert.equal(r1Ans.ok, true);
  if (!r1Ans.ok) return;
  assert.equal(r1Ans.correct, true);
  assert.equal(r1Ans.score, 1);
  assert.equal(r1Ans.level, 2);
  assert.equal(r1Ans.finalized, false);
  assert.ok(r1Ans.nextRound);

  // Replay of round 1 blocked
  const replay = processCupBooAnswer(session, {
    sessionToken: session.sessionToken,
    roundToken: round1.roundToken,
    roundNumber: 1,
    selectedSlot: round1.expectedEndSlot,
    nowMs: t0 + round1.choreographyMs + 1000,
  });
  assert.equal(replay.ok, false);

  // Wrong answer on round 2 finalizes official attempt immediately (no retry granted)
  const round2 = session.activeRound!;
  const wrongSlot = (round2.expectedEndSlot + 1) % 3;
  const r2Ans = processCupBooAnswer(session, {
    sessionToken: session.sessionToken,
    roundToken: round2.roundToken,
    roundNumber: 2,
    selectedSlot: wrongSlot,
    nowMs: round2.issuedAtMs + round2.choreographyMs + 600,
  });
  assert.equal(r2Ans.ok, true);
  if (!r2Ans.ok) return;
  assert.equal(r2Ans.correct, false);
  assert.equal(r2Ans.finalized, true);
  assert.equal(r2Ans.score, 1);
  assert.equal(r2Ans.lastCompletedLevel, 1);
});

test('impossible fast answer is flagged suspicious while timeout finalizes without retry', () => {
  const t0 = 50_000;
  const started = startOrRestartOfficialSession(undefined, 'DA-120-0003', 'UQ_USER_FAST', t0);
  assert.equal(started.ok, true);
  if (!started.ok) return;
  const session = started.session;
  const round1 = session.activeRound!;

  const fastRes = processCupBooAnswer(session, {
    sessionToken: session.sessionToken,
    roundToken: round1.roundToken,
    roundNumber: 1,
    selectedSlot: round1.expectedEndSlot,
    nowMs: t0 + 100, // impossible: choreography takes several seconds
  });
  assert.equal(fastRes.ok, true);
  assert.equal(session.suspicious, true);

  const round2 = session.activeRound!;
  const timeoutRes = processCupBooAnswer(session, {
    sessionToken: session.sessionToken,
    roundToken: round2.roundToken,
    roundNumber: 2,
    selectedSlot: -1,
    nowMs: round2.issuedAtMs + round2.choreographyMs + 5500,
  });
  assert.equal(timeoutRes.ok, true);
  if (!timeoutRes.ok) return;
  assert.equal(timeoutRes.timedOut, true);
  assert.equal(timeoutRes.finalized, true);
});

test('overriding Disconnection Policy: 1st disconnect grants 1 free retry from L1/0/0; 2nd disconnect auto-finalizes', () => {
  // Practice disconnect (no official session) is ignored
  assert.equal(processCupBooDisconnect(undefined, undefined, 1000).action, 'ignored');

  // Attempt 1 starts and scores 2 points before 1st disconnect
  const t0 = 100_000;
  const started1 = startOrRestartOfficialSession(undefined, 'DA-120-0004', 'UQ_USER_DC', t0);
  assert.equal(started1.ok, true);
  if (!started1.ok) return;
  const session = started1.session;

  let r = session.activeRound!;
  processCupBooAnswer(session, {
    sessionToken: session.sessionToken,
    roundToken: r.roundToken,
    roundNumber: 1,
    selectedSlot: r.expectedEndSlot,
    nowMs: r.issuedAtMs + r.choreographyMs + 800,
  });
  assert.equal(session.score, 1);

  // 1st disconnect: attempt discarded, free retry granted at Level 1 / Score 0 / Time 0
  const dc1 = processCupBooDisconnect(session, session.sessionToken, t0 + 20_000);
  assert.equal(dc1.action, 'retry_granted');
  assert.equal(dc1.disconnectCount, 1);
  assert.equal(session.status, 'interrupted');
  assert.equal(session.score, 0);
  assert.equal(session.level, 1);
  assert.equal(session.lastCompletedLevel, 0);
  assert.equal(session.lastValidTimeMs, 0);

  // Restart official retry (attempt 2) from Level 1
  const started2 = startOrRestartOfficialSession(session, 'DA-120-0004', 'UQ_USER_DC', t0 + 30_000);
  assert.equal(started2.ok, true);
  if (!started2.ok) return;
  assert.equal(session.attemptNumber, 2);
  assert.equal(session.score, 0);
  assert.equal(session.level, 1);

  // Score 1 valid round on retry attempt
  r = session.activeRound!;
  processCupBooAnswer(session, {
    sessionToken: session.sessionToken,
    roundToken: r.roundToken,
    roundNumber: 1,
    selectedSlot: r.expectedEndSlot,
    nowMs: r.issuedAtMs + r.choreographyMs + 750,
  });
  assert.equal(session.score, 1);
  assert.equal(session.lastCompletedLevel, 1);
  const validTimeBeforeDc2 = session.lastValidTimeMs;
  assert.ok(validTimeBeforeDc2 > 0);

  // 2nd disconnect: auto-finalizes last valid score (1), completed level (1), and valid timeMs
  const dc2 = processCupBooDisconnect(session, session.sessionToken, t0 + 50_000);
  assert.equal(dc2.action, 'finalized');
  assert.equal(dc2.disconnectCount, 2);
  assert.equal(session.status, 'finalized');
  assert.deepEqual(dc2.finalRecord, {
    score: 1,
    level: 1,
    durationMs: validTimeBeforeDc2,
    suspicious: false,
    suspiciousReason: undefined,
  });

  // Cannot restart again after 2nd disconnect
  const blocked = startOrRestartOfficialSession(session, 'DA-120-0004', 'UQ_USER_DC', t0 + 60_000);
  assert.equal(blocked.ok, false);
});
