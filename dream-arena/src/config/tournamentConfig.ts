import cardArt from '../assets/images/peekaboo_christmas_card_1798151617733.jpg';
import royalArt from '../assets/images/peekaboo_christmas_royal_1798151618368.jpg';
/**
 * Configurable Tournament & Currency Settings for Dream Arena.
 * All currency names, symbols, entry fees, prize splits, and policies live here
 * rather than being hardcoded inside UI components.
 *
 * All financial amounts use exact integer smallest units (nanounits, 10^9 = 1 Gram)
 * to eliminate floating-point rounding drift.
 */

export const NANO_MULTIPLIER = 1_000_000_000;

export const CURRENCY_CONFIG = {
  name: 'Gram',
  symbol: 'Gram',
  network: 'TON',
  decimals: 9,
  displayDecimals: 2,
} as const;

export const TOURNAMENT_POLICY = {
  capacity: 100,
  launchWindowDays: 40,
  // Fixed ISO reference date for the 40-day Christmas opening window preview
  launchWindowEndsAt: new Date(Date.now() + 40 * 24 * 60 * 60 * 1000).toISOString(),
  refundBeforeDeadline: false,
  refundAfterUnfilledDeadlinePercent: 100,
  officialAttemptsPerEntry: 1,
  incompleteRecordDeadlineHours: 24,
  incompleteRecordPolicy: 'Configurable · Unsubmitted attempts remain pending review before room finalization.',
  tieBreakerRule: {
    id: 'configurable_score_time_v1',
    status: 'configurable_pending_confirmation' as const,
    label: 'Primary: Highest Score · Secondary: Fastest Total Reaction Time · Tertiary: Earliest Valid Submission (Configurable prior to official launch)',
  },
  remainderSplit: {
    referralPoolPercent: 50,
    platformPercent: 50,
  },
  termsVersion: '2026-12-christmas-preview-v1',
  ageGateMinimum: 18,
  restrictedJurisdictionsNotice:
    'Skill-based competition eligibility depends on your local laws and age requirement (configurable). No unverified legal or licensing claim is implied in this preview.',
  previewMode: true,
} as const;

export type TournamentTierId = 'tier_1' | 'tier_5';

export interface PrizeRow {
  label: string;
  ranks: number[];
  amountNanoEach: number;
}

export interface TournamentTierConfig {
  id: TournamentTierId;
  shortLabel: string;
  title: string;
  gameName: string;
  entryFeeNano: number;
  prizePoolNano: number;
  totalCollectedNano: number;
  remainderNano: number;
  referralPoolNano: number;
  platformShareNano: number;
  referralRewardPerEntryNano: number;
  artworkSrc: string;
  artworkAlt: string;
  accentBg: string;
  accentText: string;
  prizes: PrizeRow[];
}

export const TOURNAMENT_TIERS: Record<TournamentTierId, TournamentTierConfig> = {
  tier_1: {
    id: 'tier_1',
    shortLabel: '1.20 Gram',
    title: 'Tournament 1',
    gameName: 'PEEKABOO',
    entryFeeNano: 1_200_000_000, // 1.20 Gram
    prizePoolNano: 100_000_000_000, // 100 Gram
    totalCollectedNano: 120_000_000_000, // 120 Gram (100 * 1.20)
    remainderNano: 20_000_000_000, // 20 Gram
    referralPoolNano: 10_000_000_000, // 50% of remainder = 10 Gram
    platformShareNano: 10_000_000_000, // 50% of remainder = 10 Gram
    referralRewardPerEntryNano: 100_000_000, // 0.10 Gram per eligible paid entry
    artworkSrc: cardArt,
    artworkAlt: 'Three cute pastel clay cups on snow with a golden Christmas bell underneath',
    accentBg: '#FFC9DE',
    accentText: '#9E2A5C',
    prizes: [
      { label: '1st Place', ranks: [1], amountNanoEach: 30_000_000_000 },
      { label: '2nd Place', ranks: [2], amountNanoEach: 20_000_000_000 },
      { label: '3rd Place', ranks: [3], amountNanoEach: 15_000_000_000 },
      { label: '4th–10th Place', ranks: [4, 5, 6, 7, 8, 9, 10], amountNanoEach: 5_000_000_000 },
    ],
  },
  tier_5: {
    id: 'tier_5',
    shortLabel: '6.00 Gram',
    title: 'Tournament 5',
    gameName: 'PEEKABOO',
    entryFeeNano: 6_000_000_000, // 6.00 Gram
    prizePoolNano: 500_000_000_000, // 500 Gram
    totalCollectedNano: 600_000_000_000, // 600 Gram (100 * 6.00)
    remainderNano: 100_000_000_000, // 100 Gram
    referralPoolNano: 50_000_000_000, // 50% of remainder = 50 Gram
    platformShareNano: 50_000_000_000, // 50% of remainder = 50 Gram
    referralRewardPerEntryNano: 500_000_000, // 0.50 Gram per eligible paid entry
    artworkSrc: royalArt,
    artworkAlt: 'Lavender and vanilla clay cups on snowy hills with a golden star ornament and snowman',
    accentBg: '#DCD1FF',
    accentText: '#49319E',
    prizes: [
      { label: '1st Place', ranks: [1], amountNanoEach: 150_000_000_000 },
      { label: '2nd Place', ranks: [2], amountNanoEach: 100_000_000_000 },
      { label: '3rd Place', ranks: [3], amountNanoEach: 75_000_000_000 },
      { label: '4th–10th Place', ranks: [4, 5, 6, 7, 8, 9, 10], amountNanoEach: 25_000_000_000 },
    ],
  },
};

/** Exact prize lookup for a rank (1..100) inside a tier. Returns integer nano units. */
export function getPrizeNanoForRank(tierId: TournamentTierId, rank: number): number {
  const tier = TOURNAMENT_TIERS[tierId];
  for (const row of tier.prizes) {
    if (row.ranks.includes(rank)) return row.amountNanoEach;
  }
  return 0;
}

/** Integer-safe conversion from user decimal string (e.g. "12.50") to nano units. */
export function parseAmountToNano(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+(\.\d{1,9})?$/.test(trimmed)) return null;
  const [wholePart, fracPart = ''] = trimmed.split('.');
  const paddedFrac = fracPart.padEnd(CURRENCY_CONFIG.decimals, '0');
  const total = Number(wholePart) * NANO_MULTIPLIER + Number(paddedFrac);
  if (!Number.isSafeInteger(total) || total < 0) return null;
  return total;
}

/** Integer-safe formatting of nano units into display string (without currency symbol). */
export function formatNanoValue(nano: number, decimals: number = CURRENCY_CONFIG.displayDecimals): string {
  const safeNano = Math.round(nano);
  const sign = safeNano < 0 ? '-' : '';
  const abs = Math.abs(safeNano);
  const whole = Math.floor(abs / NANO_MULTIPLIER);
  const fracRaw = Math.floor(abs % NANO_MULTIPLIER)
    .toString()
    .padStart(CURRENCY_CONFIG.decimals, '0');
  if (decimals <= 0) return `${sign}${whole.toLocaleString('en-US')}`;
  const frac = fracRaw.slice(0, decimals);
  return `${sign}${whole.toLocaleString('en-US')}.${frac}`;
}

/** Integer-safe formatting with configurable currency symbol. */
export function formatCurrency(nano: number, decimals: number = CURRENCY_CONFIG.displayDecimals): string {
  return `${formatNanoValue(nano, decimals)} ${CURRENCY_CONFIG.symbol}`;
}

/** Shortens a TON address safely for display. */
export function shortAddress(address: string | null): string {
  if (!address) return '';
  if (address.length <= 12) return address;
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

/** Computes remaining days/hours for a tournament deadline. */
export function formatRemainingTime(isoDate: string): string {
  const diffMs = new Date(isoDate).getTime() - Date.now();
  if (diffMs <= 0) return 'Window ended';
  const totalHours = Math.floor(diffMs / (1000 * 60 * 60));
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  if (days >= 1) return `${days}d ${hours}h left`;
  const mins = Math.max(1, Math.floor((diffMs / (1000 * 60)) % 60));
  return `${hours}h ${mins}m left`;
}

/** Shared poster asset attached by user */
export const CHRISTMAS_POSTER_SRC = `${import.meta.env.BASE_URL}assets/aistudio/file_000000000184821091404c3fe2b319b0_22d148e4.png`;
