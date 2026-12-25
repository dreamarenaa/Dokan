import { withdrawalQuote } from '../../server/arenaPolicy';
import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  CURRENCY_CONFIG,
  TOURNAMENT_POLICY,
  TOURNAMENT_TIERS,
  TournamentTierId,
  formatCurrency,
  getPrizeNanoForRank,
} from '../config/tournamentConfig';

export type TournamentStatus = 'pending' | 'active' | 'completed' | 'cancelled' | 'refunded';
export type SubmissionStatus = 'not_started' | 'pending_submission' | 'submitted' | 'verified';
export type TxKind = 'deposit' | 'withdraw' | 'entry' | 'prize' | 'refund' | 'referral';
export type TxStatus = 'completed' | 'pending' | 'refunded';
export type ReferralAccountType = 'standard' | 'partner';

export interface LeaderboardEntry {
  playerId: string;
  playerName: string;
  score: number;
  reactionMs: number;
  rank: number;
  prizeNano: number;
  isCurrentUser?: boolean;
  verified: boolean;
  payoutStatus: 'pending' | 'credited' | 'none';
}

export interface TournamentRoom {
  id: string;
  roomCode: string;
  tierId: TournamentTierId;
  title: string;
  status: TournamentStatus;
  filledCount: number;
  capacity: number;
  deadlineAt: string;
  leaderboardRevealed: boolean;
  incompleteRecordsCount: number;
  userJoined: boolean;
  userAttemptId: string | null;
  userSubmissionStatus: SubmissionStatus;
  userScore: number | null;
  userReactionMs: number | null;
  userFinalRank: number | null;
  userPrizeNano: number;
  userPayoutStatus: 'none' | 'pending' | 'credited' | 'refunded';
  acceptedTermsVersion: string | null;
  rankings: LeaderboardEntry[];
}

export interface WalletTransaction {
  id: string;
  kind: TxKind;
  title: string;
  amountNano: number; // positive credit, negative debit
  status: TxStatus;
  createdAt: string;
  reference: string;
}

export interface ReferralActivityItem {
  id: string;
  inviteeLabel: string;
  roomCode: string;
  tierId: TournamentTierId;
  rewardNano: number;
  status: 'pending_finalization' | 'settled';
  createdAt: string;
}

export interface PendingOfflineAttempt {
  tournamentId: string;
  attemptId: string;
  score: number;
  reactionMs: number;
  roundsCleared: number;
  savedAt: string;
  note: string;
}

interface DemoState {
  walletConnected: boolean;
  walletAddress: string;
  balanceNano: number;
  isOfflineSimulated: boolean;
  tournaments: TournamentRoom[];
  transactions: WalletTransaction[];
  pendingAttempts: Record<string, PendingOfflineAttempt>;
  referralAccountType: ReferralAccountType;
  referralCode: string;
  totalInvited: number;
  eligibleEntries: number;
  referralActivity: ReferralActivityItem[];
}

const STORAGE_KEY = 'dream_arena_christmas_demo_v1';
const DEMO_WALLET_ADDRESS = 'UQDemo7X9kChristmasPreview42mPa89sQ';

function generateSeededRankings(
  tierId: TournamentTierId,
  userScore: number,
  userReactionMs: number,
  userId: string,
  roomSeed: number,
  isCompleted: boolean
): LeaderboardEntry[] {
  const sampleNames = [
    'SnowFox', 'MintLeaf', 'PolarStar', 'CocoaBean', 'FrostBell',
    'PineCone', 'SugarPlum', 'CloudPuff', 'BerryPop', 'Lantern',
    'JingleJoy', 'MuffinTop', 'IcePetal', 'CookieJar', 'VelvetSky',
    'Twinkle', 'Marshmallow', 'Cupcake', 'SkatingOwl', 'SleighBell',
  ];

  const entries: Omit<LeaderboardEntry, 'rank' | 'prizeNano'>[] = [
    {
      playerId: userId,
      playerName: 'You',
      score: userScore,
      reactionMs: userReactionMs,
      isCurrentUser: true,
      verified: isCompleted,
      payoutStatus: isCompleted ? 'credited' : 'pending',
    },
  ];

  for (let i = 0; i < 19; i++) {
    const scoreBase = 14 - Math.floor(i * 0.55) + ((roomSeed + i * 3) % 4);
    const clampedScore = Math.max(2, scoreBase);
    const reaction = 540 + i * 42 + ((roomSeed * 17 + i * 29) % 130);
    entries.push({
      playerId: `demo_p_${roomSeed}_${i}`,
      playerName: `${sampleNames[i % sampleNames.length]}#${100 + ((roomSeed * 13 + i * 7) % 899)}`,
      score: clampedScore,
      reactionMs: reaction,
      verified: isCompleted,
      payoutStatus: isCompleted ? 'pending' : 'pending',
    });
  }

  entries.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.reactionMs - b.reactionMs;
  });

  return entries.map((item, idx) => {
    const rank = idx + 1;
    const prizeNano = getPrizeNanoForRank(tierId, rank);
    return {
      ...item,
      rank,
      prizeNano,
      payoutStatus: isCompleted ? (prizeNano > 0 ? 'credited' : 'none') : 'pending',
    };
  });
}

function buildInitialDemoState(): DemoState {
  const now = Date.now();
  const days = (d: number) => new Date(now + d * 24 * 60 * 60 * 1000).toISOString();
  const hoursAgo = (h: number) => new Date(now - h * 60 * 60 * 1000).toISOString();

  const completedTier1Rankings = generateSeededRankings('tier_1', 15, 610, 'self', 11, true);
  const completedUserRow1 = completedTier1Rankings.find((r) => r.isCurrentUser)!;

  const activeTier1Rankings = generateSeededRankings('tier_1', 11, 790, 'self', 23, false);
  const activeUserRow1 = activeTier1Rankings.find((r) => r.isCurrentUser)!;

  const completedTier5Rankings = generateSeededRankings('tier_5', 13, 680, 'self', 41, true);
  const completedUserRow5 = completedTier5Rankings.find((r) => r.isCurrentUser)!;

  const tournaments: TournamentRoom[] = [
    {
      id: 'xmas-1g-101',
      roomCode: 'XMAS-1G-101',
      tierId: 'tier_1',
      title: 'Snowflake Cup #101',
      status: 'active',
      filledCount: 68,
      capacity: TOURNAMENT_POLICY.capacity,
      deadlineAt: days(34),
      leaderboardRevealed: false,
      incompleteRecordsCount: 4,
      userJoined: false,
      userAttemptId: null,
      userSubmissionStatus: 'not_started',
      userScore: null,
      userReactionMs: null,
      userFinalRank: null,
      userPrizeNano: 0,
      userPayoutStatus: 'none',
      acceptedTermsVersion: null,
      rankings: generateSeededRankings('tier_1', 9, 860, 'preview_other', 101, false).map((r) => ({
        ...r,
        isCurrentUser: false,
      })),
    },
    {
      id: 'xmas-1g-098',
      roomCode: 'XMAS-1G-098',
      tierId: 'tier_1',
      title: 'Frost Bell Room #098',
      status: 'active',
      filledCount: 91,
      capacity: TOURNAMENT_POLICY.capacity,
      deadlineAt: days(29),
      leaderboardRevealed: false,
      incompleteRecordsCount: 2,
      userJoined: true,
      userAttemptId: 'ATT-098-DEMO-8F2K',
      userSubmissionStatus: 'submitted',
      userScore: activeUserRow1.score,
      userReactionMs: activeUserRow1.reactionMs,
      userFinalRank: null,
      userPrizeNano: 0,
      userPayoutStatus: 'pending',
      acceptedTermsVersion: TOURNAMENT_POLICY.termsVersion,
      rankings: activeTier1Rankings,
    },
    {
      id: 'xmas-1g-094',
      roomCode: 'XMAS-1G-094',
      tierId: 'tier_1',
      title: 'Candy Cane Sprint #094',
      status: 'pending',
      filledCount: 100,
      capacity: TOURNAMENT_POLICY.capacity,
      deadlineAt: days(1),
      leaderboardRevealed: false,
      incompleteRecordsCount: 3,
      userJoined: true,
      userAttemptId: 'ATT-094-DEMO-3Q9M',
      userSubmissionStatus: 'pending_submission',
      userScore: 10,
      userReactionMs: 740,
      userFinalRank: null,
      userPrizeNano: 0,
      userPayoutStatus: 'pending',
      acceptedTermsVersion: TOURNAMENT_POLICY.termsVersion,
      rankings: generateSeededRankings('tier_1', 10, 740, 'self', 94, false),
    },
    {
      id: 'xmas-1g-087',
      roomCode: 'XMAS-1G-087',
      tierId: 'tier_1',
      title: 'Cocoa Star Cup #087',
      status: 'completed',
      filledCount: 100,
      capacity: TOURNAMENT_POLICY.capacity,
      deadlineAt: hoursAgo(18),
      leaderboardRevealed: true,
      incompleteRecordsCount: 0,
      userJoined: true,
      userAttemptId: 'ATT-087-DEMO-9P4L',
      userSubmissionStatus: 'verified',
      userScore: completedUserRow1.score,
      userReactionMs: completedUserRow1.reactionMs,
      userFinalRank: completedUserRow1.rank,
      userPrizeNano: completedUserRow1.prizeNano,
      userPayoutStatus: completedUserRow1.prizeNano > 0 ? 'credited' : 'none',
      acceptedTermsVersion: TOURNAMENT_POLICY.termsVersion,
      rankings: completedTier1Rankings,
    },
    {
      id: 'xmas-1g-072',
      roomCode: 'XMAS-1G-072',
      tierId: 'tier_1',
      title: 'Pine Meadow #072',
      status: 'refunded',
      filledCount: 47,
      capacity: TOURNAMENT_POLICY.capacity,
      deadlineAt: hoursAgo(42),
      leaderboardRevealed: false,
      incompleteRecordsCount: 0,
      userJoined: true,
      userAttemptId: 'ATT-072-DEMO-1W8R',
      userSubmissionStatus: 'submitted',
      userScore: 8,
      userReactionMs: 920,
      userFinalRank: null,
      userPrizeNano: 0,
      userPayoutStatus: 'refunded',
      acceptedTermsVersion: TOURNAMENT_POLICY.termsVersion,
      rankings: [],
    },
    {
      id: 'xmas-5g-204',
      roomCode: 'XMAS-5G-204',
      tierId: 'tier_5',
      title: 'Aurora Crown #204',
      status: 'active',
      filledCount: 54,
      capacity: TOURNAMENT_POLICY.capacity,
      deadlineAt: days(37),
      leaderboardRevealed: false,
      incompleteRecordsCount: 1,
      userJoined: false,
      userAttemptId: null,
      userSubmissionStatus: 'not_started',
      userScore: null,
      userReactionMs: null,
      userFinalRank: null,
      userPrizeNano: 0,
      userPayoutStatus: 'none',
      acceptedTermsVersion: null,
      rankings: generateSeededRankings('tier_5', 10, 770, 'preview_other', 204, false).map((r) => ({
        ...r,
        isCurrentUser: false,
      })),
    },
    {
      id: 'xmas-5g-199',
      roomCode: 'XMAS-5G-199',
      tierId: 'tier_5',
      title: 'Winter Royal #199',
      status: 'pending',
      filledCount: 22,
      capacity: TOURNAMENT_POLICY.capacity,
      deadlineAt: days(39),
      leaderboardRevealed: false,
      incompleteRecordsCount: 0,
      userJoined: false,
      userAttemptId: null,
      userSubmissionStatus: 'not_started',
      userScore: null,
      userReactionMs: null,
      userFinalRank: null,
      userPrizeNano: 0,
      userPayoutStatus: 'none',
      acceptedTermsVersion: null,
      rankings: [],
    },
    {
      id: 'xmas-5g-181',
      roomCode: 'XMAS-5G-181',
      tierId: 'tier_5',
      title: 'Starlight Gala #181',
      status: 'completed',
      filledCount: 100,
      capacity: TOURNAMENT_POLICY.capacity,
      deadlineAt: hoursAgo(30),
      leaderboardRevealed: true,
      incompleteRecordsCount: 0,
      userJoined: true,
      userAttemptId: 'ATT-181-DEMO-7H2C',
      userSubmissionStatus: 'verified',
      userScore: completedUserRow5.score,
      userReactionMs: completedUserRow5.reactionMs,
      userFinalRank: completedUserRow5.rank,
      userPrizeNano: completedUserRow5.prizeNano,
      userPayoutStatus: completedUserRow5.prizeNano > 0 ? 'credited' : 'none',
      acceptedTermsVersion: TOURNAMENT_POLICY.termsVersion,
      rankings: completedTier5Rankings,
    },
  ];

  const transactions: WalletTransaction[] = [
    {
      id: 'tx-demo-1',
      kind: 'prize',
      title: 'Prize · Cocoa Star Cup #087',
      amountNano: completedUserRow1.prizeNano || 15_000_000_000,
      status: 'completed',
      createdAt: hoursAgo(16),
      reference: 'XMAS-1G-087',
    },
    {
      id: 'tx-demo-2',
      kind: 'referral',
      title: 'Referral Reward · Starlight Gala',
      amountNano: 1_500_000_000, // 3 eligible 5 Gram entries * 0.50
      status: 'completed',
      createdAt: hoursAgo(28),
      reference: 'REF-SETTLED-181',
    },
    {
      id: 'tx-demo-3',
      kind: 'refund',
      title: 'Refund · Pine Meadow #072 (Unfilled)',
      amountNano: TOURNAMENT_TIERS.tier_1.entryFeeNano,
      status: 'refunded',
      createdAt: hoursAgo(40),
      reference: 'XMAS-1G-072',
    },
    {
      id: 'tx-demo-4',
      kind: 'entry',
      title: 'Entry · Frost Bell Room #098',
      amountNano: -TOURNAMENT_TIERS.tier_1.entryFeeNano,
      status: 'completed',
      createdAt: hoursAgo(50),
      reference: 'XMAS-1G-098',
    },
    {
      id: 'tx-demo-5',
      kind: 'deposit',
      title: 'Demo Internal Deposit',
      amountNano: 25_000_000_000,
      status: 'completed',
      createdAt: hoursAgo(72),
      reference: 'DEMO-DEP-001',
    },
  ];

  const pendingAttempts: Record<string, PendingOfflineAttempt> = {
    'xmas-1g-094': {
      tournamentId: 'xmas-1g-094',
      attemptId: 'ATT-094-DEMO-3Q9M',
      score: 10,
      reactionMs: 740,
      roundsCleared: 5,
      savedAt: hoursAgo(3),
      note: 'Saved locally while offline. Awaiting secure server-side validation.',
    },
  };

  const referralActivity: ReferralActivityItem[] = [
    {
      id: 'ref-1',
      inviteeLabel: 'Player ···4A9',
      roomCode: 'XMAS-5G-181',
      tierId: 'tier_5',
      rewardNano: TOURNAMENT_TIERS.tier_5.referralRewardPerEntryNano,
      status: 'settled',
      createdAt: hoursAgo(28),
    },
    {
      id: 'ref-2',
      inviteeLabel: 'Player ···9K2',
      roomCode: 'XMAS-5G-181',
      tierId: 'tier_5',
      rewardNano: TOURNAMENT_TIERS.tier_5.referralRewardPerEntryNano,
      status: 'settled',
      createdAt: hoursAgo(28),
    },
    {
      id: 'ref-3',
      inviteeLabel: 'Player ···2M7',
      roomCode: 'XMAS-1G-098',
      tierId: 'tier_1',
      rewardNano: TOURNAMENT_TIERS.tier_1.referralRewardPerEntryNano,
      status: 'pending_finalization',
      createdAt: hoursAgo(12),
    },
  ];

  return {
    walletConnected: true,
    walletAddress: DEMO_WALLET_ADDRESS,
    balanceNano: 42_600_000_000, // 42.60 Gram demo balance
    isOfflineSimulated: false,
    tournaments,
    transactions,
    pendingAttempts,
    referralAccountType: 'standard',
    referralCode: 'DREAMXMAS26',
    totalInvited: 7,
    eligibleEntries: 4,
    referralActivity,
  };
}

function loadDemoState(): DemoState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return buildInitialDemoState();
    const parsed = JSON.parse(raw) as DemoState;
    if (!Array.isArray(parsed.tournaments) || typeof parsed.balanceNano !== 'number') {
      return buildInitialDemoState();
    }
    return parsed;
  } catch {
    return buildInitialDemoState();
  }
}

interface ActionResult {
  ok: boolean;
  message: string;
  attemptId?: string;
}

interface ChristmasDemoContextValue extends DemoState {
  currency: typeof CURRENCY_CONFIG;
  enterTournament: (tournamentId: string, acceptedTerms: boolean) => ActionResult;
  recordOfficialAttempt: (
    tournamentId: string,
    score: number,
    reactionMs: number,
    roundsCleared: number
  ) => { status: 'pending_submission' | 'submitted'; message: string };
  syncPendingAttempt: (tournamentId: string) => ActionResult;
  demoDeposit: (amountNano: number) => ActionResult;
  demoWithdraw: (amountNano: number) => ActionResult;
  connectDemoWallet: () => void;
  disconnectDemoWallet: () => void;
  setOfflineSimulated: (value: boolean) => void;
  setReferralAccountType: (type: ReferralAccountType) => void;
  createOrUpdateReferralCode: (rawCode: string) => ActionResult;
  resetDemoData: () => void;
}

const ChristmasDemoContext = createContext<ChristmasDemoContextValue | null>(null);

export function ChristmasDemoProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<DemoState>(() => loadDemoState());

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors in restricted preview browsers
    }
  }, [state]);

  const enterTournament = (tournamentId: string, acceptedTerms: boolean): ActionResult => {
    if (!acceptedTerms) {
      return { ok: false, message: 'Please accept the tournament rules and refund terms first.' };
    }
    if (!state.walletConnected) {
      return { ok: false, message: 'Connect your demo wallet before entering a room.' };
    }
    if (state.isOfflineSimulated) {
      return { ok: false, message: 'Internet connection is required to pay entry and receive an official attempt ID.' };
    }
    const target = state.tournaments.find((t) => t.id === tournamentId);
    if (!target) {
      return { ok: false, message: 'Tournament room not found.' };
    }
    if (target.userJoined) {
      return { ok: true, message: 'You already hold an official entry for this room.', attemptId: target.userAttemptId || undefined };
    }
    if (target.status !== 'active' && target.status !== 'pending') {
      return { ok: false, message: 'This tournament room is no longer accepting entries.' };
    }
    if (target.filledCount >= target.capacity) {
      return { ok: false, message: 'This room has reached its 100-player capacity.' };
    }
    const tier = TOURNAMENT_TIERS[target.tierId];
    if (state.balanceNano < tier.entryFeeNano) {
      return {
        ok: false,
        message: `Insufficient demo balance. Entry requires ${formatCurrency(tier.entryFeeNano)}.`,
      };
    }

    const attemptId = `ATT-${target.roomCode.slice(-3)}-${Date.now().toString(36).toUpperCase().slice(-5)}`;
    const nowIso = new Date().toISOString();

    setState((prev) => ({
      ...prev,
      balanceNano: prev.balanceNano - tier.entryFeeNano,
      tournaments: prev.tournaments.map((t) =>
        t.id === tournamentId
          ? {
              ...t,
              status: 'active',
              filledCount: Math.min(t.capacity, t.filledCount + 1),
              userJoined: true,
              userAttemptId: attemptId,
              userSubmissionStatus: 'not_started',
              acceptedTermsVersion: TOURNAMENT_POLICY.termsVersion,
            }
          : t
      ),
      transactions: [
        {
          id: `tx-${Date.now()}`,
          kind: 'entry',
          title: `Entry · ${target.title}`,
          amountNano: -tier.entryFeeNano,
          status: 'completed',
          createdAt: nowIso,
          reference: target.roomCode,
        },
        ...prev.transactions,
      ],
    }));

    return {
      ok: true,
      message: `Entry confirmed (Demo). Official attempt ${attemptId} issued.`,
      attemptId,
    };
  };

  const recordOfficialAttempt = (
    tournamentId: string,
    score: number,
    reactionMs: number,
    roundsCleared: number
  ): { status: 'pending_submission' | 'submitted'; message: string } => {
    const target = state.tournaments.find((t) => t.id === tournamentId);
    if (!target || !target.userAttemptId) {
      return { status: 'pending_submission', message: 'No official attempt ID found.' };
    }

    // Prevent overwriting an already finalized/submitted official record
    if (target.userSubmissionStatus === 'submitted' || target.userSubmissionStatus === 'verified') {
      return {
        status: 'submitted',
        message: 'Your single official attempt was already submitted.',
      };
    }

    const attemptId = target.userAttemptId;
    const savedAt = new Date().toISOString();
    const isActuallyOffline = state.isOfflineSimulated || (typeof navigator !== 'undefined' && !navigator.onLine);

    if (isActuallyOffline) {
      const pending: PendingOfflineAttempt = {
        tournamentId,
        attemptId,
        score,
        reactionMs,
        roundsCleared,
        savedAt,
        note: 'Saved locally while offline. Requires server-side validation after sync.',
      };

      setState((prev) => ({
        ...prev,
        tournaments: prev.tournaments.map((t) =>
          t.id === tournamentId
            ? {
                ...t,
                userSubmissionStatus: 'pending_submission',
                userScore: score,
                userReactionMs: reactionMs,
              }
            : t
        ),
        pendingAttempts: {
          ...prev.pendingAttempts,
          [tournamentId]: pending,
        },
      }));

      return {
        status: 'pending_submission',
        message: 'Offline detected: Result saved locally with Pending Submission status.',
      };
    }

    const rankings = generateSeededRankings(target.tierId, score, reactionMs, 'self', target.filledCount, false);

    setState((prev) => {
      const nextPending = { ...prev.pendingAttempts };
      delete nextPending[tournamentId];
      return {
        ...prev,
        tournaments: prev.tournaments.map((t) =>
          t.id === tournamentId
            ? {
                ...t,
                userSubmissionStatus: 'submitted',
                userScore: score,
                userReactionMs: reactionMs,
                userPayoutStatus: 'pending',
                rankings,
              }
            : t
        ),
        pendingAttempts: nextPending,
      };
    });

    return {
      status: 'submitted',
      message: 'Official attempt recorded for demo validation. Other scores remain hidden until completion.',
    };
  };

  const syncPendingAttempt = (tournamentId: string): ActionResult => {
    if (state.isOfflineSimulated) {
      return { ok: false, message: 'Reconnect (turn off Offline Simulation) to submit your pending record.' };
    }
    const pending = state.pendingAttempts[tournamentId];
    const target = state.tournaments.find((t) => t.id === tournamentId);
    if (!pending || !target) {
      return { ok: false, message: 'No pending offline submission found.' };
    }

    const rankings = generateSeededRankings(
      target.tierId,
      pending.score,
      pending.reactionMs,
      'self',
      target.filledCount,
      false
    );

    setState((prev) => {
      const nextPending = { ...prev.pendingAttempts };
      delete nextPending[tournamentId];
      return {
        ...prev,
        tournaments: prev.tournaments.map((t) =>
          t.id === tournamentId
            ? {
                ...t,
                userSubmissionStatus: 'submitted',
                userScore: pending.score,
                userReactionMs: pending.reactionMs,
                userPayoutStatus: 'pending',
                rankings,
              }
            : t
        ),
        pendingAttempts: nextPending,
      };
    });

    return {
      ok: true,
      message: `Attempt ${pending.attemptId} synced (Demo). Awaiting room completion & server verification.`,
    };
  };

  const demoDeposit = (amountNano: number): ActionResult => {
    if (!state.walletConnected) {
      return { ok: false, message: 'Connect your demo wallet first.' };
    }
    if (!Number.isSafeInteger(amountNano) || amountNano <= 0) {
      return { ok: false, message: 'Enter a valid positive amount.' };
    }
    setState((prev) => ({
      ...prev,
      balanceNano: prev.balanceNano + amountNano,
      transactions: [
        {
          id: `tx-dep-${Date.now()}`,
          kind: 'deposit',
          title: 'Demo Internal Deposit',
          amountNano,
          status: 'completed',
          createdAt: new Date().toISOString(),
          reference: `DEMO-DEP-${Math.floor(100 + Math.random() * 899)}`,
        },
        ...prev.transactions,
      ],
    }));
    return {
      ok: true,
      message: `Added ${formatCurrency(amountNano)} to demo balance (no real transfer).`,
    };
  };

  const demoWithdraw = (amountNano: number): ActionResult => {
    if (!state.walletConnected) {
      return { ok: false, message: 'Connect your demo wallet first.' };
    }
    const quote = withdrawalQuote(amountNano);
    if (!quote) return { ok: false, message: 'Withdrawal must exceed the 0.10 Gram fee.' };
    if (amountNano > state.balanceNano) {
      return { ok: false, message: 'Amount exceeds your available demo balance.' };
    }
    setState((prev) => ({
      ...prev,
      balanceNano: prev.balanceNano - amountNano,
      transactions: [
        {
          id: `tx-wd-${Date.now()}`,
          kind: 'withdraw',
          title: 'Demo Withdrawal Request',
          amountNano: -amountNano,
          status: 'pending',
          createdAt: new Date().toISOString(),
          reference: `DEMO-WD-${Math.floor(100 + Math.random() * 899)}`,
        },
        ...prev.transactions,
      ],
    }));
    return {
      ok: true,
      message: `Simulated withdrawal of ${formatCurrency(amountNano)} queued (no real payout).`,
    };
  };

  const connectDemoWallet = () => {
    setState((prev) => ({ ...prev, walletConnected: true, walletAddress: DEMO_WALLET_ADDRESS }));
  };

  const disconnectDemoWallet = () => {
    setState((prev) => ({ ...prev, walletConnected: false }));
  };

  const setOfflineSimulated = (value: boolean) => {
    setState((prev) => ({ ...prev, isOfflineSimulated: value }));
  };

  const setReferralAccountType = (type: ReferralAccountType) => {
    setState((prev) => ({ ...prev, referralAccountType: type }));
  };

  const createOrUpdateReferralCode = (rawCode: string): ActionResult => {
    const cleaned = rawCode.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 16);
    if (cleaned.length < 4) {
      return { ok: false, message: 'Referral code must be 4–16 letters or numbers.' };
    }
    if (cleaned === 'SELF' || cleaned === 'DREAMSELF') {
      return { ok: false, message: 'This code is reserved.' };
    }
    setState((prev) => ({ ...prev, referralCode: cleaned }));
    return { ok: true, message: `Referral code updated to ${cleaned} (Demo).` };
  };

  const resetDemoData = () => {
    const fresh = buildInitialDemoState();
    setState(fresh);
  };

  const value = useMemo<ChristmasDemoContextValue>(
    () => ({
      ...state,
      currency: CURRENCY_CONFIG,
      enterTournament,
      recordOfficialAttempt,
      syncPendingAttempt,
      demoDeposit,
      demoWithdraw,
      connectDemoWallet,
      disconnectDemoWallet,
      setOfflineSimulated,
      setReferralAccountType,
      createOrUpdateReferralCode,
      resetDemoData,
    }),
    [state]
  );

  return <ChristmasDemoContext.Provider value={value}>{children}</ChristmasDemoContext.Provider>;
}

export function useChristmasDemo() {
  const ctx = useContext(ChristmasDemoContext);
  if (!ctx) throw new Error('useChristmasDemo must be used within ChristmasDemoProvider');
  return ctx;
}
