import crypto from 'crypto';
import {
  CUP_BOO_ANSWER_WINDOW_MS,
  CUP_BOO_REST_WINDOW_MS,
  computeRoundChoreographyMs,
  getRoundDifficulty,
  resolveBallSlot,
  type CupBooMove,
} from '../src/lib/cupBooEngine.js';

export type CupBooSessionStatus = 'active' | 'interrupted' | 'finalized';

export interface CupBooAuditEvent {
  at: number;
  type:
    | 'session_started'
    | 'round_issued'
    | 'answer_correct'
    | 'answer_wrong'
    | 'answer_timeout'
    | 'replay_blocked'
    | 'token_mismatch'
    | 'suspicious_speed'
    | 'disconnect_retry_granted'
    | 'disconnect_finalized';
  roundNumber?: number;
  detail?: string;
}

export interface CupBooActiveRound {
  roundNumber: number;
  roundToken: string;
  level: number;
  ballStartSlot: number;
  moves: CupBooMove[];
  expectedEndSlot: number; // NEVER returned to client
  choreographyMs: number;
  issuedAtMs: number;
  answerEarliestValidAtMs: number;
  answerDeadlineMs: number;
  answered: boolean;
}

export interface CupBooSession {
  key: string; // `${roomId}:${normAddress}`
  roomId: string;
  address: string;
  sessionToken: string;
  status: CupBooSessionStatus;
  attemptNumber: 1 | 2;
  disconnectCount: number; // 0, 1, or 2
  score: number;
  level: number; // current level to play (starts at 1)
  lastCompletedLevel: number; // starts at 0
  lastValidTimeMs: number; // continuous elapsed attempt time at last verified answer
  attemptStartedAtMs: number;
  activeRound: CupBooActiveRound | null;
  answeredRounds: number[];
  restUntilMs: number | null;
  suspicious: boolean;
  suspiciousFlags: string[];
  finalReason: 'wrong' | 'timeout' | 'disconnect' | null;
  finalizedAtMs: number | null;
  auditLog: CupBooAuditEvent[];
  createdAtMs: number;
  updatedAtMs: number;
}

export interface PublicCupBooRoundDTO {
  roundNumber: number;
  roundToken: string;
  level: number;
  ballStartSlot: number;
  moves: CupBooMove[];
  choreographyMs: number;
  answerWindowMs: number;
  restWindowMs: number;
}

export interface PublicCupBooSessionDTO {
  sessionToken: string;
  status: CupBooSessionStatus;
  attemptNumber: 1 | 2;
  disconnectCount: number;
  canRetryOfficial: boolean;
  score: number;
  level: number;
  lastCompletedLevel: number;
  lastValidTimeMs: number;
  suspicious: boolean;
  finalReason: 'wrong' | 'timeout' | 'disconnect' | null;
  activeRound: PublicCupBooRoundDTO | null;
}

const SERVER_DRIFT_TOLERANCE_MS = 1800; // allow modest network latency before timing out
const SUSPICIOUS_EARLY_MS = 700; // answering before animation could physically finish

function randomToken(bytes = 24): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function safeTokenEquals(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Generates a single server-authoritative shuffle sequence using CSPRNG
 * matching the exact difficulty & movement algorithm in cup-and-boo.html.
 */
export function generateServerRoundSequence(level: number): {
  ballStartSlot: number;
  moves: CupBooMove[];
  expectedEndSlot: number;
  choreographyMs: number;
} {
  const { count, speed, rotationChance } = getRoundDifficulty(level);
  const ballStartSlot = crypto.randomInt(0, 3);
  const moves: CupBooMove[] = [];

  for (let i = 0; i < count; i++) {
    // Integer precision 0..9999 for CSPRNG probability matching
    const roll = crypto.randomInt(0, 10000) / 10000;
    if (level >= 4 && roll < rotationChance) {
      const dir = crypto.randomInt(0, 2) === 0 ? 1 : 2;
      const dest: [number, number, number] = [
        (0 + dir) % 3,
        (1 + dir) % 3,
        (2 + dir) % 3,
      ];
      const arcs: [number, number, number] = dir === 1 ? [-48, 8, 48] : [48, 8, -48];
      moves.push({ dest, arcs, speed });
    } else {
      const dest: [number, number, number] = [0, 1, 2];
      const arcs: [number, number, number] = [0, 0, 0];
      const a = crypto.randomInt(0, 3);
      const b = (a + 1 + crypto.randomInt(0, 2)) % 3;
      dest[a] = b;
      dest[b] = a;
      const sign = crypto.randomInt(0, 2) === 0 ? -1 : 1;
      arcs[a] = sign * 46;
      arcs[b] = -sign * 46;
      moves.push({ dest, arcs, speed });
    }
  }

  const expectedEndSlot = resolveBallSlot(ballStartSlot, moves);
  const choreographyMs = computeRoundChoreographyMs(moves);

  return { ballStartSlot, moves, expectedEndSlot, choreographyMs };
}

function appendAudit(session: CupBooSession, event: CupBooAuditEvent): void {
  session.auditLog.push(event);
  if (session.auditLog.length > 100) {
    session.auditLog = session.auditLog.slice(-100);
  }
}

function flagSuspicious(session: CupBooSession, reason: string, nowMs: number, roundNumber?: number): void {
  session.suspicious = true;
  if (!session.suspiciousFlags.includes(reason)) {
    session.suspiciousFlags.push(reason);
  }
  appendAudit(session, {
    at: nowMs,
    type: 'suspicious_speed',
    roundNumber,
    detail: reason,
  });
}

function issueRound(session: CupBooSession, nowMs: number): CupBooActiveRound {
  const nextRoundNumber = session.lastCompletedLevel + 1;
  const seq = generateServerRoundSequence(session.level);
  const round: CupBooActiveRound = {
    roundNumber: nextRoundNumber,
    roundToken: randomToken(18),
    level: session.level,
    ballStartSlot: seq.ballStartSlot,
    moves: seq.moves,
    expectedEndSlot: seq.expectedEndSlot,
    choreographyMs: seq.choreographyMs,
    issuedAtMs: nowMs,
    answerEarliestValidAtMs: nowMs + Math.max(0, seq.choreographyMs - SUSPICIOUS_EARLY_MS),
    answerDeadlineMs: nowMs + seq.choreographyMs + CUP_BOO_ANSWER_WINDOW_MS + SERVER_DRIFT_TOLERANCE_MS,
    answered: false,
  };
  session.activeRound = round;
  session.restUntilMs = null;
  session.updatedAtMs = nowMs;
  appendAudit(session, {
    at: nowMs,
    type: 'round_issued',
    roundNumber: nextRoundNumber,
    detail: `level=${session.level},moves=${seq.moves.length}`,
  });
  return round;
}

export function startOrRestartOfficialSession(
  existing: CupBooSession | undefined,
  roomId: string,
  address: string,
  nowMs: number
): { ok: true; session: CupBooSession } | { ok: false; status: number; error: string } {
  const key = `${roomId}:${address.trim().toLowerCase()}`;

  if (existing) {
    if (existing.status === 'finalized') {
      return {
        ok: false,
        status: 409,
        error: 'Your official tournament attempt for this room has already been finalized.',
      };
    }

    if (existing.status === 'active') {
      // Starting while already active is treated cleanly as a refresh/re-check:
      // per the overriding Disconnection Policy, do NOT silently create a duplicate active session.
      // Client should have disconnected via pagehide/unmount or must use retry state.
      return { ok: true, session: existing };
    }

    if (existing.status === 'interrupted') {
      if (existing.disconnectCount >= 2) {
        return {
          ok: false,
          status: 409,
          error: 'No retries remaining for this tournament room.',
        };
      }
      // 1st disconnect free retry: always restart cleanly from LEVEL 1, SCORE 0, TIME 0
      existing.sessionToken = randomToken(24);
      existing.status = 'active';
      existing.attemptNumber = 2;
      existing.score = 0;
      existing.level = 1;
      existing.lastCompletedLevel = 0;
      existing.lastValidTimeMs = 0;
      existing.attemptStartedAtMs = nowMs;
      existing.answeredRounds = [];
      existing.activeRound = null;
      existing.restUntilMs = null;
      existing.finalReason = null;
      existing.finalizedAtMs = null;
      appendAudit(existing, {
        at: nowMs,
        type: 'session_started',
        detail: 'attempt=2 (free retry after 1st disconnect)',
      });
      issueRound(existing, nowMs);
      return { ok: true, session: existing };
    }
  }

  const session: CupBooSession = {
    key,
    roomId,
    address,
    sessionToken: randomToken(24),
    status: 'active',
    attemptNumber: 1,
    disconnectCount: 0,
    score: 0,
    level: 1,
    lastCompletedLevel: 0,
    lastValidTimeMs: 0,
    attemptStartedAtMs: nowMs,
    activeRound: null,
    answeredRounds: [],
    restUntilMs: null,
    suspicious: false,
    suspiciousFlags: [],
    finalReason: null,
    finalizedAtMs: null,
    auditLog: [],
    createdAtMs: nowMs,
    updatedAtMs: nowMs,
  };
  appendAudit(session, {
    at: nowMs,
    type: 'session_started',
    detail: 'attempt=1',
  });
  issueRound(session, nowMs);
  return { ok: true, session };
}

export interface SubmitAnswerResult {
  ok: true;
  correct: boolean;
  timedOut: boolean;
  actualSlot: number;
  score: number;
  level: number;
  lastCompletedLevel: number;
  lastValidTimeMs: number;
  finalized: boolean;
  suspicious: boolean;
  nextRound: PublicCupBooRoundDTO | null;
}

export function processCupBooAnswer(
  session: CupBooSession,
  params: {
    sessionToken: string;
    roundToken: string;
    roundNumber: number;
    selectedSlot: number; // 0, 1, 2 or -1 for timeout
    nowMs: number;
  }
): SubmitAnswerResult | { ok: false; status: number; error: string } {
  const { nowMs } = params;

  if (session.status !== 'active') {
    return { ok: false, status: 409, error: 'Official session is not active.' };
  }

  if (!safeTokenEquals(session.sessionToken, params.sessionToken)) {
    flagSuspicious(session, 'session_token_mismatch', nowMs, params.roundNumber);
    appendAudit(session, {
      at: nowMs,
      type: 'token_mismatch',
      roundNumber: params.roundNumber,
      detail: 'invalid session token',
    });
    return { ok: false, status: 403, error: 'Invalid session token.' };
  }

  const round = session.activeRound;
  if (!round) {
    return { ok: false, status: 409, error: 'No active round is currently open.' };
  }

  if (
    round.answered ||
    session.answeredRounds.includes(params.roundNumber) ||
    params.roundNumber !== round.roundNumber
  ) {
    appendAudit(session, {
      at: nowMs,
      type: 'replay_blocked',
      roundNumber: params.roundNumber,
      detail: `expected=${round.roundNumber}`,
    });
    return { ok: false, status: 409, error: 'Round answer already recorded or out of order.' };
  }

  if (!safeTokenEquals(round.roundToken, params.roundToken)) {
    flagSuspicious(session, 'round_token_mismatch', nowMs, params.roundNumber);
    appendAudit(session, {
      at: nowMs,
      type: 'token_mismatch',
      roundNumber: params.roundNumber,
      detail: 'invalid round token',
    });
    return { ok: false, status: 403, error: 'Invalid round token.' };
  }

  const selected = params.selectedSlot;
  if (!Number.isInteger(selected)) return {ok:false,status:400,error:"Invalid cup selection."};
  if (selected !== -1 && (selected < 0 || selected > 2)) {
    return { ok: false, status: 400, error: 'Invalid cup selection.' };
  }

  if (selected === -1 && nowMs < round.issuedAtMs + round.choreographyMs + CUP_BOO_ANSWER_WINDOW_MS - SUSPICIOUS_EARLY_MS) {
    flagSuspicious(session, 'premature_timeout', nowMs, params.roundNumber);
    return {ok:false,status:409,error:'Answer time has not expired.'};
  }

  // Flag suspiciously fast answers submitted before the animation could finish
  if (selected !== -1 && nowMs < round.answerEarliestValidAtMs) {
    flagSuspicious(
      session,
      `impossible_speed_round_${round.roundNumber}_${nowMs - round.issuedAtMs}ms_vs_${round.choreographyMs}ms`,
      nowMs,
      round.roundNumber
    );
  }

  const timedOut = selected === -1 || nowMs > round.answerDeadlineMs;
  const actualSlot = round.expectedEndSlot;
  const correct = !timedOut && selected === actualSlot;

  // Continuous server-clock duration includes reveal, shuffle and between-round rest.
  // Late timeout requests cannot inflate the elapsed time past the deadline.
  session.lastValidTimeMs = Math.max(session.lastValidTimeMs, Math.min(nowMs, round.answerDeadlineMs) - session.attemptStartedAtMs);

  round.answered = true;
  session.answeredRounds.push(round.roundNumber);
  session.updatedAtMs = nowMs;

  if (correct) {
    session.score += 1;
    session.lastCompletedLevel = round.level;
    session.level += 1;
    appendAudit(session, {
      at: nowMs,
      type: 'answer_correct',
      roundNumber: round.roundNumber,
      detail: `score=${session.score},timeMs=${session.lastValidTimeMs}`,
    });

    const nextRound = issueRound(session, nowMs + CUP_BOO_REST_WINDOW_MS + 1000);
    // Re-base issuedAtMs gracefully so server deadline doesn't expire early during client reveal+rest
    // Reveal takes ~1260ms and rest takes 5000ms.
    nextRound.issuedAtMs = nowMs + 1260 + CUP_BOO_REST_WINDOW_MS;
    nextRound.answerEarliestValidAtMs =
      nextRound.issuedAtMs + Math.max(0, nextRound.choreographyMs - SUSPICIOUS_EARLY_MS);
    nextRound.answerDeadlineMs =
      nextRound.issuedAtMs + nextRound.choreographyMs + CUP_BOO_ANSWER_WINDOW_MS + SERVER_DRIFT_TOLERANCE_MS;

    return {
      ok: true,
      correct: true,
      timedOut: false,
      actualSlot,
      score: session.score,
      level: session.level,
      lastCompletedLevel: session.lastCompletedLevel,
      lastValidTimeMs: session.lastValidTimeMs,
      finalized: false,
      suspicious: session.suspicious,
      nextRound: sanitizeRoundForClient(nextRound),
    };
  }

  // Wrong answer or timeout finalizes official attempt immediately (no free retry granted)
  session.status = 'finalized';
  session.finalReason = timedOut ? 'timeout' : 'wrong';
  session.finalizedAtMs = nowMs;
  session.activeRound = null;
  appendAudit(session, {
    at: nowMs,
    type: timedOut ? 'answer_timeout' : 'answer_wrong',
    roundNumber: round.roundNumber,
    detail: `score=${session.score},level=${session.lastCompletedLevel},timeMs=${session.lastValidTimeMs}`,
  });

  return {
    ok: true,
    correct: false,
    timedOut,
    actualSlot,
    score: session.score,
    level: session.level,
    lastCompletedLevel: session.lastCompletedLevel,
    lastValidTimeMs: session.lastValidTimeMs,
    finalized: true,
    suspicious: session.suspicious,
    nextRound: null,
  };
}

export interface DisconnectResult {
  action: 'ignored' | 'retry_granted' | 'finalized';
  disconnectCount: number;
  finalRecord?: {
    score: number;
    level: number;
    durationMs: number;
    suspicious: boolean;
    suspiciousReason?: string;
  };
}

/**
 * Applies the overriding Disconnection & Retry Policy:
 * - 1st disconnect during an active official attempt: NOT recorded; grants 1 free retry (L1/0/0).
 * - 2nd disconnect during the retry attempt: auto-finalizes last valid score, completed level, and timeMs.
 * - Practice disconnects or already-finalized sessions are completely ignored.
 */
export function processCupBooDisconnect(
  session: CupBooSession | undefined,
  sessionToken: string | undefined,
  nowMs: number
): DisconnectResult {
  if (!session || session.status !== 'active') {
    return {
      action: 'ignored',
      disconnectCount: session?.disconnectCount ?? 0,
    };
  }

  // If caller supplied a sessionToken, require exact match to prevent stale tab disconnects
  if (sessionToken && !safeTokenEquals(session.sessionToken, sessionToken)) {
    return {
      action: 'ignored',
      disconnectCount: session.disconnectCount,
    };
  }

  session.disconnectCount += 1;
  session.activeRound = null;
  session.restUntilMs = null;
  session.updatedAtMs = nowMs;

  if (session.disconnectCount === 1) {
    // 1st disconnect: interrupted attempt is NOT recorded; reset to free retry state
    session.status = 'interrupted';
    session.score = 0;
    session.level = 1;
    session.lastCompletedLevel = 0;
    session.lastValidTimeMs = 0;
    session.answeredRounds = [];
    appendAudit(session, {
      at: nowMs,
      type: 'disconnect_retry_granted',
      detail: '1st disconnect - attempt discarded, 1 free retry granted from Level 1',
    });
    return {
      action: 'retry_granted',
      disconnectCount: 1,
    };
  }

  // 2nd disconnect: auto-finalize last valid progress immediately, no further retries
  session.status = 'finalized';
  session.finalReason = 'disconnect';
  session.finalizedAtMs = nowMs;
  appendAudit(session, {
    at: nowMs,
    type: 'disconnect_finalized',
    detail: `2nd disconnect - finalized score=${session.score},level=${session.lastCompletedLevel},timeMs=${session.lastValidTimeMs}`,
  });

  return {
    action: 'finalized',
    disconnectCount: session.disconnectCount,
    finalRecord: {
      score: session.score,
      level: session.lastCompletedLevel,
      durationMs: Math.max(0, session.lastValidTimeMs),
      suspicious: session.suspicious,
      suspiciousReason:
        session.suspiciousFlags.length > 0 ? session.suspiciousFlags.join('; ') : undefined,
    },
  };
}

export function sanitizeRoundForClient(round: CupBooActiveRound): PublicCupBooRoundDTO {
  return {
    roundNumber: round.roundNumber,
    roundToken: round.roundToken,
    level: round.level,
    ballStartSlot: round.ballStartSlot,
    moves: round.moves.map((m) => ({
      dest: [...m.dest] as [number, number, number],
      arcs: [...m.arcs] as [number, number, number],
      speed: m.speed,
    })),
    choreographyMs: round.choreographyMs,
    answerWindowMs: CUP_BOO_ANSWER_WINDOW_MS,
    restWindowMs: CUP_BOO_REST_WINDOW_MS,
  };
}

export function sanitizeSessionForClient(session: CupBooSession | null): PublicCupBooSessionDTO | null {
  if (!session) return null;
  return {
    sessionToken: session.sessionToken,
    status: session.status,
    attemptNumber: session.attemptNumber,
    disconnectCount: session.disconnectCount,
    canRetryOfficial: session.status === 'interrupted' && session.disconnectCount === 1,
    score: session.score,
    level: session.level,
    lastCompletedLevel: session.lastCompletedLevel,
    lastValidTimeMs: session.lastValidTimeMs,
    suspicious: session.suspicious,
    finalReason: session.finalReason,
    activeRound: session.activeRound ? sanitizeRoundForClient(session.activeRound) : null,
  };
}
