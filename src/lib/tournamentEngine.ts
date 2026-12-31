export type TournamentTierId = 'tier_1_20' | 'tier_6_00' | 'tier_12_00';
export type TournamentRoomStatus = 'active' | 'completed' | 'refunded';

export const MAX_TOURNAMENT_PLAYERS = 100;
export const EXTENSION_THRESHOLD_PLAYERS = 50; // 50% full (50-99 players) unlocks single 72h extension
export const INITIAL_EXPIRY_MS = 72 * 60 * 60 * 1000; // 72 hours
export const MAX_TOTAL_EXPIRY_MS = 144 * 60 * 60 * 1000; // 144 hours absolute max
export const NANO_GRAM_PER_CENT = 10_000_000n; // 0.01 GRAM = 10^7 nanoGRAM

export const CHRISTMAS_FANTASY_NAMES = [
  'Santa Wonderland Cup',
  'Frosty Math Blizzard',
  'Reindeer Speed Dash',
  'Candy Cane Showdown',
  'North Pole Championship',
  'Jingle Bells Arena',
  'Snowflake Math Master',
  'Winter Wonderland Clash',
  'Gingerbread Battle Royale',
  'Christmas Star Tournament'
];

export const CHRISTMAS_ICONS = ['🎄', '🎅', '🎁', '❄️', '🦌', '⛄', '🍬', '🔔', '⭐', '🍪'];

export function getRandomChristmasNameAndIcon() {
  const name = CHRISTMAS_FANTASY_NAMES[Math.floor(Math.random() * CHRISTMAS_FANTASY_NAMES.length)];
  const icon = CHRISTMAS_ICONS[Math.floor(Math.random() * CHRISTMAS_ICONS.length)];
  return { name, icon };
}

export interface TournamentPrizeSlot {
  rankStart: number;
  rankEnd: number;
  label: string;
  amountCents: number; // integer cents (100 = 1.00 GRAM)
}

export interface TournamentTierConfig {
  id: TournamentTierId;
  slug: '1.20' | '6.00' | '12.00';
  title: string;
  shortLabel: string;
  gameTitle: string;
  description: string;
  entryCents: number;
  baseStakeCents: number;
  platformFeeCents: number;
  referralRewardCents: number;
  prizePoolCents: number;
  maxPlayers: number;
  prizeByRankCents: readonly number[]; // length 10 (index 0 = rank 1)
  prizeSlots: readonly TournamentPrizeSlot[];
  accentColor: string;
  lightAccentColor: string;
  enabled: boolean;
  durationHours: number;
  extensionEnabled: boolean;
  extensionThresholdPercent: number;
  extensionDurationHours: number;
  maxTotalDurationHours: number;
}

export interface TournamentRoomTermsSnapshot {
  title: string;
  entryCents: number;
  baseStakeCents: number;
  platformFeeCents: number;
  referralRewardCents: number;
  prizePoolCents: number;
  maxPlayers: number;
  prizeByRankCents: readonly number[];
  prizeSlots: readonly TournamentPrizeSlot[];
  durationHours: number;
  extensionEnabled: boolean;
  extensionThresholdPlayers: number;
  extensionDurationHours: number;
  maxTotalDurationHours: number;
}

export const TOURNAMENT_TIERS: Record<TournamentTierId, TournamentTierConfig> = {
  tier_1_20: {
    id: 'tier_1_20',
    slug: '1.20',
    title: "Santa's Frosty Dash",
    shortLabel: 'Frosty Dash',
    gameTitle: 'Cup & Boo',
    description:
      'Christmas 100-player Cup & Boo skill bracket. Highest verified score takes the top holiday prize pool.',
    entryCents: 120, // 1.20 GRAM
    baseStakeCents: 100, // 1.00 GRAM
    platformFeeCents: 20, // 0.20 GRAM
    referralRewardCents: 10, // 0.10 GRAM (50% of fee, only on completion)
    prizePoolCents: 10000, // 100.00 GRAM
    maxPlayers: MAX_TOURNAMENT_PLAYERS,
    prizeByRankCents: [3000, 2000, 1500, 500, 500, 500, 500, 500, 500, 500],
    prizeSlots: [
      { rankStart: 1, rankEnd: 1, label: '1st Place', amountCents: 3000 },
      { rankStart: 2, rankEnd: 2, label: '2nd Place', amountCents: 2000 },
      { rankStart: 3, rankEnd: 3, label: '3rd Place', amountCents: 1500 },
      { rankStart: 4, rankEnd: 10, label: '4th – 10th', amountCents: 500 },
    ],
    accentColor: '#0ea5e9', // Unified Arena Blue
    lightAccentColor: '#0284c7',
    enabled: true,
    durationHours: 72,
    extensionEnabled: true,
    extensionThresholdPercent: 50,
    extensionDurationHours: 72,
    maxTotalDurationHours: 144,
  },
  tier_6_00: {
    id: 'tier_6_00',
    slug: '6.00',
    title: "Rudolph's Blizzard",
    shortLabel: 'Blizzard',
    gameTitle: 'Cup & Boo',
    description:
      'High-stakes Christmas Cup & Boo championship room. One official record per entry with massive top-10 holiday payouts.',
    entryCents: 600, // 6.00 GRAM
    baseStakeCents: 500, // 5.00 GRAM
    platformFeeCents: 100, // 1.00 GRAM
    referralRewardCents: 50, // 0.50 GRAM (50% of fee, only on completion)
    prizePoolCents: 50000, // 500.00 GRAM
    maxPlayers: MAX_TOURNAMENT_PLAYERS,
    prizeByRankCents: [15000, 10000, 7500, 2500, 2500, 2500, 2500, 2500, 2500, 2500],
    prizeSlots: [
      { rankStart: 1, rankEnd: 1, label: '1st Place', amountCents: 15000 },
      { rankStart: 2, rankEnd: 2, label: '2nd Place', amountCents: 10000 },
      { rankStart: 3, rankEnd: 3, label: '3rd Place', amountCents: 7500 },
      { rankStart: 4, rankEnd: 10, label: '4th – 10th', amountCents: 2500 },
    ],
    accentColor: '#0ea5e9', // Unified Arena Blue
    lightAccentColor: '#0284c7',
    enabled: true,
    durationHours: 72,
    extensionEnabled: true,
    extensionThresholdPercent: 50,
    extensionDurationHours: 72,
    maxTotalDurationHours: 144,
  },
  tier_12_00: {
    id: 'tier_12_00',
    slug: '12.00',
    title: 'North Pole Mega Cup',
    shortLabel: 'Mega Cup',
    gameTitle: 'Cup & Boo',
    description:
      'Ultimate elite 100-player Cup & Boo Christmas showdown. High-tier entry with boosted referrer reward and top-10 holiday prize pool.',
    entryCents: 1200, // 12.00 GRAM
    baseStakeCents: 1000, // 10.00 GRAM
    platformFeeCents: 200, // 2.00 GRAM
    referralRewardCents: 100, // 1.00 GRAM (50% of fee, only on completion)
    prizePoolCents: 100000, // 1,000.00 GRAM
    maxPlayers: MAX_TOURNAMENT_PLAYERS,
    prizeByRankCents: [30000, 20000, 15000, 5000, 5000, 5000, 5000, 5000, 5000, 5000],
    prizeSlots: [
      { rankStart: 1, rankEnd: 1, label: '1st Place', amountCents: 30000 },
      { rankStart: 2, rankEnd: 2, label: '2nd Place', amountCents: 20000 },
      { rankStart: 3, rankEnd: 3, label: '3rd Place', amountCents: 15000 },
      { rankStart: 4, rankEnd: 10, label: '4th – 10th', amountCents: 5000 },
    ],
    accentColor: '#0ea5e9', // Unified Arena Blue
    lightAccentColor: '#0284c7',
    enabled: true,
    durationHours: 72,
    extensionEnabled: true,
    extensionThresholdPercent: 50,
    extensionDurationHours: 72,
    maxTotalDurationHours: 144,
  },
};

export const TOURNAMENT_TIER_LIST: readonly TournamentTierConfig[] = [
  TOURNAMENT_TIERS.tier_1_20,
  TOURNAMENT_TIERS.tier_6_00,
  TOURNAMENT_TIERS.tier_12_00,
];

export function createRoomTermsSnapshot(tier: TournamentTierConfig): TournamentRoomTermsSnapshot {
  const extensionThresholdPlayers = Math.max(
    1,
    Math.ceil((tier.maxPlayers * Math.max(1, Math.min(100, tier.extensionThresholdPercent))) / 100)
  );
  return {
    title: tier.title,
    entryCents: tier.entryCents,
    baseStakeCents: tier.baseStakeCents,
    platformFeeCents: tier.platformFeeCents,
    referralRewardCents: tier.referralRewardCents,
    prizePoolCents: tier.prizePoolCents,
    maxPlayers: tier.maxPlayers,
    prizeByRankCents: [...tier.prizeByRankCents],
    prizeSlots: tier.prizeSlots.map((slot) => ({ ...slot })),
    durationHours: tier.durationHours,
    extensionEnabled: tier.extensionEnabled,
    extensionThresholdPlayers,
    extensionDurationHours: tier.extensionDurationHours,
    maxTotalDurationHours: tier.maxTotalDurationHours,
  };
}

export function resolveTier(input: string): TournamentTierConfig | null {
  const clean = (input || '').trim().toLowerCase();
  if (clean === 'tier_1_20' || clean === '1.20' || clean === '1.2' || clean === '1') {
    return TOURNAMENT_TIERS.tier_1_20;
  }
  if (clean === 'tier_6_00' || clean === '6.00' || clean === '6' || clean === '5') {
    return TOURNAMENT_TIERS.tier_6_00;
  }
  if (clean === 'tier_12_00' || clean === '12.00' || clean === '12' || clean === '10') {
    return TOURNAMENT_TIERS.tier_12_00;
  }
  return null;
}

export function centsToGramString(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(Math.round(cents));
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, '0');
  return `${sign}${whole}.${frac}`;
}

export function gramToCents(gram: number | string): number {
  const str = typeof gram === 'string' ? gram.trim() : gram.toFixed(2);
  if (!/^-?\d+(\.\d+)?$/.test(str)) return 0;
  const neg = str.startsWith('-');
  const unsigned = neg ? str.slice(1) : str;
  const [wPart, fPart = ''] = unsigned.split('.');
  const padded = (fPart + '000').slice(0, 3);
  const baseCents = parseInt(wPart, 10) * 100 + parseInt(padded.slice(0, 2), 10);
  const roundUp = parseInt(padded[2], 10) >= 5 ? 1 : 0;
  const total = baseCents + roundUp;
  return neg ? -total : total;
}

export function centsToNanoGram(cents: number): bigint {
  return BigInt(Math.round(cents)) * NANO_GRAM_PER_CENT;
}

export function getPrizeForRankCents(
  tier: Pick<TournamentTierConfig, 'prizeByRankCents'>,
  rank: number
): number {
  if (!Number.isInteger(rank) || rank < 1 || rank > tier.prizeByRankCents.length) {
    return 0;
  }
  return tier.prizeByRankCents[rank - 1];
}

export interface TournamentParticipant {
  address: string;
  displayTag: string;
  joinedAt: number;
  referrerAddress: string | null;
  entryIdempotencyKey: string;
  score: number | null; // points (higher is better)
  level?: number | null; // last completed level
  durationMs: number | null; // tie-breaker (lower is better, raw ms)
  submittedAt: number | null;
  disconnectCount?: number;
  suspicious?: boolean;
  suspiciousReason?: string;
  rank: number | null;
  prizeCents: number;
  prizeClaimed?: boolean;
  prizeClaimedAt?: number | null;
  referralEarnedCents?: number;
  referralPaidCents: number;
  referralClaimed?: boolean;
  referralClaimedAt?: number | null;
}

export interface HeldPrizeReview {
  address: string;
  rank: number;
  amountCents: number;
  reason: string;
}

export interface TournamentRoom {
  id: string;
  roomNumber: number;
  name: string;
  tierId: TournamentTierId;
  status: TournamentRoomStatus;
  maxPlayers: number;
  createdAt: number;
  expiresAt: number;
  extendedOnce: boolean;
  extensionCount?: number;
  settledAt: number | null;
  participants: TournamentParticipant[];
  platformNetRevenueCents: number;
  totalReferralPaidCents: number;
  totalPrizePaidCents: number;
  totalRefundedCents: number;
  heldPrizeReviews?: HeldPrizeReview[];
  termsSnapshot?: TournamentRoomTermsSnapshot;
  iconFile?: string;
}

export function maskWalletTag(address: string): string {
  const clean = (address || '').trim();
  if (clean.length <= 8) return clean.toUpperCase() || 'PLAYER';
  return `${clean.slice(0, 4).toUpperCase()}...${clean.slice(-4).toUpperCase()}`;
}

export function findEligibleOpenRoom(
  rooms: readonly TournamentRoom[],
  tierId: TournamentTierId,
  playerAddress: string,
  nowMs: number
): TournamentRoom | null {
  const norm = playerAddress.trim().toLowerCase();
  const eligible = rooms
    .filter((room) => {
      if (room.tierId !== tierId) return false;
      if (room.status !== 'active') return false;
      if (room.expiresAt <= nowMs) return false;
      if (room.participants.length >= room.maxPlayers) return false;
      const alreadyInRoom = room.participants.some(
        (p) => p.address.trim().toLowerCase() === norm
      );
      return !alreadyInRoom;
    })
    .sort((a, b) => a.createdAt - b.createdAt || a.roomNumber - b.roomNumber);

  return eligible[0] || null;
}

export function canPlayerReenterTier(
  rooms: readonly TournamentRoom[],
  tierId: TournamentTierId,
  playerAddress: string
): { allowed: boolean; unplayedRoomId: string | null } {
  const norm = playerAddress.trim().toLowerCase();
  const activeUnplayed = rooms.find(
    (room) =>
      room.tierId === tierId &&
      room.status === 'active' &&
      room.participants.some(
        (p) => p.address.trim().toLowerCase() === norm && p.submittedAt === null
      )
  );
  if (activeUnplayed) {
    return { allowed: false, unplayedRoomId: activeUnplayed.id };
  }
  return { allowed: true, unplayedRoomId: null };
}

export type ExpiryAction = 'none' | 'extend' | 'refund';

export function evaluateRoomExpiry(room: TournamentRoom, nowMs: number): ExpiryAction {
  if (room.status !== 'active') return 'none';
  if (nowMs < room.expiresAt || room.participants.length >= room.maxPlayers) return 'none';
  const snapshot = room.termsSnapshot;
  const extensionEnabled = snapshot ? snapshot.extensionEnabled : true;
  const thresholdPlayers = snapshot ? snapshot.extensionThresholdPlayers : EXTENSION_THRESHOLD_PLAYERS;
  const maxTotalMs = snapshot ? snapshot.maxTotalDurationHours * 3600 * 1000 : MAX_TOTAL_EXPIRY_MS;

  if (
    extensionEnabled &&
    !room.extendedOnce &&
    room.participants.length >= thresholdPlayers &&
    room.expiresAt - room.createdAt < maxTotalMs
  ) {
    return 'extend';
  }
  return 'refund';
}

export function getRankingTimeCentis(durationMs: number | null | undefined): number {
  if (durationMs === null || durationMs === undefined || !Number.isFinite(durationMs)) {
    return Number.MAX_SAFE_INTEGER;
  }
  return Math.floor(Math.max(0, durationMs) / 10);
}

export function formatRankingTime(durationMs: number | null | undefined, decimalPlaces: 0 | 1 | 2 = 0): string {
  if (durationMs === null || durationMs === undefined || !Number.isFinite(durationMs)) {
    return '—';
  }
  const safeMs = Math.max(0, durationMs);
  if (decimalPlaces === 0) {
    return `${Math.floor(safeMs / 1000)}s`;
  }
  if (decimalPlaces === 1) {
    return `${(Math.floor(safeMs / 100) / 10).toFixed(1)}s`;
  }
  return `${(Math.floor(safeMs / 10) / 100).toFixed(2)}s`;
}

export function rankParticipants(
  participants: readonly TournamentParticipant[]
): TournamentParticipant[] {
  const submitted = participants
    .filter((p) => p.submittedAt !== null && p.score !== null)
    .slice()
    .sort((a, b) => {
      const scoreDiff = (b.score ?? 0) - (a.score ?? 0);
      if (scoreDiff !== 0) return scoreDiff;
      const centisDiff = getRankingTimeCentis(a.durationMs) - getRankingTimeCentis(b.durationMs);
      if (centisDiff !== 0) return centisDiff;
      const subDiff = (a.submittedAt ?? Number.MAX_SAFE_INTEGER) - (b.submittedAt ?? Number.MAX_SAFE_INTEGER);
      if (subDiff !== 0) return subDiff;
      return a.address.toLowerCase().localeCompare(b.address.toLowerCase());
    });

  const pending = participants
    .filter((p) => p.submittedAt === null || p.score === null)
    .slice()
    .sort((a, b) => a.joinedAt - b.joinedAt);

  // Standard competition ranking (1, 1, 3, ...) comparing score + max 2-decimal time
  const rankedSubmitted: TournamentParticipant[] = [];
  for (let i = 0; i < submitted.length; i++) {
    const curr = submitted[i];
    if (i === 0) {
      rankedSubmitted.push({ ...curr, rank: 1 });
    } else {
      const prev = submitted[i - 1];
      const sameScore = (curr.score ?? 0) === (prev.score ?? 0);
      const sameTime = getRankingTimeCentis(curr.durationMs) === getRankingTimeCentis(prev.durationMs);
      const rank = sameScore && sameTime ? rankedSubmitted[i - 1].rank : i + 1;
      rankedSubmitted.push({ ...curr, rank });
    }
  }

  const rankedPending = pending.map((p) => ({ ...p, rank: null }));
  return [...rankedSubmitted, ...rankedPending];
}

export function computeSharedPrizeMapCents(
  ranked: readonly TournamentParticipant[],
  tier: Pick<TournamentTierConfig, 'prizeByRankCents'>
): Map<string, number> {
  const prizes = new Map<string, number>();
  const submitted = ranked.filter((p) => p.rank !== null && p.submittedAt !== null);

  let i = 0;
  while (i < submitted.length) {
    const groupRank = submitted[i].rank!;
    let j = i;
    while (j < submitted.length && submitted[j].rank === groupRank) {
      j++;
    }
    const group = submitted.slice(i, j);
    let combinedPoolCents = 0;
    for (let slotRank = groupRank; slotRank < groupRank + group.length; slotRank++) {
      combinedPoolCents += getPrizeForRankCents(tier, slotRank);
    }

    if (combinedPoolCents > 0 && group.length > 0) {
      const baseShare = Math.floor(combinedPoolCents / group.length);
      const remainder = combinedPoolCents - baseShare * group.length;
      group.forEach((p, idx) => {
        const share = baseShare + (idx < remainder ? 1 : 0);
        if (share > 0) {
          prizes.set(p.address.trim().toLowerCase(), share);
        }
      });
    }
    i = j;
  }

  return prizes;
}

export interface SettlementPlan {
  prizePayouts: Array<{ address: string; rank: number; amountCents: number; idempotencyKey: string }>;
  heldPrizeReviews: HeldPrizeReview[];
  referralPayouts: Array<{
    referrerAddress: string;
    referredAddress: string;
    amountCents: number;
    idempotencyKey: string;
  }>;
  platformNetRevenueCents: number;
  totalPrizePaidCents: number;
  totalReferralPaidCents: number;
}

export function buildCompletionSettlementPlan(room: TournamentRoom): SettlementPlan {
  const tier = room.termsSnapshot ?? TOURNAMENT_TIERS[room.tierId];
  const ranked = rankParticipants(room.participants);
  const prizeMap = computeSharedPrizeMapCents(ranked, tier);

  const prizePayouts: SettlementPlan['prizePayouts'] = [];
  const heldPrizeReviews: HeldPrizeReview[] = [];
  const referralPayouts: SettlementPlan['referralPayouts'] = [];
  let totalPrizePaidCents = 0;
  let totalReferralPaidCents = 0;
  let platformNetRevenueCents = 0;

  for (const participant of ranked) {
    const key = participant.address.trim().toLowerCase();
    const prizeCents = participant.rank !== null ? (prizeMap.get(key) ?? 0) : 0;

    if (prizeCents > 0 && participant.rank !== null) {
      if (participant.suspicious) {
        heldPrizeReviews.push({
          address: participant.address,
          rank: participant.rank,
          amountCents: prizeCents,
          reason: participant.suspiciousReason || 'Flagged for anti-cheat review',
        });
      } else {
        totalPrizePaidCents += prizeCents;
        prizePayouts.push({
          address: participant.address,
          rank: participant.rank,
          amountCents: prizeCents,
          idempotencyKey: `tourney:${room.id}:prize:${key}`,
        });
      }
    }

    const validReferrer =
      participant.referrerAddress &&
      participant.referrerAddress.trim().toLowerCase() !== key
        ? participant.referrerAddress.trim()
        : null;

    if (validReferrer) {
      totalReferralPaidCents += tier.referralRewardCents;
      platformNetRevenueCents += tier.platformFeeCents - tier.referralRewardCents;
      referralPayouts.push({
        referrerAddress: validReferrer,
        referredAddress: participant.address,
        amountCents: tier.referralRewardCents,
        idempotencyKey: `tourney:${room.id}:ref:${key}`,
      });
    } else {
      platformNetRevenueCents += tier.platformFeeCents;
    }
  }

  return {
    prizePayouts,
    heldPrizeReviews,
    referralPayouts,
    platformNetRevenueCents,
    totalPrizePaidCents,
    totalReferralPaidCents,
  };
}

export interface RefundPlanItem {
  address: string;
  amountCents: number;
  idempotencyKey: string;
}

export function buildRefundPlan(room: TournamentRoom): RefundPlanItem[] {
  const tier = room.termsSnapshot ?? TOURNAMENT_TIERS[room.tierId];
  return room.participants.map((participant) => ({
    address: participant.address,
    amountCents: tier.entryCents, // 100% refund including platform fee, zero referral reward
    idempotencyKey: `tourney:${room.id}:refund:${participant.address.toLowerCase()}`,
  }));
}

export interface LeaderboardRowDTO {
  position: number | null;
  isSharedRank: boolean;
  displayTag: string;
  isSelf: boolean;
  submitted: boolean;
  score: number | null; // null if masked for other players while active
  level: number | null;
  scoreMasked: boolean;
  durationMs: number | null;
  rankingTimeCentis: number | null;
  prizeCents: number;
  prizeClaimed?: boolean;
  prizeClaimable?: boolean;
  suspicious: boolean;
}

export function projectLeaderboard(
  room: TournamentRoom,
  viewerAddress: string | null
): LeaderboardRowDTO[] {
  const normViewer = (viewerAddress || '').trim().toLowerCase();
  const tier = room.termsSnapshot ?? TOURNAMENT_TIERS[room.tierId];
  const ranked = rankParticipants(room.participants);
  const projectedPrizes = computeSharedPrizeMapCents(ranked, tier);
  const revealAll = room.status === 'completed';

  const rankCounts = new Map<number, number>();
  for (const p of ranked) {
    if (p.rank !== null) {
      rankCounts.set(p.rank, (rankCounts.get(p.rank) ?? 0) + 1);
    }
  }

  const visibleOrder = revealAll ? ranked : [...ranked].sort((a,b) => a.joinedAt-b.joinedAt || a.address.localeCompare(b.address));
  return visibleOrder.map((p) => {
    const key = p.address.trim().toLowerCase();
    const isSelf = normViewer.length > 0 && key === normViewer;
    const submitted = p.submittedAt !== null && p.score !== null;
    const canSeeScore = revealAll || isSelf;
    const projectedPrizeCents =
      p.rank !== null && room.status !== 'refunded'
        ? (projectedPrizes.get(key) ?? 0)
        : 0;
    const isSharedRank = p.rank !== null && (rankCounts.get(p.rank) ?? 0) > 1;

    return {
      position: revealAll ? p.rank : null,
      isSharedRank: revealAll ? isSharedRank : false,
      displayTag: isSelf ? `${p.displayTag} (YOU)` : p.displayTag,
      isSelf,
      submitted,
      score: canSeeScore && submitted ? p.score : null,
      level: canSeeScore && submitted ? (p.level ?? null) : null,
      scoreMasked: !canSeeScore && submitted,
      durationMs: canSeeScore && submitted ? p.durationMs : null,
      rankingTimeCentis: canSeeScore && submitted ? getRankingTimeCentis(p.durationMs) : null,
      prizeCents: room.status === 'completed' ? p.prizeCents : 0,
      prizeClaimed: Boolean(p.prizeClaimed),
      prizeClaimable:
        room.status === 'completed' &&
        p.prizeCents > 0 &&
        !p.suspicious &&
        !p.prizeClaimed,
      suspicious: Boolean(p.suspicious),
    };
  });
}

export interface TournamentRuleSection {
  number: number;
  title: string;
  body: string;
}

export const TOURNAMENT_RULES_SECTIONS: readonly TournamentRuleSection[] = [
  {
    number: 1,
    title: 'Eligibility',
    body: 'By entering any Dream Arena tournament, you confirm that you are eligible to participate under the laws of your jurisdiction and that you are using your own authorized wallet and account.',
  },
  {
    number: 2,
    title: 'Skill-Based Competition',
    body: 'All Dream Arena tournaments are purely skill-based competitions. Final rankings are determined solely by verified gameplay performance (score points, with completion time as the tie-breaker).',
  },
  {
    number: 3,
    title: 'Tournament Entry & Fees',
    body: 'Each tournament room accommodates 100 unique participants. Tier 1 entry is 1.20 GRAM (1.00 GRAM prize pool contribution + 0.20 GRAM Dream Arena fee). Tier 2 entry is 6.00 GRAM (5.00 GRAM prize pool contribution + 1.00 GRAM Dream Arena fee). Tier 3 entry is 12.00 GRAM (10.00 GRAM prize pool contribution + 2.00 GRAM Dream Arena fee). Entries are deducted atomically upon confirmation.',
  },
  {
    number: 4,
    title: 'Single Attempt, Practice & Re-Entry',
    body: 'You receive one recorded official attempt per room entry (subject to the Disconnection Policy in Section 15). Before your official attempt, you may play up to 3 free practice rounds inside the game screen or skip straight to the official game. Once your official record is finalized, you may immediately join another eligible open room of the same tier.',
  },
  {
    number: 5,
    title: 'Score Visibility',
    body: 'To preserve competitive fairness, other participants’ scores remain hidden and blurred while a tournament room is Active. You may always view your own recorded score. Ranks remain hidden until completion. Full leaderboard scores are revealed once the room status changes to Completed.',
  },
  {
    number: 6,
    title: 'Tournament Completion & Payouts',
    body: 'A tournament room completes and settles only after all 100 unique participants submit valid records. Higher score ranks first; ties are broken by lower total game time in whole seconds, then 1 decimal, then up to 2 decimal places. Players still tied share the same rank and split the combined prizes for those positions equally. Tier 1 pays 100 GRAM, Tier 2 pays 500 GRAM, and Tier 3 pays 1,000 GRAM across Ranks 1–10. All settlements are atomic and idempotent.',
  },
  {
    number: 7,
    title: 'Room Extension & Refund Policy',
    body: 'Each tournament room requires 100 participants to proceed to completion. If a room reaches 50 to 99 participants when its initial 72-hour deadline expires, the room will be automatically extended once for an additional 72 hours (for a total maximum duration of 144 hours). If a room has fewer than 50 participants at the end of the initial 72-hour period, the tournament will be canceled and all participants will receive a full (100%) refund of their entry fee, with no platform fees, prizes, or referral rewards applied. If a room is extended and still has fewer than 100 participants at the end of the extended 72-hour period, the tournament will be canceled and all participants will receive a full (100%) refund of their entry fee, with no deductions or payouts.',
  },
  {
    number: 8,
    title: 'Fair Play & Anti-Cheat',
    body: 'Bots, automation scripts, multi-accounting within the same room, score tampering, or exploiting technical bugs are strictly prohibited. Violating entries will be held from payout review or disqualified, and accounts may be permanently suspended.',
  },
  {
    number: 9,
    title: 'Deposits & Withdrawals',
    body: 'On-chain deposits and withdrawals are processed over the TON network using segregated verification and payout pipelines. Always double-check wallet addresses and network memos before sending funds.',
  },
  {
    number: 10,
    title: 'Referral & Partnership Rewards',
    body: 'Tournament referral rewards (0.10 GRAM for 1.20 GRAM entries, 0.50 GRAM for 6.00 GRAM entries, 1.00 GRAM for 12.00 GRAM entries) are credited only after the referred player’s tournament room completes and settles. Cancelled or refunded rooms generate zero referral rewards. Self-referrals and duplicate payouts are blocked.',
  },
  {
    number: 11,
    title: 'Responsible Play',
    body: 'Only compete with amounts you can afford to lose. Take breaks as needed and never treat skill competitions as guaranteed income.',
  },
  {
    number: 12,
    title: 'Technical Issues',
    body: 'If a verified server-side outage corrupts a room or record submission, Dream Arena reserves the right to cancel the affected room and issue full entry refunds based on immutable ledger audit logs.',
  },
  {
    number: 13,
    title: 'Privacy & Security',
    body: 'Wallet addresses are masked publicly in tournament leaderboards. Private keys, signing secrets, and internal API credentials are never requested by the interface or exposed to clients.',
  },
  {
    number: 14,
    title: 'Support, Disputes & Rule Changes',
    body: 'Disputes must be submitted through official Dream Arena support with your Room ID and timestamp. Dream Arena may update these rules for future rooms; confirmed entries remain governed by the rules in effect when joined.',
  },
  {
    number: 15,
    title: 'Terms & Conditions — Disconnection Policy',
    body: 'Each player is allowed one free retry per tournament room if their official game session is interrupted due to a disconnection (such as losing internet connection, closing the app, refreshing the page, or leaving the game screen). On the first disconnection, the interrupted attempt will not be recorded, and the player may restart the game from Level 1 with zero score and zero elapsed time without paying an additional entry fee. If the player disconnects a second time during the retry attempt, the last valid score, completed level, and game time recorded before the disconnection will be automatically submitted as the player’s final tournament record, and no further retries will be granted. Practice mode disconnections do not affect this limit.',
  },
];
