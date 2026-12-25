import { toncenterRead } from './toncenterTransport.js';
import { Address } from '@ton/core';
import { WITHDRAWAL_FEE_NANO, withdrawalQuote, roomCanFinalize, RECORD_WINDOW_MS } from './arenaPolicy.js';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { Express, Request, Response, NextFunction } from 'express';
import {
  getHotWalletStatus,
  isEmergencyPaused,
  setEmergencyPaused,
  updateHotWalletRuntimeConfig,
  executeHotWalletTransfer,
} from './hotWallet.js';

export const NANO_MULTIPLIER = 1_000_000_000;
export const ROOM_CAPACITY = 100;
export const LAUNCH_WINDOW_DAYS = 40;
export const TERMS_VERSION = '2026-12-christmas-v1';

export type TierId = 'tier_1' | 'tier_5';
export type TournamentStatus = 'pending' | 'active' | 'completed' | 'cancelled' | 'refunded';
export type SubmissionStatus = 'not_started' | 'pending_submission' | 'submitted' | 'verified';
export type ReferralRole = 'standard' | 'partner';

export interface TierConfig {
  id: TierId;
  title: string;
  shortLabel: string;
  gameName: string;
  entryFeeNano: number;
  prizePoolNano: number;
  remainderNano: number;
  referralPoolNano: number;
  platformShareNano: number;
  referralRewardPerEntryNano: number;
  prizes: { rank: number; amountNano: number }[];
}

export const TIERS: Record<TierId, TierConfig> = {
  tier_1: {
    id: 'tier_1',
    title: 'Tournament 1',
    shortLabel: '1.20 Gram',
    gameName: 'PEEKABOO',
    entryFeeNano: 1_200_000_000,
    prizePoolNano: 100_000_000_000,
    remainderNano: 20_000_000_000,
    referralPoolNano: 10_000_000_000,
    platformShareNano: 10_000_000_000,
    referralRewardPerEntryNano: 100_000_000,
    prizes: [
      { rank: 1, amountNano: 30_000_000_000 },
      { rank: 2, amountNano: 20_000_000_000 },
      { rank: 3, amountNano: 15_000_000_000 },
      { rank: 4, amountNano: 5_000_000_000 },
      { rank: 5, amountNano: 5_000_000_000 },
      { rank: 6, amountNano: 5_000_000_000 },
      { rank: 7, amountNano: 5_000_000_000 },
      { rank: 8, amountNano: 5_000_000_000 },
      { rank: 9, amountNano: 5_000_000_000 },
      { rank: 10, amountNano: 5_000_000_000 },
    ],
  },
  tier_5: {
    id: 'tier_5',
    title: 'Tournament 5',
    shortLabel: '6.00 Gram',
    gameName: 'PEEKABOO',
    entryFeeNano: 6_000_000_000,
    prizePoolNano: 500_000_000_000,
    remainderNano: 100_000_000_000,
    referralPoolNano: 50_000_000_000,
    platformShareNano: 50_000_000_000,
    referralRewardPerEntryNano: 500_000_000,
    prizes: [
      { rank: 1, amountNano: 150_000_000_000 },
      { rank: 2, amountNano: 100_000_000_000 },
      { rank: 3, amountNano: 75_000_000_000 },
      { rank: 4, amountNano: 25_000_000_000 },
      { rank: 5, amountNano: 25_000_000_000 },
      { rank: 6, amountNano: 25_000_000_000 },
      { rank: 7, amountNano: 25_000_000_000 },
      { rank: 8, amountNano: 25_000_000_000 },
      { rank: 9, amountNano: 25_000_000_000 },
      { rank: 10, amountNano: 25_000_000_000 },
    ],
  },
};

function getPrizeForRank(tierId: TierId, rank: number): number {
  const row = TIERS[tierId].prizes.find((p) => p.rank === rank);
  return row ? row.amountNano : 0;
}

interface StoredEntry {
  playerAddress: string;
  attemptId: string;
  attemptToken: string;
  submissionStatus: SubmissionStatus;
  score: number | null;
  reactionMs: number | null;
  roundsCleared: number;
  acceptedTermsVersion: string;
  referrerCode: string | null;
  enteredAt: string;
  submittedAt: string | null;
  finalRank: number | null;
  prizeNano: number;
  payoutStatus: 'none' | 'pending' | 'credited' | 'refunded';
}

interface StoredRoom {
  id: string;
  roomCode: string;
  tierId: TierId;
  title: string;
  status: TournamentStatus;
  capacity: number;
  deadlineAt: string;
  leaderboardRevealed: boolean;
  entries: StoredEntry[];
  createdAt: string;
  finalizedAt: string | null;
  filledAt?: string | null;
}

interface LedgerEntry {
  id: string;
  userAddress: string;
  kind: 'deposit' | 'withdraw' | 'entry' | 'prize' | 'refund' | 'referral' | 'platform_fee';
  amountNano: number;
  status: 'completed' | 'pending' | 'refunded' | 'rejected';
  reference: string;
  title: string;
  createdAt: string;
}

interface WithdrawalItem {
  id: string;
  userAddress: string;
  amountNano: number;
  feeNano?: number;
  netNano?: number;
  status: 'pending' | 'processing' | 'paid' | 'rejected';
  txNote?: string;
  createdAt: string;
  updatedAt: string;
}

interface UserAccount {
  address: string;
  balanceNano: number;
  referralRole: ReferralRole;
  referralCode: string;
  referredByCode: string | null;
  totalInvited: number;
  eligibleEntries: number;
  pendingReferralNano: number;
  settledReferralNano: number;
}

interface ReferralRewardRecord {
  id: string;
  referrerAddress: string;
  inviteeAddress: string;
  roomCode: string;
  tierId: TierId;
  rewardNano: number;
  status: 'pending_finalization' | 'settled' | 'voided';
  createdAt: string;
}

interface TournamentStore {
  version: number;
  adminPasswordHash: string | null; // scrypt "salt:hash"
  adminPasswordSalt: string | null;
  platformReserveNano: number;
  rooms: StoredRoom[];
  users: Record<string, UserAccount>;
  ledger: LedgerEntry[];
  withdrawals: WithdrawalItem[];
  referralRewards: ReferralRewardRecord[];
  processedDepositRefs: string[];
}

const STORE_PATH = path.join(process.cwd(), 'christmas_arena_store.json');
const HMAC_SECRET = process.env.ATTEMPT_HMAC_SECRET || crypto.randomBytes(32).toString('hex');

// Ephemeral in-memory admin session tokens (never persisted in browser localStorage)
const adminSessions = new Map<string, { createdAt: number; expiresAt: number }>();
const ADMIN_SESSION_TTL_MS = 12 * 60 * 60 * 1000;

// Per-room & per-user mutex queues to eliminate race conditions on seat #100 and balance deductions
const mutexChains = new Map<string, Promise<unknown>>();
async function withLock<T>(key: string, fn: () => Promise<T> | T): Promise<T> {
  const prev = mutexChains.get(key) || Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((res) => {
    release = res;
  });
  const tail = prev.then(() => current);
  mutexChains.set(key, tail);
  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (mutexChains.get(key) === tail) {
      mutexChains.delete(key);
    }
  }
}

function hashPassword(password: string, existingSalt?: string): { salt: string; hash: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

function verifyPassword(password: string, salt: string, storedHashHex: string): boolean {
  const candidate = crypto.scryptSync(password, salt, 64);
  const stored = Buffer.from(storedHashHex, 'hex');
  if (candidate.length !== stored.length) return false;
  return crypto.timingSafeEqual(candidate, stored);
}

function signAttemptToken(roomId: string, attemptId: string, playerAddress: string): string {
  return crypto
    .createHmac('sha256', HMAC_SECRET)
    .update(`${roomId}:${attemptId}:${playerAddress}`)
    .digest('hex');
}

function createInitialStore(): TournamentStore {
  const now = Date.now();
  const days = (d: number) => new Date(now + d * 24 * 60 * 60 * 1000).toISOString();

  return {
    version: 1,
    adminPasswordHash: null,
    adminPasswordSalt: null,
    platformReserveNano: 0,
    rooms: [
      {
        id: 'xmas-1g-101',
        roomCode: 'XMAS-1G-101',
        tierId: 'tier_1',
        title: 'Snowflake Cup #101',
        status: 'active',
        capacity: ROOM_CAPACITY,
        deadlineAt: days(LAUNCH_WINDOW_DAYS),
        leaderboardRevealed: false,
        entries: [],
        createdAt: new Date(now).toISOString(),
        finalizedAt: null,
      },
      {
        id: 'xmas-5g-201',
        roomCode: 'XMAS-5G-201',
        tierId: 'tier_5',
        title: 'Aurora Crown #201',
        status: 'active',
        capacity: ROOM_CAPACITY,
        deadlineAt: days(LAUNCH_WINDOW_DAYS),
        leaderboardRevealed: false,
        entries: [],
        createdAt: new Date(now).toISOString(),
        finalizedAt: null,
      },
    ],
    users: {},
    ledger: [],
    withdrawals: [],
    referralRewards: [],
    processedDepositRefs: [],
  };
}

let storeCache: TournamentStore | null = null;

function loadStore(): TournamentStore {
  if (storeCache) return storeCache;
  try {
    if (fs.existsSync(STORE_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(STORE_PATH, 'utf-8')) as TournamentStore;
      if (parsed && Array.isArray(parsed.rooms)) {
        storeCache = parsed;
        return storeCache;
      }
    }
  } catch (e) {
    console.error('[TournamentEngine] Failed to read store file:', e);
  }
  storeCache = createInitialStore();
  persistStore();
  return storeCache;
}

function persistStore() {
  if (!storeCache) return;
  try {
    const tmp = `${STORE_PATH}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(storeCache, null, 2), 'utf-8');
    fs.renameSync(tmp, STORE_PATH);
  } catch (e) {
    console.error('[TournamentEngine] Failed to persist store:', e);
  }
}

function getOrCreateUser(store: TournamentStore, rawAddress: string): UserAccount {
  const addr = String(rawAddress || '').trim();
  if (!store.users[addr]) {
    const shortCode = `DA${crypto.createHash('sha256').update(addr).digest('hex').slice(0, 6).toUpperCase()}`;
    store.users[addr] = {
      address: addr,
      balanceNano: 0,
      referralRole: 'standard',
      referralCode: shortCode,
      referredByCode: null,
      totalInvited: 0,
      eligibleEntries: 0,
      pendingReferralNano: 0,
      settledReferralNano: 0,
    };
  }
  return store.users[addr];
}

function addLedger(
  store: TournamentStore,
  userAddress: string,
  kind: LedgerEntry['kind'],
  amountNano: number,
  status: LedgerEntry['status'],
  reference: string,
  title: string
) {
  store.ledger.unshift({
    id: `led_${crypto.randomBytes(6).toString('hex')}`,
    userAddress,
    kind,
    amountNano: Math.round(amountNano),
    status,
    reference,
    title,
    createdAt: new Date().toISOString(),
  });
  if (store.ledger.length > 5000) store.ledger.length = 5000;
}

function isValidTonAddressFormat(addr: string): boolean {
  const trimmed = (addr || '').trim();
  if (trimmed.length < 20 || trimmed.length > 80) return false;
  return /^[A-Za-z0-9:_-]+$/.test(trimmed);
}

/** Public view of a room — NEVER exposes other players' scores before completion */
function serializeRoomForClient(room: StoredRoom, requesterAddress?: string) {
  const userEntry = requesterAddress
    ? room.entries.find((e) => e.playerAddress === requesterAddress)
    : undefined;
  const incompleteRecordsCount = room.entries.filter(
    (e) => e.submissionStatus === 'not_started' || e.submissionStatus === 'pending_submission'
  ).length;

  return {
    id: room.id,
    roomCode: room.roomCode,
    tierId: room.tierId,
    title: room.title,
    status: room.status,
    filledCount: room.entries.length,
    capacity: room.capacity,
    deadlineAt: room.deadlineAt,
    leaderboardRevealed: room.leaderboardRevealed,
    incompleteRecordsCount,
    userJoined: Boolean(userEntry),
    userAttemptId: userEntry?.attemptId || null,
    userSubmissionStatus: userEntry?.submissionStatus || 'not_started',
    userScore: userEntry?.score ?? null,
    userReactionMs: userEntry?.reactionMs ?? null,
    userFinalRank: room.leaderboardRevealed ? (userEntry?.finalRank ?? null) : null,
    userPrizeNano: room.leaderboardRevealed ? (userEntry?.prizeNano ?? 0) : 0,
    userPayoutStatus: userEntry?.payoutStatus || 'none',
    acceptedTermsVersion: userEntry?.acceptedTermsVersion || null,
  };
}

/** Finalize a completed room atomically, rank players, credit prizes, settle referrals */
function finalizeRoomInternal(store: TournamentStore, room: StoredRoom): { ok: boolean; message: string } {
  if (room.status === 'completed' || room.status === 'refunded' || room.status === 'cancelled') {
    return { ok: false, message: 'Room is already finalized.' };
  }
  const submittedCount = room.entries.filter(e => e.submissionStatus === 'submitted' || e.submissionStatus === 'verified').length;
  if (!roomCanFinalize(room.entries.length, submittedCount, room.filledAt)) {
    return { ok: false, message: 'Room must be full and records must be submitted or the record window must end.' };
  }

  const tier = TIERS[room.tierId];
  const validEntries = room.entries.filter(
    (e) => e.submissionStatus === 'submitted' || e.submissionStatus === 'verified'
  );

  // Sort strictly by Highest Score -> Fastest Average Reaction Time -> Earliest Valid Submission
  validEntries.sort((a, b) => {
    const scoreDiff = (b.score ?? 0) - (a.score ?? 0);
    if (scoreDiff !== 0) return scoreDiff;
    const rtDiff = (a.reactionMs ?? 999999) - (b.reactionMs ?? 999999);
    if (rtDiff !== 0) return rtDiff;
    return String(a.submittedAt || '').localeCompare(String(b.submittedAt || ''));
  });

  validEntries.forEach((entry, idx) => {
    const rank = idx + 1;
    const prizeNano = getPrizeForRank(room.tierId, rank);
    entry.submissionStatus = 'verified';
    entry.finalRank = rank;
    entry.prizeNano = prizeNano;

    if (prizeNano > 0) {
      const user = getOrCreateUser(store, entry.playerAddress);
      user.balanceNano += prizeNano;
      entry.payoutStatus = 'credited';
      addLedger(
        store,
        entry.playerAddress,
        'prize',
        prizeNano,
        'completed',
        room.roomCode,
        `Prize #${rank} · ${room.title}`
      );
    } else {
      entry.payoutStatus = 'none';
    }
  });

  // Settle referral rewards tied to this room (strictly from the 50% post-prize remainder!)
  let settledRefTotal = 0;
  for (const refRec of store.referralRewards) {
    if (refRec.roomCode === room.roomCode && refRec.status === 'pending_finalization') {
      refRec.status = 'settled';
      const referrer = getOrCreateUser(store, refRec.referrerAddress);
      referrer.pendingReferralNano = Math.max(0, referrer.pendingReferralNano - refRec.rewardNano);
      referrer.settledReferralNano += refRec.rewardNano;
      referrer.balanceNano += refRec.rewardNano;
      settledRefTotal += refRec.rewardNano;
      addLedger(
        store,
        refRec.referrerAddress,
        'referral',
        refRec.rewardNano,
        'completed',
        room.roomCode,
        `Referral Reward · ${room.roomCode}`
      );
    }
  }

  // Only add platform revenue once all obligations are accounted for
  const totalCollected = room.entries.length * tier.entryFeeNano;
  const totalPrizesPaid = validEntries.reduce((s, e) => s + e.prizeNano, 0);
  const netRemainder = Math.max(0, totalCollected - totalPrizesPaid - settledRefTotal);
  store.platformReserveNano += netRemainder;

  room.status = 'completed';
  room.leaderboardRevealed = true;
  room.finalizedAt = new Date().toISOString();
  persistStore();

  return {
    ok: true,
    message: `Room ${room.roomCode} finalized. Prizes paid: ${(totalPrizesPaid / NANO_MULTIPLIER).toFixed(2)} Gram.`,
  };
}

/** Cancel and refund 100% of entry fees to internal balance */
function refundRoomInternal(store: TournamentStore, room: StoredRoom): { ok: boolean; message: string } {
  if (room.status === 'completed' || room.status === 'refunded') {
    return { ok: false, message: 'Room cannot be refunded in its current status.' };
  }

  const tier = TIERS[room.tierId];
  let refundedCount = 0;

  for (const entry of room.entries) {
    if (entry.payoutStatus === 'refunded') continue;
    const user = getOrCreateUser(store, entry.playerAddress);
    user.balanceNano += tier.entryFeeNano;
    entry.payoutStatus = 'refunded';
    refundedCount++;
    addLedger(
      store,
      entry.playerAddress,
      'refund',
      tier.entryFeeNano,
      'refunded',
      room.roomCode,
      `100% Refund · ${room.title}`
    );
  }

  // Void any pending referral rewards from this refunded room
  for (const refRec of store.referralRewards) {
    if (refRec.roomCode === room.roomCode && refRec.status === 'pending_finalization') {
      refRec.status = 'voided';
      const referrer = getOrCreateUser(store, refRec.referrerAddress);
      referrer.pendingReferralNano = Math.max(0, referrer.pendingReferralNano - refRec.rewardNano);
      referrer.eligibleEntries = Math.max(0, referrer.eligibleEntries - 1);
    }
  }

  room.status = 'refunded';
  room.leaderboardRevealed = false;
  room.finalizedAt = new Date().toISOString();
  persistStore();

  return {
    ok: true,
    message: `Room ${room.roomCode} cancelled & refunded 100% (${refundedCount} players).`,
  };
}

/** Sweep expired unfilled rooms after 40-day deadline */
export function sweepExpiredRooms() {
  const store = loadStore();
  const nowMs = Date.now();
  let changed = 0;
  for (const room of store.rooms) {
    if (room.status === 'active' && roomCanFinalize(
      room.entries.length,
      room.entries.filter((e) => e.submissionStatus === 'submitted' || e.submissionStatus === 'verified').length,
      room.filledAt
    )) {
      finalizeRoomInternal(store, room);
      continue;
    }
    if (
      (room.status === 'active' || room.status === 'pending') &&
      room.entries.length < room.capacity &&
      new Date(room.deadlineAt).getTime() <= nowMs
    ) {
      refundRoomInternal(store, room);
      changed++;
    }
  }
  if (changed > 0) {
    console.log(`[TournamentEngine] Auto-refunded ${changed} expired unfilled room(s).`);
  }
}

/** Admin session guard */
function requireAdminAuth(req: Request, res: Response, next: NextFunction) {
  const auth = req.headers.authorization || '';
  if (!auth.startsWith('Bearer ')) {
    return res.status(401).json({ ok: false, error: 'Admin sign-in required.' });
  }
  const token = auth.slice(7).trim();
  const session = adminSessions.get(token);
  if (!session || session.expiresAt < Date.now()) {
    adminSessions.delete(token);
    return res.status(401).json({ ok: false, error: 'Admin session expired. Please sign in again.' });
  }
  next();
}

export interface TournamentEngineDeps {
  getTreasuryAddress?: () => string;
  getToncenterApiKey?: (retryIndex?: number) => string;
}

export function registerChristmasRoutes(app: Express, deps: TournamentEngineDeps = {}) {
  const resolveTreasuryAddress = () =>
    (deps.getTreasuryAddress?.() || process.env.VITE_TREASURY_ADDRESS || process.env.TREASURY_ADDRESS || '').trim();
  const resolveToncenterKey = (retryIndex = 0) =>
    (deps.getToncenterApiKey?.(retryIndex) || process.env.VITE_TONCENTER_API_KEY || process.env.TONCENTER_API_KEY || '').trim();

  // Periodic 40-day expiration sweep (every 10 minutes)
  sweepExpiredRooms();
  setInterval(sweepExpiredRooms, 10 * 60 * 1000);

  // ==================== PUBLIC / PLAYER ROUTES ====================

  app.get('/api/christmas/config', (_req, res) => {
    const treasuryAddress = resolveTreasuryAddress();
    res.json({
      ok: true,
      treasuryAddress,
      emergencyPaused: isEmergencyPaused(),
      policy: {
        capacity: ROOM_CAPACITY,
        launchWindowDays: LAUNCH_WINDOW_DAYS,
        termsVersion: TERMS_VERSION,
      },
    });
  });

  app.get('/api/christmas/tournaments', (req, res) => {
    const store = loadStore();
    const address = typeof req.query.address === 'string' ? req.query.address.trim() : undefined;
    res.json({
      ok: true,
      emergencyPaused: isEmergencyPaused(),
      policy: {
        capacity: ROOM_CAPACITY,
        launchWindowDays: LAUNCH_WINDOW_DAYS,
        termsVersion: TERMS_VERSION,
      },
      rooms: store.rooms.map((r) => serializeRoomForClient(r, address)),
    });
  });

  app.get('/api/christmas/tournaments/:id/leaderboard', (req, res) => {
    const store = loadStore();
    const room = store.rooms.find((r) => r.id === req.params.id);
    if (!room) {
      return res.status(404).json({ ok: false, error: 'Tournament room not found.' });
    }
    const address = typeof req.query.address === 'string' ? req.query.address.trim() : undefined;
    const summary = serializeRoomForClient(room, address);

    // STRICT SERVER-SIDE HIDING: Never send competitor scores before room completion
    if (!room.leaderboardRevealed || room.status !== 'completed') {
      const ownEntry = address
        ? room.entries.find((e) => e.playerAddress === address)
        : undefined;
      return res.json({
        ok: true,
        revealed: false,
        room: summary,
        ownRecord: ownEntry
          ? {
              score: ownEntry.score,
              reactionMs: ownEntry.reactionMs,
              submissionStatus: ownEntry.submissionStatus,
              attemptId: ownEntry.attemptId,
            }
          : null,
        hiddenCount: Math.max(0, room.entries.length - (ownEntry ? 1 : 0)),
        rankings: [],
      });
    }

    const sorted = [...room.entries]
      .filter((e) => e.finalRank !== null)
      .sort((a, b) => (a.finalRank || 999) - (b.finalRank || 999))
      .map((e) => ({
        rank: e.finalRank,
        playerLabel:
          address && e.playerAddress === address
            ? 'You'
            : `${e.playerAddress.slice(0, 4)}…${e.playerAddress.slice(-4)}`,
        isCurrentUser: Boolean(address && e.playerAddress === address),
        score: e.score ?? 0,
        reactionMs: e.reactionMs ?? 0,
        prizeNano: e.prizeNano,
        payoutStatus: e.payoutStatus,
      }));

    res.json({
      ok: true,
      revealed: true,
      room: summary,
      rankings: sorted,
    });
  });

  app.get('/api/christmas/wallet', (req, res) => {
    const address = typeof req.query.address === 'string' ? req.query.address.trim() : '';
    if (!isValidTonAddressFormat(address)) {
      return res.status(400).json({ ok: false, error: 'Valid wallet address is required.' });
    }
    const store = loadStore();
    const user = getOrCreateUser(store, address);
    persistStore();
    const transactions = store.ledger.filter((t) => t.userAddress === address).slice(0, 50);
    const referralActivity = store.referralRewards
      .filter((r) => r.referrerAddress === address)
      .slice(0, 40)
      .map((r) => ({
        id: r.id,
        inviteeLabel: `${r.inviteeAddress.slice(0, 4)}…${r.inviteeAddress.slice(-4)}`,
        roomCode: r.roomCode,
        tierId: r.tierId,
        rewardNano: r.rewardNano,
        status: r.status,
        createdAt: r.createdAt,
      }));

    res.json({
      ok: true,
      wallet: {
        address: user.address,
        balanceNano: user.balanceNano,
        referralRole: user.referralRole,
        referralCode: user.referralCode,
        totalInvited: user.totalInvited,
        eligibleEntries: user.eligibleEntries,
        pendingReferralNano: user.pendingReferralNano,
        settledReferralNano: user.settledReferralNano,
      },
      transactions,
      referralActivity,
      emergencyPaused: isEmergencyPaused(),
    });
  });

  app.post('/api/christmas/referral/code', (req, res) => {
    const address = String(req.body?.address || '').trim();
    const rawCode = String(req.body?.code || '').trim().toUpperCase();
    if (!isValidTonAddressFormat(address)) {
      return res.status(400).json({ ok: false, error: 'Valid wallet address required.' });
    }
    const cleaned = rawCode.replace(/[^A-Z0-9_-]/g, '').slice(0, 16);
    if (cleaned.length < 4) {
      return res.status(400).json({ ok: false, error: 'Code must be 4–16 letters or numbers.' });
    }
    const store = loadStore();
    const conflict = Object.values(store.users).find(
      (u) => u.referralCode === cleaned && u.address !== address
    );
    if (conflict) {
      return res.status(409).json({ ok: false, error: 'That referral code is already taken.' });
    }
    const user = getOrCreateUser(store, address);
    user.referralCode = cleaned;
    persistStore();
    res.json({ ok: true, referralCode: cleaned });
  });

  app.post('/api/christmas/tournaments/:id/enter', async (req, res) => {
    if (isEmergencyPaused()) {
      return res.status(503).json({
        ok: false,
        error: 'Tournament entries are temporarily paused by emergency maintenance.',
      });
    }

    const address = String(req.body?.address || '').trim();
    const acceptedTerms = Boolean(req.body?.acceptedTerms);
    const referralCode = String(req.body?.referralCode || '').trim().toUpperCase();

    if (!isValidTonAddressFormat(address)) {
      return res.status(400).json({ ok: false, error: 'Valid wallet address required.' });
    }
    if (!acceptedTerms) {
      return res.status(400).json({ ok: false, error: 'You must accept the tournament rules and 40-day refund policy.' });
    }

    const result = await withLock('arena:entry-allocation', async () => {
      return withLock(`user:${address}`, async () => {
        const store = loadStore();
        let room = store.rooms.find((r) => r.id === req.params.id);
        if (req.params.id === 'next') {
          const tierId = req.body?.tierId as TierId;
          if (tierId !== 'tier_1' && tierId !== 'tier_5') {
            return { status: 400, body: { ok: false, error: 'Invalid tournament tier.' } };
          }
          // One open room per tier. A full room can wait for records while the next opens.
          room = store.rooms
            .filter(r => r.tierId === tierId && r.status === 'active' &&
              r.entries.length < r.capacity && Date.parse(r.deadlineAt) > Date.now())
            .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))[0];
          if (!room) {
            const user = getOrCreateUser(store, address);
            if (user.balanceNano < TIERS[tierId].entryFeeNano) {
              return { status: 400, body: { ok: false, error: 'Insufficient internal balance.' } };
            }
            const suffix = crypto.randomBytes(6).toString('hex').toUpperCase();
            const now = new Date();
            room = {
              id: `room-${suffix}`, roomCode: `DA-${suffix}`, tierId,
              title: `Peekaboo Cup #${suffix}`, status: 'active', capacity: ROOM_CAPACITY,
              deadlineAt: new Date(now.getTime() + LAUNCH_WINDOW_DAYS * 86400000).toISOString(),
              leaderboardRevealed: false, entries: [], createdAt: now.toISOString(), finalizedAt: null
            };
            store.rooms.push(room);
          }
        }
        if (!room) return { status: 404, body: { ok: false, error: 'Tournament room not found.' } };
        if (room.status !== 'active' && room.status !== 'pending') {
          return { status: 400, body: { ok: false, error: 'Room is no longer accepting entries.' } };
        }
        const olderOpenRoom = store.rooms
          .filter(r => r.tierId === room!.tierId && r.status === 'active' &&
            r.entries.length < r.capacity && Date.parse(r.deadlineAt) > Date.now())
          .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))[0];
        if (olderOpenRoom && olderOpenRoom.id !== room.id) {
          return { status: 409, body: { ok: false, error: 'Use the current open room for this tier.' } };
        }
        const existing = room.entries.find((e) => e.playerAddress === address);
        if (existing) {
          return {
            status: 200,
            body: {
              ok: true,
              message: 'Existing official entry found.',
              attemptId: existing.attemptId,
              attemptToken: existing.attemptToken,
              room: serializeRoomForClient(room, address),
            },
          };
        }
        if (room.entries.length >= room.capacity) {
          return { status: 409, body: { ok: false, error: 'Room is full (100/100).' } };
        }

        if (Date.now() >= Date.parse(room.deadlineAt)) {
          return { status: 409, body: { ok: false, error: 'Room entry deadline has passed.' } };
        }
        const tier = TIERS[room.tierId];
        const user = getOrCreateUser(store, address);
        if (user.balanceNano < tier.entryFeeNano) {
          return {
            status: 400,
            body: {
              ok: false,
              error: `Insufficient internal balance. Deposit at least ${(tier.entryFeeNano / NANO_MULTIPLIER).toFixed(2)} Gram.`,
            },
          };
        }

        // Atomic integer debit
        user.balanceNano -= tier.entryFeeNano;

        const attemptId = `ATT-${room.roomCode.slice(-3)}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
        const attemptToken = signAttemptToken(room.id, attemptId, address);

        // Anti self-referral + single reward tracking
        let matchedReferrer: UserAccount | null = null;
        if (!user.referredByCode && referralCode && referralCode !== user.referralCode) {
          const owner = Object.values(store.users).find(
            (u) => u.referralCode === referralCode && u.address !== address
          );
          if (owner) {
            user.referredByCode = owner.referralCode;
            owner.totalInvited += 1;
          }
        }
        if (user.referredByCode) {
          matchedReferrer = Object.values(store.users).find(
            (u) => u.referralCode === user.referredByCode && u.address !== address
          ) || null;
        }

        const entry: StoredEntry = {
          playerAddress: address,
          attemptId,
          attemptToken,
          submissionStatus: 'not_started',
          score: null,
          reactionMs: null,
          roundsCleared: 0,
          acceptedTermsVersion: TERMS_VERSION,
          referrerCode: matchedReferrer?.referralCode || null,
          enteredAt: new Date().toISOString(),
          submittedAt: null,
          finalRank: null,
          prizeNano: 0,
          payoutStatus: 'none',
        };

        room.entries.push(entry);
        if (room.entries.length === room.capacity) room.filledAt = new Date().toISOString();
        room.status = 'active';

        addLedger(
          store,
          address,
          'entry',
          -tier.entryFeeNano,
          'completed',
          room.roomCode,
          `Entry · ${room.title}`
        );

        if (matchedReferrer) {
          matchedReferrer.eligibleEntries += 1;
          matchedReferrer.pendingReferralNano += tier.referralRewardPerEntryNano;
          store.referralRewards.unshift({
            id: `ref_${crypto.randomBytes(5).toString('hex')}`,
            referrerAddress: matchedReferrer.address,
            inviteeAddress: address,
            roomCode: room.roomCode,
            tierId: room.tierId,
            rewardNano: tier.referralRewardPerEntryNano,
            status: 'pending_finalization',
            createdAt: new Date().toISOString(),
          });
        }

        persistStore();

        return {
          status: 200,
          body: {
            ok: true,
            message: 'Entry confirmed! One official PEEKABOO attempt issued.',
            attemptId,
            attemptToken,
            room: serializeRoomForClient(room, address),
            balanceNano: user.balanceNano,
          },
        };
      });
    });

    return res.status(result.status).json(result.body);
  });

  app.post('/api/christmas/tournaments/:id/submit', async (req, res) => {
    const address = String(req.body?.address || '').trim();
    const attemptId = String(req.body?.attemptId || '').trim();
    const attemptToken = String(req.body?.attemptToken || '').trim();
    const score = Number(req.body?.score);
    const reactionMs = Number(req.body?.reactionMs);
    const roundsCleared = Number(req.body?.roundsCleared || 0);

    if (!isValidTonAddressFormat(address) || !attemptId) {
      return res.status(400).json({ ok: false, error: 'Missing required submission fields.' });
    }
    if (!Number.isFinite(score) || score < 0 || score > 500 || !Number.isInteger(score)) {
      return res.status(400).json({ ok: false, error: 'Score failed plausibility validation.' });
    }
    if (!Number.isFinite(reactionMs) || reactionMs < 100 || reactionMs > 60_000) {
      return res.status(400).json({ ok: false, error: 'Reaction time failed plausibility validation.' });
    }

    const expectedToken = signAttemptToken(req.params.id, attemptId, address);
    const result = await withLock(`room:${req.params.id}`, async () => {
      const store = loadStore();
      const room = store.rooms.find((r) => r.id === req.params.id);
      if (!room) return { status: 404, body: { ok: false, error: 'Room not found.' } };

      if (room.status !== 'active' || (room.filledAt && Date.now() >= Date.parse(room.filledAt) + RECORD_WINDOW_MS)) {
        return { status: 409, body: { ok: false, error: 'Room record window has closed.' } };
      }
      const entry = room.entries.find(
        (e) => e.playerAddress === address && e.attemptId === attemptId
      );
      if (!entry) {
        return { status: 404, body: { ok: false, error: 'Official attempt not found.' } };
      }
      if (!attemptToken || (attemptToken !== expectedToken && attemptToken !== entry.attemptToken)) {
        return { status: 403, body: { ok: false, error: 'Invalid attempt signature.' } };
      }
      if (entry.submissionStatus === 'submitted' || entry.submissionStatus === 'verified') {
        return { status: 409, body: { ok: false, error: 'Official attempt was already submitted.' } };
      }

      entry.score = Math.round(score);
      entry.reactionMs = Math.round(reactionMs);
      entry.roundsCleared = Math.max(0, Math.round(roundsCleared));
      entry.submissionStatus = 'submitted';
      entry.submittedAt = new Date().toISOString();

      // Auto-finalize ONLY when all 100 seats are filled and all valid records submitted
      const allSubmitted = roomCanFinalize(
        room.entries.length,
        room.entries.filter((e) => e.submissionStatus === 'submitted' || e.submissionStatus === 'verified').length,
        room.filledAt
      );
      if (allSubmitted) {
        finalizeRoomInternal(store, room);
      } else {
        persistStore();
      }

      return {
        status: 200,
        body: {
          ok: true,
          message: allSubmitted
            ? 'All 100 records verified! Room finalized and prizes distributed.'
            : 'Official score recorded. Other players remain hidden until room completion.',
          room: serializeRoomForClient(room, address),
        },
      };
    });

    return res.status(result.status).json(result.body);
  });

  app.post('/api/christmas/wallet/withdraw', async (req, res) => {
    if (isEmergencyPaused()) {
      return res.status(503).json({
        ok: false,
        error: 'Withdrawals are temporarily paused by emergency maintenance.',
      });
    }

    const address = String(req.body?.address || '').trim();
    const amountNano = Number(req.body?.amountNano);

    if (!isValidTonAddressFormat(address)) {
      return res.status(400).json({ ok: false, error: 'Valid wallet address required.' });
    }
    const quote = withdrawalQuote(amountNano);
    if (!quote) {
      return res.status(400).json({ ok: false, error: 'Withdrawal must exceed the 0.10 Gram fee.' });
    }

    const result = await withLock(`user:${address}`, async () => {
      const store = loadStore();
      const user = getOrCreateUser(store, address);
      if (user.balanceNano < amountNano) {
        return { status: 400, body: { ok: false, error: 'Insufficient balance.' } };
      }

      user.balanceNano -= amountNano;
      const wdId = `wd_${crypto.randomBytes(5).toString('hex')}`;
      const nowIso = new Date().toISOString();
      const wdItem: WithdrawalItem = {
        id: wdId,
        userAddress: address,
        amountNano,
        feeNano: quote.feeNano,
        netNano: quote.netNano,
        status: 'pending',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      store.withdrawals.unshift(wdItem);

      addLedger(
        store,
        address,
        'withdraw',
        -amountNano,
        'pending',
        wdId,
        'Withdrawal Request'
      );
      persistStore();

      // Attempt automatic payout only if hot wallet is configured & enabled & within limit
      const hwStatus = await getHotWalletStatus();
      const amountTon = quote.netNano / NANO_MULTIPLIER;
      if (
        hwStatus.isConfigured &&
        hwStatus.autoEnabled &&
        !hwStatus.emergencyPaused &&
        amountTon <= hwStatus.maxAutoLimit
      ) {
        try {
          wdItem.status = 'processing';
          persistStore();
          await executeHotWalletTransfer(address, amountTon, `DreamArena ${wdId}`);
          wdItem.status = 'paid';
          wdItem.updatedAt = new Date().toISOString();
          const led = store.ledger.find((l) => l.reference === wdId && l.kind === 'withdraw');
          if (led) led.status = 'completed';
          persistStore();
          return {
            status: 200,
            body: {
              ok: true,
              autoPaid: true,
              feeNano: quote.feeNano,
              netNano: quote.netNano,
              message: `Instant payout of ${amountTon.toFixed(2)} Gram sent!`,
              balanceNano: user.balanceNano,
            },
          };
        } catch (err: any) {
          wdItem.status = 'processing';
          wdItem.txNote = err?.message || 'Auto-payout deferred to manual review';
          wdItem.updatedAt = new Date().toISOString();
          persistStore();
        }
      }

      return {
        status: 200,
        body: {
          ok: true,
          autoPaid: false,
          feeNano: quote.feeNano,
          netNano: quote.netNano,
          message: 'Withdrawal queued securely for admin payout.',
          balanceNano: user.balanceNano,
        },
      };
    });

    return res.status(result.status).json(result.body);
  });

  // ==================== ADMIN AUTH (FIRST-RUN SCRYPT CLAIM + ENV OVERRIDE) ====================

  app.get('/api/christmas/admin/auth-status', (_req, res) => {
    const store = loadStore();
    const envPass = process.env.ADMIN_PASSCODE || '';
    res.json({
      ok: true,
      hasEnvPasscode: Boolean(envPass.trim()),
      isClaimed: Boolean(store.adminPasswordHash && store.adminPasswordSalt),
      requiresSetup: !envPass.trim() && !store.adminPasswordHash,
    });
  });

  app.post('/api/christmas/admin/setup-or-login', (req, res) => {
    const passcode = String(req.body?.passcode || '');
    if (passcode.length < 6) {
      return res.status(400).json({ ok: false, error: 'Passcode must be at least 6 characters.' });
    }

    const store = loadStore();
    const envPass = (process.env.ADMIN_PASSCODE || '').trim();

    if (envPass) {
      // Env passcode always takes precedence over any claimed fallback
      const a = Buffer.from(passcode);
      const b = Buffer.from(envPass);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        return res.status(403).json({ ok: false, error: 'Invalid admin passcode.' });
      }
    } else if (!store.adminPasswordHash || !store.adminPasswordSalt) {
      // One-time first-run claim flow
      const { salt, hash } = hashPassword(passcode);
      store.adminPasswordSalt = salt;
      store.adminPasswordHash = hash;
      persistStore();
    } else {
      const ok = verifyPassword(passcode, store.adminPasswordSalt, store.adminPasswordHash);
      if (!ok) {
        return res.status(403).json({ ok: false, error: 'Invalid admin passcode.' });
      }
    }

    const token = crypto.randomBytes(32).toString('hex');
    const now = Date.now();
    adminSessions.set(token, { createdAt: now, expiresAt: now + ADMIN_SESSION_TTL_MS });

    res.json({
      ok: true,
      token,
      expiresAt: now + ADMIN_SESSION_TTL_MS,
    });
  });

  // ==================== PROTECTED ADMIN ROUTES ====================

  app.get('/api/christmas/admin/overview', requireAdminAuth, async (_req, res) => {
    const store = loadStore();
    const hwStatus = await getHotWalletStatus();

    const totalUserBalancesNano = Object.values(store.users).reduce((s, u) => s + u.balanceNano, 0);
    const lockedRoomFundsNano = store.rooms
      .filter((r) => r.status === 'active' || r.status === 'pending')
      .reduce((s, r) => s + r.entries.length * TIERS[r.tierId].entryFeeNano, 0);
    const pendingWithdrawalsNano = store.withdrawals
      .filter((w) => w.status === 'pending' || w.status === 'processing')
      .reduce((s, w) => s + w.amountNano, 0);

    res.json({
      ok: true,
      emergencyPaused: isEmergencyPaused(),
      hotWallet: hwStatus,
      financials: {
        totalUserBalancesNano,
        lockedRoomFundsNano,
        pendingWithdrawalsNano,
        platformReserveNano: store.platformReserveNano,
        totalObligationsNano: totalUserBalancesNano + lockedRoomFundsNano + pendingWithdrawalsNano,
      },
      rooms: store.rooms.map((r) => serializeRoomForClient(r)),
      withdrawals: store.withdrawals.slice(0, 50),
      users: Object.values(store.users)
        .slice(0, 50)
        .map((u) => ({
          address: u.address,
          balanceNano: u.balanceNano,
          referralRole: u.referralRole,
          referralCode: u.referralCode,
          eligibleEntries: u.eligibleEntries,
          settledReferralNano: u.settledReferralNano,
        })),
    });
  });

  app.post('/api/christmas/admin/kill-switch', requireAdminAuth, (req, res) => {
    const paused = Boolean(req.body?.paused);
    setEmergencyPaused(paused);
    res.json({
      ok: true,
      emergencyPaused: paused,
      message: paused
        ? 'Emergency stop activated: entries & automatic payouts are frozen.'
        : 'System resumed: entries & payouts are enabled.',
    });
  });

  app.post('/api/christmas/admin/hot-wallet/config', requireAdminAuth, async (req, res) => {
    const { maxAutoLimit, autoEnabled, mnemonic, walletVersion, apiKey } = req.body || {};
    const parsedLimit = maxAutoLimit !== undefined ? parseFloat(String(maxAutoLimit)) : undefined;
    updateHotWalletRuntimeConfig(
      parsedLimit !== undefined && !isNaN(parsedLimit) ? parsedLimit : undefined,
      typeof autoEnabled === 'boolean' ? autoEnabled : undefined,
      typeof mnemonic === 'string' && mnemonic.trim() ? mnemonic.trim() : undefined,
      walletVersion === 'v4' || walletVersion === 'w5' ? walletVersion : undefined,
      typeof apiKey === 'string' && apiKey.trim() ? apiKey.trim() : undefined
    );
    const hwStatus = await getHotWalletStatus();
    res.json({ ok: true, hotWallet: hwStatus, message: 'Hot wallet settings updated (secrets kept in RAM only).' });
  });

  app.post('/api/christmas/admin/room/create', requireAdminAuth, (req, res) => {
    const tierId: TierId = req.body?.tierId === 'tier_5' ? 'tier_5' : 'tier_1';
    const customTitle = String(req.body?.title || '').trim();
    const store = loadStore();
    const existing = store.rooms.find(r => r.tierId === tierId && r.status === 'active' &&
      r.entries.length < r.capacity && Date.parse(r.deadlineAt) > Date.now());
    if (existing) return res.json({ ok: true, room: serializeRoomForClient(existing), reused: true });
    const seq = store.rooms.filter((r) => r.tierId === tierId).length + 101;
    const prefix = tierId === 'tier_5' ? '5G' : '1G';
    const roomCode = `XMAS-${prefix}-${seq}`;
    const room: StoredRoom = {
      id: `xmas-${prefix.toLowerCase()}-${seq}-${crypto.randomBytes(2).toString('hex')}`,
      roomCode,
      tierId,
      title: customTitle || `${tierId === 'tier_5' ? 'Aurora Crown' : 'Snowflake Cup'} #${seq}`,
      status: 'active',
      capacity: ROOM_CAPACITY,
      deadlineAt: new Date(Date.now() + LAUNCH_WINDOW_DAYS * 24 * 60 * 60 * 1000).toISOString(),
      leaderboardRevealed: false,
      entries: [],
      createdAt: new Date().toISOString(),
      finalizedAt: null,
    };
    store.rooms.unshift(room);
    persistStore();
    res.json({ ok: true, room: serializeRoomForClient(room) });
  });

  app.post('/api/christmas/admin/room/finalize', requireAdminAuth, async (req, res) => {
    const roomId = String(req.body?.roomId || '');
    const out = await withLock(`room:${roomId}`, () => {
      const store = loadStore();
      const room = store.rooms.find((r) => r.id === roomId);
      if (!room) return { ok: false, message: 'Room not found.' };
      return finalizeRoomInternal(store, room);
    });
    res.status(out.ok ? 200 : 400).json(out);
  });

  app.post('/api/christmas/admin/room/refund', requireAdminAuth, async (req, res) => {
    const roomId = String(req.body?.roomId || '');
    const out = await withLock(`room:${roomId}`, () => {
      const store = loadStore();
      const room = store.rooms.find((r) => r.id === roomId);
      if (!room) return { ok: false, message: 'Room not found.' };
      return refundRoomInternal(store, room);
    });
    res.status(out.ok ? 200 : 400).json(out);
  });

  app.post('/api/christmas/admin/withdrawal/action', requireAdminAuth, async (req, res) => {
    const withdrawalId = String(req.body?.withdrawalId || '');
    const action = req.body?.action as 'approve' | 'reject';
    const store = loadStore();
    const item = store.withdrawals.find((w) => w.id === withdrawalId);
    if (!item) return res.status(404).json({ ok: false, error: 'Withdrawal not found.' });
    if (item.status !== 'pending') {
      return res.status(400).json({ ok: false, error: 'Withdrawal already processed.' });
    }

    if (action === 'reject') {
      item.status = 'rejected';
      item.updatedAt = new Date().toISOString();
      const user = getOrCreateUser(store, item.userAddress);
      user.balanceNano += item.amountNano;
      const led = store.ledger.find((l) => l.reference === withdrawalId && l.kind === 'withdraw');
      if (led) led.status = 'rejected';
      addLedger(store, item.userAddress, 'refund', item.amountNano, 'refunded', withdrawalId, 'Rejected Withdrawal Refund');
      persistStore();
      return res.json({ ok: true, message: 'Withdrawal rejected and refunded to user balance.' });
    }

    if (action === 'approve') {
      const amountTon = (item.netNano ?? item.amountNano) / NANO_MULTIPLIER;
      item.status = 'processing';
      item.updatedAt = new Date().toISOString();
      persistStore();
      try {
        await executeHotWalletTransfer(item.userAddress, amountTon, `DreamArena ${item.id}`);
        item.status = 'paid';
        item.updatedAt = new Date().toISOString();
        const led = store.ledger.find((l) => l.reference === withdrawalId && l.kind === 'withdraw');
        if (led) led.status = 'completed';
        persistStore();
        return res.json({ ok: true, message: `Paid ${amountTon.toFixed(2)} Gram on-chain!` });
      } catch (err: any) {
        item.txNote = 'Transfer outcome requires on-chain reconciliation before retry.';
        persistStore();
        return res.status(502).json({ ok: false, error: item.txNote });
      }
    }

    return res.status(400).json({ ok: false, error: 'Invalid action.' });
  });

  app.post('/api/christmas/admin/referral/role', requireAdminAuth, (req, res) => {
    const address = String(req.body?.address || '').trim();
    const role: ReferralRole = req.body?.role === 'partner' ? 'partner' : 'standard';
    if (!isValidTonAddressFormat(address)) {
      return res.status(400).json({ ok: false, error: 'Valid address required.' });
    }
    const store = loadStore();
    const user = getOrCreateUser(store, address);
    user.referralRole = role;
    persistStore();
    res.json({ ok: true, address, referralRole: role });
  });

  // Helper endpoint to sync verified real on-chain deposit into Christmas Arena balance
  app.post('/api/christmas/wallet/credit-verified-deposit', async (req, res) => {
    const address = String(req.body?.address || '').trim();
    const amountNano = Number(req.body?.amountNano);
    const txReference = String(req.body?.txReference || '').trim();

    if (!isValidTonAddressFormat(address) || !txReference) {
      return res.status(400).json({ ok: false, error: 'Missing required deposit reference.' });
    }
    if (!Number.isSafeInteger(amountNano) || amountNano <= 0) {
      return res.status(400).json({ ok: false, error: 'Invalid deposit amount.' });
    }

    // Only allow crediting if verified server-side via TonCenter RPC
    const treasuryAddr = resolveTreasuryAddress();
    if (!treasuryAddr) {
      return res.status(503).json({ ok: false, error: 'Treasury address not configured.' });
    }

    try {
      const isTestnet = process.env.TON_NETWORK === 'testnet';
      const tcBase = isTestnet
        ? 'https://testnet.toncenter.com/api/v2/getTransactions'
        : 'https://toncenter.com/api/v2/getTransactions';
      const json: any = await toncenterRead(
        `${tcBase}?address=${encodeURIComponent(treasuryAddr)}&limit=50`
      );
      if (!json?.ok || !Array.isArray(json.result)) {
        return res.status(502).json({ ok: false, error: 'Failed to reach TON RPC for verification.' });
      }

      const canonicalAddress = Address.parse(address).toRawString();
      const expectedComment = `DEP:${canonicalAddress}`;
      const expectedStr = String(amountNano);
      const match = json.result.find((tx: any) => {
        const inMsg = tx.in_msg;
        if (!inMsg || !inMsg.source || !tx.transaction_id?.hash) return false;
        try {
          if (Address.parse(inMsg.source).toRawString() !== canonicalAddress) return false;
        } catch { return false; }
        let comment = inMsg.message || '';
        try {
          if (comment && /^[A-Za-z0-9+/]*={0,2}$/.test(comment)) {
            const bin = Buffer.from(comment, 'base64').toString('binary');
            if (bin.startsWith('\x00\x00\x00\x00')) comment = bin.substring(4);
          }
        } catch {}
        return String(inMsg.value || '0') === expectedStr && comment === expectedComment;
      });

      if (!match) {
        return res.status(404).json({ ok: false, error: 'Matching confirmed on-chain deposit not found yet.' });
      }

      const txHash = match.transaction_id.hash as string;
      const creditResult = await withLock(`user:${address}`, () => {
        const store = loadStore();
        if (store.processedDepositRefs.includes(txHash)) {
          return { duplicate: true, balanceNano: getOrCreateUser(store, address).balanceNano };
        }
        store.processedDepositRefs.push(txHash);
        const user = getOrCreateUser(store, address);
        user.balanceNano += amountNano;
        addLedger(store, address, 'deposit', amountNano, 'completed', txHash.slice(0, 14), 'On-Chain TON Deposit');
        persistStore();
        return { duplicate: false, balanceNano: user.balanceNano };
      });

      if (creditResult.duplicate) {
        return res.status(409).json({ ok: false, error: 'Deposit transaction was already credited.' });
      }

      return res.json({
        ok: true,
        message: `Deposit confirmed on-chain! +${(amountNano / NANO_MULTIPLIER).toFixed(2)} Gram`,
        balanceNano: creditResult.balanceNano,
      });
    } catch (e: any) {
      return res.status(500).json({ ok: false, error: e?.message || 'Verification error.' });
    }
  });
}
