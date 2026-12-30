import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  TOURNAMENT_TIERS,
  INITIAL_EXPIRY_MS,
  MAX_TOTAL_EXPIRY_MS,
  resolveTier,
  findEligibleOpenRoom,
  canPlayerReenterTier,
  evaluateRoomExpiry,
  buildCompletionSettlementPlan,
  buildRefundPlan,
  projectLeaderboard,
  rankParticipants,
  maskWalletTag,
  centsToGramString,
  createRoomTermsSnapshot,
  type TournamentRoom,
  type TournamentTierId,
  type TournamentTierConfig,
  type TournamentPrizeSlot,
} from '../src/lib/tournamentEngine.js';
import {
  startOrRestartOfficialSession,
  processCupBooAnswer,
  processCupBooDisconnect,
  sanitizeSessionForClient,
  type CupBooSession,
} from './cupBooSession.js';
import {
  getTournamentTierIconFile,
  isValidChristmasIcon,
  pickDeterministicChristmasIcon,
  pickRandomChristmasIcon,
} from '../src/lib/christmasIcons.js';

const STATE_FILE = path.join(process.env.DREAMARENA_STATE_DIR || process.cwd(), 'tournament_state.json');

export interface LedgerEntry {
  id: number;
  idempotencyKey: string;
  userAddress: string;
  type:
    | 'deposit'
    | 'tournament_entry'
    | 'tournament_prize'
    | 'tournament_referral_reward'
    | 'tournament_refund'
    | 'withdrawal'
    | 'withdrawal_fee'
    | 'platform_fee';
  amountCents: number; // positive = credit, negative = debit
  referenceId: string | null;
  status: 'pending' | 'completed' | 'reversed';
  note: string;
  createdAt: number;
}

export interface PartnerRecord {
  address: string;
  tier: 'golden';
  status: 'active' | 'suspended' | 'revoked';
  partnerCode: string;
  approvedAt: number;
}

interface PersistedState {
  nextRoomNumber: number;
  nextLedgerId: number;
  rooms: TournamentRoom[];
  ledger: LedgerEntry[];
  balancesCents: Record<string, number>;
  referrers: Record<string, string>; // userAddress -> referrerAddress
  partners: Record<string, PartnerRecord>;
  processedIdempotencyKeys: string[];
  tierSettings: Record<TournamentTierId, TournamentTierConfig>;
  cupBooSessions: Record<string, CupBooSession>;
}

const TIER_ORDER: readonly TournamentTierId[] = ['tier_1_20', 'tier_6_00', 'tier_12_00'];

function buildDefaultTierSettings(): Record<TournamentTierId, TournamentTierConfig> {
  return {
    tier_1_20: {
      ...TOURNAMENT_TIERS.tier_1_20,
      prizeByRankCents: [...TOURNAMENT_TIERS.tier_1_20.prizeByRankCents],
      prizeSlots: TOURNAMENT_TIERS.tier_1_20.prizeSlots.map((s) => ({ ...s })),
    },
    tier_6_00: {
      ...TOURNAMENT_TIERS.tier_6_00,
      prizeByRankCents: [...TOURNAMENT_TIERS.tier_6_00.prizeByRankCents],
      prizeSlots: TOURNAMENT_TIERS.tier_6_00.prizeSlots.map((s) => ({ ...s })),
    },
    tier_12_00: {
      ...TOURNAMENT_TIERS.tier_12_00,
      prizeByRankCents: [...TOURNAMENT_TIERS.tier_12_00.prizeByRankCents],
      prizeSlots: TOURNAMENT_TIERS.tier_12_00.prizeSlots.map((s) => ({ ...s })),
    },
  };
}

function mergeLoadedTierSettings(raw: any): Record<TournamentTierId, TournamentTierConfig> {
  const defaults = buildDefaultTierSettings();
  if (!raw || typeof raw !== 'object') return defaults;

  for (const tierId of TIER_ORDER) {
    const incoming = raw[tierId];
    if (!incoming || typeof incoming !== 'object') continue;
    const base = defaults[tierId];
    const prizeByRank =
      Array.isArray(incoming.prizeByRankCents) && incoming.prizeByRankCents.length === 10
        ? incoming.prizeByRankCents.map((n: any) => Math.max(0, Math.round(Number(n) || 0)))
        : base.prizeByRankCents;
    const prizeSlots =
      Array.isArray(incoming.prizeSlots) && incoming.prizeSlots.length > 0
        ? incoming.prizeSlots.map((s: any) => ({
            rankStart: Number(s.rankStart) || 1,
            rankEnd: Number(s.rankEnd) || 1,
            label: typeof s.label === 'string' ? s.label : 'Prize',
            amountCents: Math.max(0, Math.round(Number(s.amountCents) || 0)),
          }))
        : base.prizeSlots;

    defaults[tierId] = {
      ...base,
      title: typeof incoming.title === 'string' && incoming.title.trim() ? incoming.title.trim() : base.title,
      shortLabel:
        typeof incoming.shortLabel === 'string' && incoming.shortLabel.trim()
          ? incoming.shortLabel.trim()
          : base.shortLabel,
      description:
        typeof incoming.description === 'string' && incoming.description.trim()
          ? incoming.description.trim()
          : base.description,
      entryCents:
        typeof incoming.entryCents === 'number' && incoming.entryCents >= 0
          ? Math.round(incoming.entryCents)
          : base.entryCents,
      baseStakeCents:
        typeof incoming.baseStakeCents === 'number' && incoming.baseStakeCents >= 0
          ? Math.round(incoming.baseStakeCents)
          : base.baseStakeCents,
      platformFeeCents:
        typeof incoming.platformFeeCents === 'number' && incoming.platformFeeCents >= 0
          ? Math.round(incoming.platformFeeCents)
          : base.platformFeeCents,
      referralRewardCents:
        typeof incoming.referralRewardCents === 'number' && incoming.referralRewardCents >= 0
          ? Math.round(incoming.referralRewardCents)
          : base.referralRewardCents,
      prizePoolCents:
        typeof incoming.prizePoolCents === 'number' && incoming.prizePoolCents >= 0
          ? Math.round(incoming.prizePoolCents)
          : base.prizePoolCents,
      maxPlayers:
        typeof incoming.maxPlayers === 'number' && incoming.maxPlayers >= 2
          ? Math.round(incoming.maxPlayers)
          : base.maxPlayers,
      prizeByRankCents: prizeByRank,
      prizeSlots,
      enabled: typeof incoming.enabled === 'boolean' ? incoming.enabled : base.enabled,
      durationHours:
        typeof incoming.durationHours === 'number' && incoming.durationHours >= 1
          ? Math.round(incoming.durationHours)
          : base.durationHours,
      extensionEnabled:
        typeof incoming.extensionEnabled === 'boolean' ? incoming.extensionEnabled : base.extensionEnabled,
      extensionThresholdPercent:
        typeof incoming.extensionThresholdPercent === 'number' && incoming.extensionThresholdPercent >= 1
          ? Math.min(100, Math.round(incoming.extensionThresholdPercent))
          : base.extensionThresholdPercent,
      extensionDurationHours:
        typeof incoming.extensionDurationHours === 'number' && incoming.extensionDurationHours >= 1
          ? Math.round(incoming.extensionDurationHours)
          : base.extensionDurationHours,
      maxTotalDurationHours:
        typeof incoming.maxTotalDurationHours === 'number' && incoming.maxTotalDurationHours >= 1
          ? Math.round(incoming.maxTotalDurationHours)
          : base.maxTotalDurationHours,
      // Keep canonical fluorescent color tokens consistent with design system
      accentColor: base.accentColor,
      lightAccentColor: base.lightAccentColor,
    };
  }
  return defaults;
}

function getTierConfig(tierId: TournamentTierId): TournamentTierConfig {
  return state.tierSettings?.[tierId] ?? TOURNAMENT_TIERS[tierId];
}

function getRoomTerms(room: TournamentRoom) {
  if (room.termsSnapshot) return room.termsSnapshot;
  return createRoomTermsSnapshot(TOURNAMENT_TIERS[room.tierId]);
}

function getRoomIconFile(room: TournamentRoom): string {
  return isValidChristmasIcon(room.iconFile)
    ? room.iconFile
    : pickDeterministicChristmasIcon(room.id);
}

function createInitialState(): PersistedState {
  const now = Date.now();
  // Seed official Golden Partner whitelist ONLY from server env (comma-separated)
  // Connecting a wallet alone never grants Official Partner access.
  const partners: Record<string, PartnerRecord> = {};
  const envPartners = (process.env.OFFICIAL_GOLDEN_PARTNERS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  for (const addr of envPartners) {
    const key = addr.toLowerCase();
    partners[key] = {
      address: addr,
      tier: 'golden',
      status: 'active',
      partnerCode: `GP-${crypto.createHash('sha256').update(key).digest('hex').slice(0, 6).toUpperCase()}`,
      approvedAt: now,
    };
  }

  return {
    nextRoomNumber: 1,
    nextLedgerId: 1,
    rooms: [],
    ledger: [],
    balancesCents: {},
    referrers: {},
    partners,
    processedIdempotencyKeys: [],
    tierSettings: buildDefaultTierSettings(),
    cupBooSessions: {},
  };
}

let state: PersistedState = loadState();
let queuePromise: Promise<any> = Promise.resolve();

function loadState(): PersistedState {
  try {
    if (fs.existsSync(STATE_FILE)) {
      const raw = JSON.parse(fs.readFileSync(STATE_FILE, 'utf-8'));
      if (raw && Array.isArray(raw.rooms) && Array.isArray(raw.ledger)) {
        const normalizedRooms: TournamentRoom[] = raw.rooms.map((room: TournamentRoom) =>
          isValidChristmasIcon(room.iconFile)
            ? room
            : { ...room, iconFile: pickDeterministicChristmasIcon(room.id) }
        );
        return {
          ...createInitialState(),
          ...raw,
          rooms: normalizedRooms,
          processedIdempotencyKeys: Array.isArray(raw.processedIdempotencyKeys)
            ? raw.processedIdempotencyKeys
            : [],
          tierSettings: mergeLoadedTierSettings(raw.tierSettings),
          cupBooSessions:
            raw.cupBooSessions && typeof raw.cupBooSessions === 'object'
              ? raw.cupBooSessions
              : {},
        };
      }
    }
  } catch (e) {
    console.warn('[TournamentStore] Failed to load state file, starting fresh.');
  }
  return createInitialState();
}

function persistState() {
  try {
    fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), 'utf-8');
  } catch (e) {
    console.error('[TournamentStore] Failed to persist state:', e);
  }
}

function withMutex<T>(fn: () => Promise<T> | T): Promise<T> {
  const next = queuePromise.then(() => fn());
  queuePromise = next.catch(() => {});
  return next;
}

function normAddr(addr: string): string {
  return (addr || '').trim().toLowerCase();
}

function appendLedger(entry: Omit<LedgerEntry, 'id' | 'createdAt'>): boolean {
  if (state.processedIdempotencyKeys.includes(entry.idempotencyKey)) {
    return false;
  }
  state.processedIdempotencyKeys.push(entry.idempotencyKey);
  if (state.processedIdempotencyKeys.length > 20000) {
    state.processedIdempotencyKeys = state.processedIdempotencyKeys.slice(-10000);
  }
  const ledgerItem: LedgerEntry = {
    ...entry,
    id: state.nextLedgerId++,
    createdAt: Date.now(),
  };
  state.ledger.unshift(ledgerItem);
  if (state.ledger.length > 5000) {
    state.ledger = state.ledger.slice(0, 5000);
  }

  if (entry.type !== 'platform_fee' && entry.userAddress) {
    const key = normAddr(entry.userAddress);
    const current = state.balancesCents[key] ?? 0;
    state.balancesCents[key] = current + entry.amountCents;
  }
  return true;
}

function formatTierSummary(tier: TournamentTierConfig) {
  return {
    id: tier.id,
    slug: tier.slug,
    title: tier.title,
    shortLabel: tier.shortLabel,
    gameTitle: tier.gameTitle,
    description: tier.description,
    entryCents: tier.entryCents,
    entryGram: centsToGramString(tier.entryCents),
    baseStakeCents: tier.baseStakeCents,
    baseStakeGram: centsToGramString(tier.baseStakeCents),
    platformFeeCents: tier.platformFeeCents,
    platformFeeGram: centsToGramString(tier.platformFeeCents),
    referralRewardCents: tier.referralRewardCents,
    referralRewardGram: centsToGramString(tier.referralRewardCents),
    prizePoolCents: tier.prizePoolCents,
    prizePoolGram: centsToGramString(tier.prizePoolCents),
    maxPlayers: tier.maxPlayers,
    prizeByRankCents: [...tier.prizeByRankCents],
    prizeSlots: tier.prizeSlots.map((slot) => ({
      ...slot,
      amountGram: centsToGramString(slot.amountCents),
    })),
    accentColor: tier.accentColor,
    lightAccentColor: tier.lightAccentColor,
    enabled: tier.enabled,
    durationHours: tier.durationHours,
    extensionEnabled: tier.extensionEnabled,
    extensionThresholdPercent: tier.extensionThresholdPercent,
    extensionDurationHours: tier.extensionDurationHours,
    maxTotalDurationHours: tier.maxTotalDurationHours,
  };
}

function formatRoomSummary(room: TournamentRoom, viewerAddress: string | null) {
  const liveTier = getTierConfig(room.tierId);
  const terms = getRoomTerms(room);
  const normViewer = normAddr(viewerAddress || '');
  const selfParticipant = normViewer
    ? room.participants.find((p) => normAddr(p.address) === normViewer)
    : undefined;
  const submittedCount = room.participants.filter((p) => p.submittedAt !== null).length;

  const sessionKey = normViewer ? `${room.id}:${normViewer}` : '';
  const cupBooSession = sessionKey ? state.cupBooSessions[sessionKey] : undefined;
  const disconnectCount = cupBooSession?.disconnectCount ?? selfParticipant?.disconnectCount ?? 0;
  const canRetryOfficial = Boolean(
    room.status === 'active' &&
      selfParticipant &&
      selfParticipant.submittedAt === null &&
      cupBooSession?.status === 'interrupted' &&
      disconnectCount === 1
  );

  return {
    id: room.id,
    roomNumber: room.roomNumber,
    name: room.name,
    tierId: room.tierId,
    tierSlug: liveTier.slug,
    gameTitle: liveTier.gameTitle,
    iconFile: getRoomIconFile(room),
    status: room.status,
    playersJoined: room.participants.length,
    submittedCount,
    maxPlayers: room.maxPlayers,
    entryGram: centsToGramString(terms.entryCents),
    prizePoolGram: centsToGramString(terms.prizePoolCents),
    createdAt: room.createdAt,
    expiresAt: room.expiresAt,
    extendedOnce: room.extendedOnce,
    extensionCount: room.extensionCount ?? (room.extendedOnce ? 1 : 0),
    settledAt: room.settledAt,
    userJoined: Boolean(selfParticipant),
    userSubmitted: Boolean(selfParticipant && selfParticipant.submittedAt !== null),
    userScore: selfParticipant?.score ?? null,
    userLevel: selfParticipant?.level ?? null,
    userDurationMs: selfParticipant?.durationMs ?? null,
    userSuspicious: Boolean(selfParticipant?.suspicious),
    disconnectCount,
    canRetryOfficial,
    userRank:
      room.status === 'completed' || (selfParticipant && selfParticipant.submittedAt !== null)
        ? selfParticipant?.rank ?? null
        : null,
    userPrizeCents: selfParticipant?.prizeCents ?? 0,
    userPrizeGram: centsToGramString(selfParticipant?.prizeCents ?? 0),
    userPrizeClaimed: Boolean(
      selfParticipant &&
        (selfParticipant.prizeClaimed ||
          state.processedIdempotencyKeys.includes(
            `tourney:${room.id}:prize:${normAddr(selfParticipant.address)}`
          ))
    ),
    userPrizeClaimedAt: selfParticipant?.prizeClaimedAt ?? null,
    userPrizeClaimable: Boolean(
      room.status === 'completed' &&
        selfParticipant &&
        selfParticipant.prizeCents > 0 &&
        !selfParticipant.suspicious &&
        !selfParticipant.prizeClaimed &&
        !state.processedIdempotencyKeys.includes(
          `tourney:${room.id}:prize:${normAddr(selfParticipant.address)}`
        )
    ),
  };
}

function settleCompletedRoomInternal(room: TournamentRoom, nowMs: number) {
  if (room.status !== 'active') return;
  const plan = buildCompletionSettlementPlan(room);

  // Record earned prizes as claimable inside the Leaderboard (claimed atomically via claimTournamentPrize)
  for (const prize of plan.prizePayouts) {
    const p = room.participants.find((x) => normAddr(x.address) === normAddr(prize.address));
    if (p) {
      const alreadyCredited = state.processedIdempotencyKeys.includes(prize.idempotencyKey);
      p.prizeCents = prize.amountCents;
      p.rank = prize.rank;
      p.prizeClaimed = alreadyCredited;
      p.prizeClaimedAt = alreadyCredited ? nowMs : null;
    }
  }

  // Record earned referral rewards as claimable inside Friends page (claimed atomically via claimTournamentReferralRewards)
  for (const refPay of plan.referralPayouts) {
    const p = room.participants.find(
      (x) => normAddr(x.address) === normAddr(refPay.referredAddress)
    );
    if (p) {
      const alreadyCredited = state.processedIdempotencyKeys.includes(refPay.idempotencyKey);
      p.referralEarnedCents = refPay.amountCents;
      p.referralPaidCents = alreadyCredited ? refPay.amountCents : 0;
      p.referralClaimed = alreadyCredited;
      p.referralClaimedAt = alreadyCredited ? nowMs : null;
    }
  }

  appendLedger({
    idempotencyKey: `tourney:${room.id}:platform_fee`,
    userAddress: 'PLATFORM_TREASURY',
    type: 'platform_fee',
    amountCents: plan.platformNetRevenueCents,
    referenceId: room.id,
    status: 'completed',
    note: `Net platform revenue for ${room.name}`,
  });

  // Update final ranks using standard competition ranking (score + 2-decimal time)
  const ranked = rankParticipants(room.participants);
  for (const r of ranked) {
    const p = room.participants.find((x) => normAddr(x.address) === normAddr(r.address));
    if (p) {
      p.rank = r.rank;
    }
  }

  room.status = 'completed';
  room.settledAt = nowMs;
  room.totalPrizePaidCents = plan.totalPrizePaidCents;
  room.totalReferralPaidCents = plan.totalReferralPaidCents;
  room.platformNetRevenueCents = plan.platformNetRevenueCents;
  room.heldPrizeReviews = plan.heldPrizeReviews;
}

function refundExpiredRoomInternal(room: TournamentRoom, nowMs: number) {
  if (room.status !== 'active') return;
  const refundPlan = buildRefundPlan(room);
  let refundedTotal = 0;

  for (const item of refundPlan) {
    const refunded = appendLedger({
      idempotencyKey: item.idempotencyKey,
      userAddress: item.address,
      type: 'tournament_refund',
      amountCents: item.amountCents,
      referenceId: room.id,
      status: 'completed',
      note: `100% refund for expired room ${room.name}`,
    });
    if (refunded) {
      refundedTotal += item.amountCents;
    }
  }

  room.status = 'refunded';
  room.settledAt = nowMs;
  room.totalRefundedCents = refundedTotal;
  room.totalReferralPaidCents = 0;
  room.platformNetRevenueCents = 0;
}

export async function runTournamentExpirySweep(): Promise<{ extended: number; refunded: number }> {
  return withMutex(() => {
    const now = Date.now();
    let extended = 0;
    let refunded = 0;

    for (const room of state.rooms) {
      const action = evaluateRoomExpiry(room, now);
      if (action === 'extend') {
        const snapshot = room.termsSnapshot;
        const extMs = snapshot ? snapshot.extensionDurationHours * 3600 * 1000 : INITIAL_EXPIRY_MS;
        const maxMs = snapshot ? snapshot.maxTotalDurationHours * 3600 * 1000 : MAX_TOTAL_EXPIRY_MS;
        room.extendedOnce = true;
        room.extensionCount = (room.extensionCount ?? 0) + 1;
        room.expiresAt = Math.min(room.createdAt + maxMs, room.expiresAt + extMs);
        extended++;
      } else if (action === 'refund') {
        refundExpiredRoomInternal(room, now);
        refunded++;
      }
    }

    if (extended > 0 || refunded > 0) {
      persistState();
    }
    return { extended, refunded };
  });
}

export async function getTournamentTiersSummary() {
  return withMutex(() => {
    return TIER_ORDER.map((id) => formatTierSummary(getTierConfig(id)));
  });
}

export async function joinTournamentRoom(params: {
  address: string;
  tierInput: string;
  acceptedRules: boolean;
  idempotencyKey?: string;
  knownBalanceCents?: number; // optional synced balance from DB when available
  referrerAddress?: string | null;
}) {
  return withMutex(() => {
    const resolved = resolveTier(params.tierInput);
    if (!resolved) {
      return { ok: false, status: 400, error: 'Invalid tournament tier selected.' };
    }
    const tier = getTierConfig(resolved.id);

    if (!params.acceptedRules) {
      return { ok: false, status: 400, error: 'You must accept the Tournament Rules & Terms to join.' };
    }

    const cleanAddress = (params.address || '').trim();
    if (cleanAddress.length < 4) {
      return { ok: false, status: 400, error: 'Valid connected wallet address is required.' };
    }

    const normUser = normAddr(cleanAddress);

    // Sync initial balance snapshot if caller has never been tracked in tournament store
    if (state.balancesCents[normUser] === undefined) {
      state.balancesCents[normUser] =
        typeof params.knownBalanceCents === 'number' && params.knownBalanceCents >= 0
          ? Math.round(params.knownBalanceCents)
          : 0;
    }

    // Store referrer once if valid and not self
    const cleanRef = (params.referrerAddress || '').trim();
    if (cleanRef && normAddr(cleanRef) !== normUser && !state.referrers[normUser]) {
      state.referrers[normUser] = cleanRef;
    }

    // Check if player already has an unplayed active entry in this tier
    const reentry = canPlayerReenterTier(state.rooms, tier.id, cleanAddress);
    if (!reentry.allowed && reentry.unplayedRoomId) {
      const existing = state.rooms.find((r) => r.id === reentry.unplayedRoomId)!;
      return {
        ok: true,
        alreadyJoined: true,
        room: formatRoomSummary(existing, cleanAddress),
        balanceCents: state.balancesCents[normUser],
        balanceGram: centsToGramString(state.balancesCents[normUser]),
      };
    }

    const now = Date.now();
    let room = findEligibleOpenRoom(state.rooms, tier.id, cleanAddress, now);

    // Block new room creation or new entries when tier is paused by admin
    if (!room && !tier.enabled) {
      return {
        ok: false,
        status: 403,
        error: 'This tournament is currently paused for new entries.',
      };
    }

    // Use the target room's immutable snapshot entry fee when joining an existing room,
    // or the active tier config when opening a brand new room.
    const effectiveEntryCents = room ? getRoomTerms(room).entryCents : tier.entryCents;

    const availableBalance = state.balancesCents[normUser] ?? 0;
    if (availableBalance < effectiveEntryCents) {
      return {
        ok: false,
        status: 400,
        error: `Insufficient balance. Entry requires ${centsToGramString(effectiveEntryCents)} GRAM.`,
        balanceCents: availableBalance,
        balanceGram: centsToGramString(availableBalance),
      };
    }

    if (!room) {
      const roomNum = state.nextRoomNumber++;
      const prefix = tier.id === 'tier_1_20' ? '120' : tier.id === 'tier_6_00' ? '600' : '1200';
      const roomId = `DA-${prefix}-${String(roomNum).padStart(4, '0')}`;
      const snapshot = createRoomTermsSnapshot(tier);
      const durationMs = snapshot.durationHours * 3600 * 1000;
      room = {
        id: roomId,
        roomNumber: roomNum,
        // Room name directly mirrors the corresponding tournament card title (no numbers or entry amounts)
        name: tier.title,
        tierId: tier.id,
        status: 'active',
        maxPlayers: snapshot.maxPlayers,
        createdAt: now,
        expiresAt: now + durationMs,
        extendedOnce: false,
        settledAt: null,
        participants: [],
        platformNetRevenueCents: 0,
        totalReferralPaidCents: 0,
        totalPrizePaidCents: 0,
        totalRefundedCents: 0,
        termsSnapshot: snapshot,
        iconFile: getTournamentTierIconFile(tier.id),
      };
      state.rooms.push(room);
    }

    const entryKey =
      params.idempotencyKey && params.idempotencyKey.trim().length > 0
        ? `tourney:join:${params.idempotencyKey.trim()}`
        : `tourney:${room.id}:entry:${normUser}`;

    const deducted = appendLedger({
      idempotencyKey: entryKey,
      userAddress: cleanAddress,
      type: 'tournament_entry',
      amountCents: -effectiveEntryCents,
      referenceId: room.id,
      status: 'completed',
      note: `Entry fee for ${room.name}`,
    });

    if (!deducted) {
      return {
        ok: true,
        alreadyJoined: true,
        room: formatRoomSummary(room, cleanAddress),
        balanceCents: state.balancesCents[normUser],
        balanceGram: centsToGramString(state.balancesCents[normUser]),
      };
    }

    room.participants.push({
      address: cleanAddress,
      displayTag: maskWalletTag(cleanAddress),
      joinedAt: now,
      referrerAddress: state.referrers[normUser] || null,
      entryIdempotencyKey: entryKey,
      score: null,
      durationMs: null,
      submittedAt: null,
      rank: null,
      prizeCents: 0,
      referralPaidCents: 0,
    });

    persistState();

    return {
      ok: true,
      alreadyJoined: false,
      room: formatRoomSummary(room, cleanAddress),
      balanceCents: state.balancesCents[normUser],
      balanceGram: centsToGramString(state.balancesCents[normUser]),
    };
  });
}

export async function getTournamentRoomDetails(roomId: string, viewerAddress: string | null) {
  return withMutex(() => {
    const room = state.rooms.find((r) => r.id === roomId);
    if (!room) {
      return { ok: false, status: 404, error: 'Tournament room not found.' };
    }
    const liveTier = getTierConfig(room.tierId);
    const terms = getRoomTerms(room);
    return {
      ok: true,
      room: formatRoomSummary(room, viewerAddress),
      tier: {
        id: liveTier.id,
        slug: liveTier.slug,
        title: terms.title,
        entryGram: centsToGramString(terms.entryCents),
        baseStakeGram: centsToGramString(terms.baseStakeCents),
        platformFeeGram: centsToGramString(terms.platformFeeCents),
        referralRewardGram: centsToGramString(terms.referralRewardCents),
        prizePoolGram: centsToGramString(terms.prizePoolCents),
        prizeSlots: terms.prizeSlots.map((slot) => ({
          ...slot,
          amountGram: centsToGramString(slot.amountCents),
        })),
      },
      leaderboard: projectLeaderboard(room, viewerAddress).map((row) => {
        const matched = room.participants.find(
          (p) =>
            (row.isSelf && normAddr(p.address) === normAddr(viewerAddress || '')) ||
            row.displayTag === p.displayTag
        );
        const alreadyCredited = matched
          ? Boolean(
              matched.prizeClaimed ||
                state.processedIdempotencyKeys.includes(
                  `tourney:${room.id}:prize:${normAddr(matched.address)}`
                )
            )
          : Boolean(row.prizeClaimed);
        return {
          ...row,
          prizeGram: centsToGramString(row.prizeCents),
          prizeClaimed: alreadyCredited,
          prizeClaimable:
            room.status === 'completed' &&
            row.prizeCents > 0 &&
            !row.suspicious &&
            !alreadyCredited,
        };
      }),
    };
  });
}

function refreshRoomRanks(room: TournamentRoom): number {
  const ranked = rankParticipants(room.participants);
  let submittedCount = 0;
  for (const r of ranked) {
    const p = room.participants.find((x) => normAddr(x.address) === normAddr(r.address));
    if (p) {
      p.rank = r.rank;
      if (p.submittedAt !== null && p.score !== null) {
        submittedCount++;
      }
    }
  }
  return submittedCount;
}

function finalizeParticipantRecordInternal(
  room: TournamentRoom,
  address: string,
  record: {
    score: number;
    level?: number | null;
    durationMs: number;
    disconnectCount?: number;
    suspicious?: boolean;
    suspiciousReason?: string;
    nowMs: number;
  }
) {
  const normUser = normAddr(address);
  const participant = room.participants.find((p) => normAddr(p.address) === normUser);
  if (!participant || participant.submittedAt !== null) {
    return false;
  }

  participant.score = Math.max(0, Math.min(50000, Math.floor(Number(record.score) || 0)));
  participant.level =
    record.level !== undefined && record.level !== null
      ? Math.max(0, Math.floor(Number(record.level) || 0))
      : null;
  participant.durationMs = Math.max(0, Math.min(3600000, Math.floor(Number(record.durationMs) || 0)));
  participant.submittedAt = record.nowMs;
  if (typeof record.disconnectCount === 'number') {
    participant.disconnectCount = record.disconnectCount;
  }
  if (record.suspicious) {
    participant.suspicious = true;
    participant.suspiciousReason = record.suspiciousReason || 'Flagged for anti-cheat review';
  }

  const submittedCount = refreshRoomRanks(room);

  // Complete & settle atomically when all unique participants submit records
  if (room.participants.length === room.maxPlayers && submittedCount === room.maxPlayers) {
    settleCompletedRoomInternal(room, record.nowMs);
  }
  return true;
}

export async function submitTournamentRecord(params: {
  roomId: string;
  address: string;
  score: number;
  durationMs: number;
}) {
  return withMutex(() => {
    const room = state.rooms.find((r) => r.id === params.roomId);
    if (!room) {
      return { ok: false, status: 404, error: 'Tournament room not found.' };
    }
    if (room.status !== 'active') {
      return { ok: false, status: 400, error: 'Tournament room is already closed.' };
    }

    const normUser = normAddr(params.address);
    const participant = room.participants.find((p) => normAddr(p.address) === normUser);
    if (!participant) {
      return { ok: false, status: 403, error: 'You are not registered in this tournament room.' };
    }
    if (participant.submittedAt !== null) {
      return { ok: false, status: 409, error: 'Your single attempt record has already been submitted.' };
    }

    finalizeParticipantRecordInternal(room, params.address, {
      score: params.score,
      durationMs: Math.max(1000, Number(params.durationMs) || 30000),
      nowMs: Date.now(),
    });

    persistState();

    return {
      ok: true,
      room: formatRoomSummary(room, params.address),
      leaderboard: projectLeaderboard(room, params.address).map((row) => ({
        ...row,
        prizeGram: centsToGramString(row.prizeCents),
      })),
    };
  });
}

export async function getCupBooStatus(roomId: string, address: string) {
  return withMutex(() => {
    const room = state.rooms.find((r) => r.id === roomId);
    if (!room) {
      return { ok: false as const, status: 404, error: 'Tournament room not found.' };
    }
    const normUser = normAddr(address);
    const participant = room.participants.find((p) => normAddr(p.address) === normUser);
    if (!participant) {
      return { ok: false as const, status: 403, error: 'You are not registered in this tournament room.' };
    }
    const key = `${room.id}:${normUser}`;
    const session = state.cupBooSessions[key] ?? null;
    return {
      ok: true as const,
      session: sanitizeSessionForClient(session),
      room: formatRoomSummary(room, address),
    };
  });
}

export async function startCupBooAttempt(roomId: string, address: string) {
  return withMutex(() => {
    const room = state.rooms.find((r) => r.id === roomId);
    if (!room) {
      return { ok: false as const, status: 404, error: 'Tournament room not found.' };
    }
    if (room.status !== 'active') {
      return { ok: false as const, status: 400, error: 'Tournament room is already closed.' };
    }
    const normUser = normAddr(address);
    const participant = room.participants.find((p) => normAddr(p.address) === normUser);
    if (!participant) {
      return { ok: false as const, status: 403, error: 'You are not registered in this tournament room.' };
    }
    if (participant.submittedAt !== null) {
      return { ok: false as const, status: 409, error: 'Your official attempt for this room is already recorded.' };
    }

    const key = `${room.id}:${normUser}`;
    const existing = state.cupBooSessions[key];
    const started = startOrRestartOfficialSession(existing, room.id, address, Date.now());
    if ('error' in started) {
      return {
        ok: false as const,
        status: started.status,
        error: started.error,
      };
    }
    state.cupBooSessions[key] = started.session;
    persistState();

    return {
      ok: true as const,
      session: sanitizeSessionForClient(started.session),
      room: formatRoomSummary(room, address),
    };
  });
}

export async function submitCupBooAnswer(params: {
  roomId: string;
  address: string;
  sessionToken: string;
  roundToken: string;
  roundNumber: number;
  selectedSlot: number;
}) {
  return withMutex(() => {
    const room = state.rooms.find((r) => r.id === params.roomId);
    if (!room) {
      return { ok: false as const, status: 404, error: 'Tournament room not found.' };
    }
    if (room.status !== 'active') {
      return { ok: false as const, status: 400, error: 'Tournament room is already closed.' };
    }
    const normUser = normAddr(params.address);
    const participant = room.participants.find((p) => normAddr(p.address) === normUser);
    if (!participant) {
      return { ok: false as const, status: 403, error: 'You are not registered in this tournament room.' };
    }

    const key = `${room.id}:${normUser}`;
    const session = state.cupBooSessions[key];
    if (!session) {
      return { ok: false as const, status: 404, error: 'No active Cup & Boo session found.' };
    }

    const nowMs = Date.now();
    const answerRes = processCupBooAnswer(session, {
      sessionToken: params.sessionToken,
      roundToken: params.roundToken,
      roundNumber: params.roundNumber,
      selectedSlot: params.selectedSlot,
      nowMs,
    });

    if ('error' in answerRes) {
      persistState();
      return {
        ok: false as const,
        status: answerRes.status,
        error: answerRes.error,
      };
    }

    if (answerRes.finalized) {
      finalizeParticipantRecordInternal(room, params.address, {
        score: session.score,
        level: session.lastCompletedLevel,
        durationMs: session.lastValidTimeMs,
        disconnectCount: session.disconnectCount,
        suspicious: session.suspicious,
        suspiciousReason:
          session.suspiciousFlags.length > 0 ? session.suspiciousFlags.join('; ') : undefined,
        nowMs,
      });
    }

    persistState();

    return {
      ...answerRes,
      session: sanitizeSessionForClient(session),
      room: formatRoomSummary(room, params.address),
      leaderboard: answerRes.finalized
        ? projectLeaderboard(room, params.address).map((row) => ({
            ...row,
            prizeGram: centsToGramString(row.prizeCents),
          }))
        : undefined,
    };
  });
}

export async function disconnectCupBooAttempt(params: {
  roomId: string;
  address: string;
  sessionToken?: string;
}) {
  return withMutex(() => {
    const room = state.rooms.find((r) => r.id === params.roomId);
    if (!room) {
      return { ok: false as const, status: 404, error: 'Tournament room not found.' };
    }
    const normUser = normAddr(params.address);
    const key = `${room.id}:${normUser}`;
    const session = state.cupBooSessions[key];
    const nowMs = Date.now();

    const result = processCupBooDisconnect(session, params.sessionToken, nowMs);

    if (result.action === 'finalized' && result.finalRecord) {
      finalizeParticipantRecordInternal(room, params.address, {
        ...result.finalRecord,
        disconnectCount: result.disconnectCount,
        nowMs,
      });
    } else if (result.action === 'retry_granted') {
      const participant = room.participants.find((p) => normAddr(p.address) === normUser);
      if (participant) {
        participant.disconnectCount = result.disconnectCount;
      }
    }

    if (result.action !== 'ignored') {
      persistState();
    }

    return {
      ok: true as const,
      action: result.action,
      disconnectCount: result.disconnectCount,
      room: formatRoomSummary(room, params.address),
      session: sanitizeSessionForClient(session ?? null),
    };
  });
}

export async function getUserTournamentRooms(address: string) {
  return withMutex(() => {
    const normUser = normAddr(address);
    const mine = state.rooms
      .filter((r) => r.participants.some((p) => normAddr(p.address) === normUser))
      .sort((a, b) => b.createdAt - a.createdAt);

    return {
      ok: true,
      open: mine.filter((r) => r.status === 'active').map((r) => formatRoomSummary(r, address)),
      closed: mine.filter((r) => r.status !== 'active').map((r) => formatRoomSummary(r, address)),
    };
  });
}

export async function getPartnerStatus(address: string | null) {
  return withMutex(() => {
    if (!address || !address.trim()) {
      return {
        ok: true,
        isPartner: false,
        tier: null,
        status: 'wallet_required',
        partnerCode: null,
        stats: null,
      };
    }

    const key = normAddr(address);
    const partner = state.partners[key];

    if (!partner || partner.status !== 'active') {
      return {
        ok: true,
        isPartner: false,
        tier: null,
        status: partner ? partner.status : 'not_approved',
        partnerCode: null,
        stats: null,
      };
    }

    const referralEntries = state.ledger.filter(
      (l) => l.type === 'tournament_referral_reward' && normAddr(l.userAddress) === key
    );
    const totalEarnedCents = referralEntries.reduce((sum, e) => sum + e.amountCents, 0);
    const tier1Entries = referralEntries.filter((e) => {
      const room = state.rooms.find((r) => r.id === e.referenceId);
      return room ? room.tierId === 'tier_1_20' : e.amountCents === 10;
    });
    const tier2Entries = referralEntries.filter((e) => {
      const room = state.rooms.find((r) => r.id === e.referenceId);
      return room ? room.tierId === 'tier_6_00' : e.amountCents === 50;
    });

    const invitedUsers = Object.entries(state.referrers)
      .filter(([, ref]) => normAddr(ref) === key)
      .map(([userKey]) => {
        const userEntries = referralEntries.filter((e) =>
          state.rooms.some(
            (r) =>
              r.id === e.referenceId &&
              r.participants.some((p) => normAddr(p.address) === userKey)
          )
        );
        return {
          displayTag: maskWalletTag(userKey),
          completedTournaments: userEntries.length,
          earnedGram: centsToGramString(userEntries.reduce((s, e) => s + e.amountCents, 0)),
        };
      });

    return {
      ok: true,
      isPartner: true,
      tier: partner.tier,
      status: partner.status,
      partnerCode: partner.partnerCode,
      stats: {
        totalEarnedGram: centsToGramString(totalEarnedCents),
        tier1RewardGram: centsToGramString(tier1Entries.reduce((s, e) => s + e.amountCents, 0)),
        tier2RewardGram: centsToGramString(tier2Entries.reduce((s, e) => s + e.amountCents, 0)),
        totalCompletedEntries: referralEntries.length,
        invitedCount: invitedUsers.length,
        invitedUsers,
      },
    };
  });
}

export async function getUserLedgerEntries(address: string) {
  return withMutex(() => {
    const key = normAddr(address);
    const items = state.ledger
      .filter((e) => normAddr(e.userAddress) === key)
      .slice(0, 100)
      .map((e) => ({
        ...e,
        amountGram: centsToGramString(e.amountCents),
      }));
    return { ok: true, entries: items, balanceCents: state.balancesCents[key] ?? null };
  });
}

export async function setTournamentReferrer(userAddress: string, referrerAddress: string) {
  return withMutex(() => {
    const cleanUser = (userAddress || '').trim();
    const cleanRef = (referrerAddress || '').trim();
    if (!cleanUser || !cleanRef) return { ok: false };
    const normUser = normAddr(cleanUser);
    const normRef = normAddr(cleanRef);
    if (!normUser || !normRef || normUser === normRef) return { ok: false };
    if (!state.referrers[normUser]) {
      state.referrers[normUser] = cleanRef;
      persistState();
    }
    return { ok: true };
  });
}

export async function claimTournamentPrize(roomId: string, address: string) {
  return withMutex(() => {
    const cleanRoomId = (roomId || '').trim();
    const cleanAddress = (address || '').trim();
    if (!cleanRoomId || !cleanAddress) {
      return { ok: false as const, status: 400, error: 'Room ID and connected wallet are required.' };
    }
    const room = state.rooms.find((r) => r.id === cleanRoomId);
    if (!room) {
      return { ok: false as const, status: 404, error: 'Tournament room not found.' };
    }
    if (room.status !== 'completed') {
      return {
        ok: false as const,
        status: 400,
        error: 'Prizes can only be claimed after the tournament room is completed.',
      };
    }

    const normUser = normAddr(cleanAddress);
    const participant = room.participants.find((p) => normAddr(p.address) === normUser);
    if (!participant) {
      return { ok: false as const, status: 403, error: 'You are not a participant in this room.' };
    }
    if (participant.suspicious) {
      return {
        ok: false as const,
        status: 403,
        error: 'This prize is currently held for anti-cheat review.',
      };
    }
    if (!participant.prizeCents || participant.prizeCents <= 0) {
      return {
        ok: false as const,
        status: 400,
        error: 'No prize is available for your rank in this room.',
      };
    }

    const idempotencyKey = `tourney:${room.id}:prize:${normUser}`;
    if (participant.prizeClaimed || state.processedIdempotencyKeys.includes(idempotencyKey)) {
      return {
        ok: false as const,
        status: 409,
        error: 'Prize has already been claimed for this room.',
      };
    }

    const credited = appendLedger({
      idempotencyKey,
      userAddress: participant.address,
      type: 'tournament_prize',
      amountCents: participant.prizeCents,
      referenceId: room.id,
      status: 'completed',
      note: `Rank #${participant.rank ?? '?'} prize in ${room.name}`,
    });

    if (!credited) {
      return {
        ok: false as const,
        status: 409,
        error: 'Prize has already been claimed for this room.',
      };
    }

    const now = Date.now();
    participant.prizeClaimed = true;
    participant.prizeClaimedAt = now;
    persistState();

    const newBalanceCents = state.balancesCents[normUser] ?? 0;
    return {
      ok: true as const,
      roomId: room.id,
      roomName: room.name,
      rank: participant.rank,
      amountCents: participant.prizeCents,
      amountGram: centsToGramString(participant.prizeCents),
      balanceCents: newBalanceCents,
      balanceGram: centsToGramString(newBalanceCents),
      claimedAt: now,
    };
  });
}

export interface TournamentReferralItem {
  roomId: string;
  roomName: string;
  tierId: TournamentTierId;
  referredAddress: string;
  referredTag: string;
  roomStatus: 'active' | 'completed' | 'refunded';
  rewardCents: number;
  rewardGram: string;
  claimed: boolean;
  claimable: boolean;
  claimedAt: number | null;
  settledAt: number | null;
  joinedAt: number;
}

export async function getTournamentReferralSummary(address: string) {
  return withMutex(() => {
    const cleanAddress = (address || '').trim();
    const normRef = normAddr(cleanAddress);
    if (!normRef) {
      return {
        ok: true as const,
        claimableCents: 0,
        claimedCents: 0,
        pendingCents: 0,
        totalEarnedCents: 0,
        claimableGram: '0.00',
        claimedGram: '0.00',
        pendingGram: '0.00',
        totalEarnedGram: '0.00',
        claimableCount: 0,
        completedCount: 0,
        pendingCount: 0,
        invitedCount: 0,
        items: [] as TournamentReferralItem[],
      };
    }

    const invitedSet = new Set<string>();
    for (const [u, r] of Object.entries(state.referrers)) {
      if (normAddr(r) === normRef) invitedSet.add(u);
    }

    const items: TournamentReferralItem[] = [];
    let claimableCents = 0;
    let claimedCents = 0;
    let pendingCents = 0;
    let claimableCount = 0;
    let completedCount = 0;
    let pendingCount = 0;

    for (const room of state.rooms) {
      const terms = getRoomTerms(room);
      for (const p of room.participants) {
        const pAddrNorm = normAddr(p.address);
        const effRef = p.referrerAddress || state.referrers[pAddrNorm] || null;
        if (!effRef || normAddr(effRef) !== normRef || pAddrNorm === normRef) continue;
        invitedSet.add(pAddrNorm);

        const idempotencyKey = `tourney:${room.id}:ref:${pAddrNorm}`;
        const alreadyClaimed = Boolean(
          p.referralClaimed ||
            (room.status === 'completed' && state.processedIdempotencyKeys.includes(idempotencyKey))
        );

        const earnedCents =
          room.status === 'completed'
            ? p.referralEarnedCents ?? p.referralPaidCents ?? terms.referralRewardCents
            : room.status === 'active'
            ? terms.referralRewardCents
            : 0;

        const claimable = room.status === 'completed' && earnedCents > 0 && !alreadyClaimed;

        if (room.status === 'completed') {
          completedCount++;
          if (alreadyClaimed) {
            claimedCents += earnedCents;
          } else if (earnedCents > 0) {
            claimableCents += earnedCents;
            claimableCount++;
          }
        } else if (room.status === 'active') {
          pendingCount++;
          pendingCents += earnedCents;
        }

        items.push({
          roomId: room.id,
          roomName: room.name,
          tierId: room.tierId,
          referredAddress: p.address,
          referredTag: p.displayTag,
          roomStatus: room.status,
          rewardCents: earnedCents,
          rewardGram: centsToGramString(earnedCents),
          claimed: alreadyClaimed,
          claimable,
          claimedAt: p.referralClaimedAt ?? null,
          settledAt: room.settledAt,
          joinedAt: p.joinedAt,
        });
      }
    }

    items.sort((a, b) => {
      if (a.claimable !== b.claimable) return a.claimable ? -1 : 1;
      return (b.settledAt ?? b.joinedAt) - (a.settledAt ?? a.joinedAt);
    });

    const totalEarnedCents = claimableCents + claimedCents;
    return {
      ok: true as const,
      claimableCents,
      claimedCents,
      pendingCents,
      totalEarnedCents,
      claimableGram: centsToGramString(claimableCents),
      claimedGram: centsToGramString(claimedCents),
      pendingGram: centsToGramString(pendingCents),
      totalEarnedGram: centsToGramString(totalEarnedCents),
      claimableCount,
      completedCount,
      pendingCount,
      invitedCount: invitedSet.size,
      items,
    };
  });
}

export async function claimTournamentReferralRewards(address: string, roomId?: string) {
  return withMutex(() => {
    const cleanAddress = (address || '').trim();
    const normRef = normAddr(cleanAddress);
    if (!normRef) {
      return { ok: false as const, status: 400, error: 'Connected wallet address is required.' };
    }

    const filterRoomId = roomId ? roomId.trim() : '';
    const claimedItems: Array<{
      roomId: string;
      roomName: string;
      referredTag: string;
      amountCents: number;
      amountGram: string;
    }> = [];
    let totalClaimedCents = 0;
    const now = Date.now();

    for (const room of state.rooms) {
      if (room.status !== 'completed') continue;
      if (filterRoomId && room.id !== filterRoomId) continue;
      const terms = getRoomTerms(room);

      for (const p of room.participants) {
        const pAddrNorm = normAddr(p.address);
        const effRef = p.referrerAddress || state.referrers[pAddrNorm] || null;
        if (!effRef || normAddr(effRef) !== normRef || pAddrNorm === normRef) continue;

        const idempotencyKey = `tourney:${room.id}:ref:${pAddrNorm}`;
        if (p.referralClaimed || state.processedIdempotencyKeys.includes(idempotencyKey)) {
          continue;
        }

        const amountCents = p.referralEarnedCents ?? terms.referralRewardCents;
        if (amountCents <= 0) continue;

        const credited = appendLedger({
          idempotencyKey,
          userAddress: cleanAddress,
          type: 'tournament_referral_reward',
          amountCents,
          referenceId: room.id,
          status: 'completed',
          note: `Christmas Referral Reward (${room.name} • ${p.displayTag})`,
        });

        if (credited) {
          p.referralEarnedCents = amountCents;
          p.referralPaidCents = amountCents;
          p.referralClaimed = true;
          p.referralClaimedAt = now;
          totalClaimedCents += amountCents;
          claimedItems.push({
            roomId: room.id,
            roomName: room.name,
            referredTag: p.displayTag,
            amountCents,
            amountGram: centsToGramString(amountCents),
          });
        }
      }
    }

    if (claimedItems.length === 0) {
      return {
        ok: false as const,
        status: 400,
        error: 'No unclaimed tournament referral rewards available yet.',
      };
    }

    persistState();
    const newBalanceCents = state.balancesCents[normRef] ?? 0;
    return {
      ok: true as const,
      claimedCount: claimedItems.length,
      totalClaimedCents,
      totalClaimedGram: centsToGramString(totalClaimedCents),
      balanceCents: newBalanceCents,
      balanceGram: centsToGramString(newBalanceCents),
      claimedItems,
    };
  });
}

export function getTournamentBalanceCents(address: string): number | null {
  const key = normAddr(address);
  return state.balancesCents[key] ?? null;
}

export function getDualTonCenterKeyStatus() {
  return {
    depositScannerKeyConfigured: Boolean(
      process.env.DEPOSIT_TONCENTER_API_KEY ||
        process.env.DEPOSIT_TONCENTER_API_KEY ||
        process.env.TONCENTER_API_KEY
    ),
    withdrawalKeyConfigured: Boolean(process.env.WITHDRAW_TONCENTER_API_KEY),
    keysStrictlySeparated: true,
  };
}

const SUPABASE_TOURNAMENT_TABLES = [
  'tournament_rooms',
  'tournament_participants',
  'tournament_records',
  'tournament_settlements',
  'ledger_entries',
  'tournament_tier_configs',
] as const;

async function probeSupabaseTournamentDatabase(supabase?: SupabaseClient | null) {
  const supabaseUrl = process.env.SUPABASE_URL || '';
  const hasRealUrl = Boolean(supabaseUrl && !supabaseUrl.includes('placeholder.supabase.co'));
  const hasServiceRole = Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);
  const hasAnonKey = Boolean(process.env.SUPABASE_ANON_KEY);

  const tablesReady: Record<string, boolean> = {};
  for (const tbl of SUPABASE_TOURNAMENT_TABLES) {
    tablesReady[tbl] = false;
  }

  if (!supabase || !hasRealUrl || (!hasServiceRole && !hasAnonKey)) {
    return {
      activeSource: 'server_store' as const,
      supabaseConfigured: false,
      supabaseServiceRole: hasServiceRole,
      tablesReady,
      missingTables: [...SUPABASE_TOURNAMENT_TABLES],
      checkedAt: Date.now(),
      note: 'Supabase credentials are not configured in the server environment. Reading live data from the backend tournament ledger store (tournament_state.json).',
    };
  }

  const missingTables: string[] = [];
  for (const tbl of SUPABASE_TOURNAMENT_TABLES) {
    try {
      const { error } = await supabase.from(tbl).select('*', { count: 'exact', head: true });
      if (!error) {
        tablesReady[tbl] = true;
      } else {
        missingTables.push(tbl);
      }
    } catch {
      missingTables.push(tbl);
    }
  }

  const allReady = missingTables.length === 0;
  return {
    activeSource: allReady ? ('supabase' as const) : ('server_store' as const),
    supabaseConfigured: true,
    supabaseServiceRole: hasServiceRole,
    tablesReady,
    missingTables,
    checkedAt: Date.now(),
    note: allReady
      ? 'Connected to PostgreSQL (Supabase) tournament tables.'
      : `Connected to Supabase, but missing tables (${missingTables.join(', ')}). Reading live data from the backend tournament ledger store (tournament_state.json).`,
  };
}

export async function getAdminTournamentOverview(supabase?: SupabaseClient | null) {
  const databaseStatus = await probeSupabaseTournamentDatabase(supabase);

  return withMutex(() => {
    const roomsSorted = state.rooms
      .slice()
      .sort((a, b) => b.createdAt - a.createdAt || b.roomNumber - a.roomNumber);

    const openRooms = roomsSorted.filter((r) => r.status === 'active');
    const completedRooms = roomsSorted.filter((r) => r.status === 'completed');
    const refundedRooms = roomsSorted.filter((r) => r.status === 'refunded');

    let totalParticipants = 0;
    let totalSubmittedRecords = 0;

    const formattedRooms = roomsSorted.map((room) => {
      const terms = getRoomTerms(room);
      const submittedCount = room.participants.filter((p) => p.submittedAt !== null).length;
      totalParticipants += room.participants.length;
      totalSubmittedRecords += submittedCount;

      const extensionStatus =
        room.status !== 'active'
          ? 'Closed'
          : room.extendedOnce
          ? 'Extended'
          : terms.extensionEnabled && room.participants.length >= terms.extensionThresholdPlayers
          ? 'Eligible'
          : 'Not Extended';

      const settlementStatus =
        room.status === 'completed'
          ? 'Settled'
          : room.status === 'refunded'
          ? 'Not Applicable'
          : 'Pending';

      const refundStatus =
        room.status === 'refunded'
          ? 'Refunded'
          : room.status === 'completed'
          ? 'None'
          : Date.now() >= room.expiresAt
          ? 'Pending Sweep'
          : 'None';

      const roomEntryTotalCents = room.participants.length * terms.entryCents;

      return {
        id: room.id,
        roomNumber: room.roomNumber,
        name: room.name,
        tierId: room.tierId,
        tierSlug: getTierConfig(room.tierId).slug,
        iconFile: getRoomIconFile(room),
        status: room.status,
        maxPlayers: room.maxPlayers,
        playersJoined: room.participants.length,
        submittedCount,
        pendingCount: room.participants.length - submittedCount,
        createdAt: room.createdAt,
        expiresAt: room.expiresAt,
        extendedOnce: room.extendedOnce,
        settledAt: room.settledAt,
        extensionStatus,
        settlementStatus,
        refundStatus,
        immutableSnapshotUsed: Boolean(room.termsSnapshot),
        terms: {
          title: terms.title,
          entryGram: centsToGramString(terms.entryCents),
          baseStakeGram: centsToGramString(terms.baseStakeCents),
          platformFeeGram: centsToGramString(terms.platformFeeCents),
          referralRewardGram: centsToGramString(terms.referralRewardCents),
          prizePoolGram: centsToGramString(terms.prizePoolCents),
          durationHours: terms.durationHours,
          extensionEnabled: terms.extensionEnabled,
          extensionThresholdPlayers: terms.extensionThresholdPlayers,
          extensionDurationHours: terms.extensionDurationHours,
          maxTotalDurationHours: terms.maxTotalDurationHours,
          prizeSlots: terms.prizeSlots.map((slot) => ({
            ...slot,
            amountGram: centsToGramString(slot.amountCents),
          })),
        },
        financials: {
          totalEntryFeesGram: centsToGramString(roomEntryTotalCents),
          totalPrizesGram: centsToGramString(room.totalPrizePaidCents),
          totalReferralRewardsGram: centsToGramString(room.totalReferralPaidCents),
          totalRefundsGram: centsToGramString(room.totalRefundedCents),
          platformRevenueGram: centsToGramString(room.platformNetRevenueCents),
        },
        participants: room.participants
          .slice()
          .sort((a, b) => (a.rank ?? Number.MAX_SAFE_INTEGER) - (b.rank ?? Number.MAX_SAFE_INTEGER) || a.joinedAt - b.joinedAt)
          .map((p) => ({
            displayTag: p.displayTag,
            joinedAt: p.joinedAt,
            submitted: p.submittedAt !== null,
            submittedAt: p.submittedAt,
            score: p.score,
            durationMs: p.durationMs,
            rank: p.rank,
            prizeGram: centsToGramString(p.prizeCents),
            hasReferrer: Boolean(p.referrerAddress),
          })),
      };
    });

    const tournamentLedger = state.ledger.filter(
      (entry) =>
        entry.type === 'tournament_entry' ||
        entry.type === 'tournament_prize' ||
        entry.type === 'tournament_referral_reward' ||
        entry.type === 'tournament_refund' ||
        entry.type === 'platform_fee'
    );

    const totalEntryFeesCents = tournamentLedger
      .filter((e) => e.type === 'tournament_entry' && e.status === 'completed')
      .reduce((sum, e) => sum + Math.abs(e.amountCents), 0);

    const totalPrizesCents = tournamentLedger
      .filter((e) => e.type === 'tournament_prize' && e.status === 'completed')
      .reduce((sum, e) => sum + Math.max(0, e.amountCents), 0);

    const totalReferralRewardsCents = tournamentLedger
      .filter((e) => e.type === 'tournament_referral_reward' && e.status === 'completed')
      .reduce((sum, e) => sum + Math.max(0, e.amountCents), 0);

    const totalRefundsCents = tournamentLedger
      .filter((e) => e.type === 'tournament_refund' && e.status === 'completed')
      .reduce((sum, e) => sum + Math.max(0, e.amountCents), 0);

    const platformRevenueCents = tournamentLedger
      .filter((e) => e.type === 'platform_fee' && e.status === 'completed')
      .reduce((sum, e) => sum + e.amountCents, 0);

    return {
      ok: true,
      databaseStatus,
      tierSettings: TIER_ORDER.map((id) => formatTierSummary(getTierConfig(id))),
      roomStats: {
        totalCount: roomsSorted.length,
        openCount: openRooms.length,
        completedCount: completedRooms.length,
        refundedCount: refundedRooms.length,
        totalParticipants,
        totalSubmittedRecords,
      },
      rooms: formattedRooms,
      financialOverview: {
        totalEntryFeesCents,
        totalEntryFeesGram: centsToGramString(totalEntryFeesCents),
        totalPrizesCents,
        totalPrizesGram: centsToGramString(totalPrizesCents),
        totalReferralRewardsCents,
        totalReferralRewardsGram: centsToGramString(totalReferralRewardsCents),
        totalRefundsCents,
        totalRefundsGram: centsToGramString(totalRefundsCents),
        platformRevenueCents,
        platformRevenueGram: centsToGramString(platformRevenueCents),
        transactionCount: tournamentLedger.length,
        transactionLogs: tournamentLedger.slice(0, 200).map((e) => ({
          id: e.id,
          type: e.type,
          userTag: e.userAddress === 'PLATFORM_TREASURY' ? 'PLATFORM_TREASURY' : maskWalletTag(e.userAddress),
          amountCents: e.amountCents,
          amountGram: centsToGramString(e.amountCents),
          referenceId: e.referenceId,
          status: e.status,
          note: e.note,
          createdAt: e.createdAt,
        })),
      },
    };
  });
}

export interface UpdateTierSettingsInput {
  tierId: string;
  title?: string;
  description?: string;
  entryCents?: number;
  baseStakeCents?: number;
  platformFeeCents?: number;
  referralRewardCents?: number;
  prizePoolCents?: number;
  prizeSlots?: Array<{ rankStart: number; rankEnd: number; label: string; amountCents: number }>;
  maxPlayers?: number;
  durationHours?: number;
  extensionEnabled?: boolean;
  extensionThresholdPercent?: number;
  extensionDurationHours?: number;
  maxTotalDurationHours?: number;
  enabled?: boolean;
}

export async function updateTournamentTierSettings(
  input: UpdateTierSettingsInput,
  actorAddress: string,
  supabase?: SupabaseClient | null
) {
  const result = await withMutex(() => {
    const resolved = resolveTier(input.tierId);
    if (!resolved) {
      return { ok: false as const, status: 400, error: 'Invalid tournament tier ID.' };
    }
    const current = getTierConfig(resolved.id);

    const nextTitle = input.title !== undefined ? String(input.title).trim() : current.title;
    if (nextTitle.length < 2 || nextTitle.length > 60) {
      return { ok: false as const, status: 400, error: 'Tournament name must be between 2 and 60 characters.' };
    }
    if (/\d/.test(nextTitle)) {
      return { ok: false as const, status: 400, error: 'Tournament name cannot contain numbers or entry amounts.' };
    }

    const nextDescription =
      input.description !== undefined ? String(input.description).trim().slice(0, 240) : current.description;

    const entryCents =
      input.entryCents !== undefined ? Math.round(Number(input.entryCents)) : current.entryCents;
    const baseStakeCents =
      input.baseStakeCents !== undefined ? Math.round(Number(input.baseStakeCents)) : current.baseStakeCents;
    const platformFeeCents =
      input.platformFeeCents !== undefined ? Math.round(Number(input.platformFeeCents)) : current.platformFeeCents;
    const referralRewardCents =
      input.referralRewardCents !== undefined
        ? Math.round(Number(input.referralRewardCents))
        : current.referralRewardCents;

    if (
      !Number.isFinite(entryCents) ||
      !Number.isFinite(baseStakeCents) ||
      !Number.isFinite(platformFeeCents) ||
      !Number.isFinite(referralRewardCents) ||
      entryCents < 0 ||
      baseStakeCents < 0 ||
      platformFeeCents < 0 ||
      referralRewardCents < 0
    ) {
      return { ok: false as const, status: 400, error: 'All fee and reward amounts must be valid non-negative integers.' };
    }

    if (entryCents !== baseStakeCents + platformFeeCents) {
      return {
        ok: false as const,
        status: 400,
        error: `Entry fee (${centsToGramString(entryCents)}) must equal Base Prize Stake (${centsToGramString(baseStakeCents)}) + Platform Fee (${centsToGramString(platformFeeCents)}).`,
      };
    }

    if (referralRewardCents > platformFeeCents) {
      return {
        ok: false as const,
        status: 400,
        error: 'Referral reward cannot exceed the platform fee.',
      };
    }

    const maxPlayers =
      input.maxPlayers !== undefined ? Math.round(Number(input.maxPlayers)) : current.maxPlayers;
    if (!Number.isFinite(maxPlayers) || maxPlayers < 2 || maxPlayers > 1000) {
      return { ok: false as const, status: 400, error: 'Room capacity must be between 2 and 1000 players.' };
    }

    const durationHours =
      input.durationHours !== undefined ? Math.round(Number(input.durationHours)) : current.durationHours;
    if (!Number.isFinite(durationHours) || durationHours < 1 || durationHours > 720) {
      return { ok: false as const, status: 400, error: 'Tournament duration must be between 1 and 720 hours.' };
    }

    const extensionEnabled =
      input.extensionEnabled !== undefined ? Boolean(input.extensionEnabled) : current.extensionEnabled;

    const extensionThresholdPercent =
      input.extensionThresholdPercent !== undefined
        ? Math.round(Number(input.extensionThresholdPercent))
        : current.extensionThresholdPercent;
    if (
      !Number.isFinite(extensionThresholdPercent) ||
      extensionThresholdPercent < 1 ||
      extensionThresholdPercent > 100
    ) {
      return { ok: false as const, status: 400, error: 'Extension threshold must be between 1% and 100%.' };
    }

    const extensionDurationHours =
      input.extensionDurationHours !== undefined
        ? Math.round(Number(input.extensionDurationHours))
        : current.extensionDurationHours;
    if (
      !Number.isFinite(extensionDurationHours) ||
      extensionDurationHours < 1 ||
      extensionDurationHours > 720
    ) {
      return { ok: false as const, status: 400, error: 'Extension duration must be between 1 and 720 hours.' };
    }

    const maxTotalDurationHours =
      input.maxTotalDurationHours !== undefined
        ? Math.round(Number(input.maxTotalDurationHours))
        : current.maxTotalDurationHours;
    if (
      !Number.isFinite(maxTotalDurationHours) ||
      maxTotalDurationHours < durationHours ||
      maxTotalDurationHours > 1440
    ) {
      return {
        ok: false as const,
        status: 400,
        error: 'Max total duration must be >= initial duration and <= 1440 hours.',
      };
    }

    let prizeSlots: TournamentPrizeSlot[] = current.prizeSlots.map((s) => ({ ...s }));
    let prizeByRankCents: number[] = [...current.prizeByRankCents];

    if (Array.isArray(input.prizeSlots)) {
      if (input.prizeSlots.length !== 4) {
        return {
          ok: false as const,
          status: 400,
          error: 'Prize distribution must include 4 slots (1st, 2nd, 3rd, and 4th – 10th).',
        };
      }
      const expectedRanges: Array<[number, number, string]> = [
        [1, 1, '1st Place'],
        [2, 2, '2nd Place'],
        [3, 3, '3rd Place'],
        [4, 10, '4th – 10th'],
      ];
      prizeSlots = [];
      prizeByRankCents = [];
      for (let i = 0; i < expectedRanges.length; i++) {
        const [start, end, label] = expectedRanges[i];
        const amt = Math.round(Number(input.prizeSlots[i]?.amountCents));
        if (!Number.isFinite(amt) || amt < 0) {
          return { ok: false as const, status: 400, error: `Invalid prize amount for ${label}.` };
        }
        prizeSlots.push({ rankStart: start, rankEnd: end, label, amountCents: amt });
        for (let r = start; r <= end; r++) {
          prizeByRankCents.push(amt);
        }
      }
    }

    const computedPrizePoolCents = prizeByRankCents.reduce((sum, v) => sum + v, 0);
    const prizePoolCents =
      input.prizePoolCents !== undefined ? Math.round(Number(input.prizePoolCents)) : computedPrizePoolCents;

    if (!Number.isFinite(prizePoolCents) || prizePoolCents !== computedPrizePoolCents) {
      return {
        ok: false as const,
        status: 400,
        error: `Prize pool (${centsToGramString(prizePoolCents)}) must equal the exact sum of prize distribution (${centsToGramString(computedPrizePoolCents)}).`,
      };
    }

    const enabled = input.enabled !== undefined ? Boolean(input.enabled) : current.enabled;

    const updated: TournamentTierConfig = {
      ...current,
      title: nextTitle,
      description: nextDescription,
      entryCents,
      baseStakeCents,
      platformFeeCents,
      referralRewardCents,
      prizePoolCents,
      prizeByRankCents,
      prizeSlots,
      maxPlayers,
      durationHours,
      extensionEnabled,
      extensionThresholdPercent,
      extensionDurationHours,
      maxTotalDurationHours,
      enabled,
    };

    // Update ONLY future tier settings — NEVER touch existing rooms or their immutable termsSnapshot
    state.tierSettings[resolved.id] = updated;
    persistState();

    return { ok: true as const, tier: updated, formatted: formatTierSummary(updated) };
  });

  if (!result.ok) {
    return {
      ok: false as const,
      status: result.status,
      error: result.error,
    };
  }

  // Best-effort sync to Supabase PostgreSQL when configured and migrated
  let syncedToSupabase = false;
  if (supabase && process.env.SUPABASE_URL && !process.env.SUPABASE_URL.includes('placeholder.supabase.co')) {
    try {
      const { error } = await supabase.from('tournament_tier_configs').upsert({
        tier_id: result.tier.id,
        title: result.tier.title,
        short_label: result.tier.shortLabel,
        description: result.tier.description,
        entry_cents: result.tier.entryCents,
        base_stake_cents: result.tier.baseStakeCents,
        platform_fee_cents: result.tier.platformFeeCents,
        referral_reward_cents: result.tier.referralRewardCents,
        prize_pool_cents: result.tier.prizePoolCents,
        prize_by_rank_cents: result.tier.prizeByRankCents,
        prize_slots: result.tier.prizeSlots,
        max_players: result.tier.maxPlayers,
        duration_hours: result.tier.durationHours,
        extension_enabled: result.tier.extensionEnabled,
        extension_threshold_percent: result.tier.extensionThresholdPercent,
        extension_duration_hours: result.tier.extensionDurationHours,
        max_total_duration_hours: result.tier.maxTotalDurationHours,
        enabled: result.tier.enabled,
        updated_by: actorAddress,
        updated_at: new Date().toISOString(),
      });
      if (!error) {
        syncedToSupabase = true;
      }
      await supabase.from('audit_logs').insert({
        actor_uid: actorAddress,
        event_type: 'tournament_tier_settings_updated',
        entity_type: 'tournament_tier_config',
        entity_id: result.tier.id,
        details: {
          title: result.tier.title,
          entryCents: result.tier.entryCents,
          prizePoolCents: result.tier.prizePoolCents,
          enabled: result.tier.enabled,
          durationHours: result.tier.durationHours,
        },
      });
    } catch {
      syncedToSupabase = false;
    }
  }

  return {
    ok: true as const,
    tier: result.formatted,
    syncedToSupabase,
  };
}
