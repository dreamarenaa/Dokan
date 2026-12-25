import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  CheckCircle2,
  Clock,
  Info,
  Play,
  RotateCcw,
  ShieldCheck,
  Trophy,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  CHRISTMAS_POSTER_SRC,
  CURRENCY_CONFIG,
  TOURNAMENT_POLICY,
  TOURNAMENT_TIERS,
  TournamentTierId,
  formatCurrency,
  formatRemainingTime,
} from '../../config/tournamentConfig';
import { useChristmasDemo, TournamentRoom } from '../../contexts/ChristmasDemoContext';
import EntryRulesModal from '../../components/EntryRulesModal';
import { ClaySnowmanIllustration, MiniPineIcon } from '../../components/ChristmasDecor';

const STATUS_META: Record<
  TournamentRoom['status'],
  { label: string; colorClass: string }
> = {
  active: { label: 'Active', colorClass: 'text-[#1E8A62]' },
  pending: { label: 'Pending', colorClass: 'text-[#6B52C9]' },
  completed: { label: 'Completed', colorClass: 'text-[#2B75B8]' },
  cancelled: { label: 'Cancelled', colorClass: 'text-[#8A3B12]' },
  refunded: { label: 'Refunded', colorClass: 'text-[#9E2A5C]' },
};

export default function TournamentsPage() {
  const navigate = useNavigate();
  const {
    tournaments,
    balanceNano,
    walletConnected,
    isOfflineSimulated,
    enterTournament,
    connectDemoWallet,
  } = useChristmasDemo();

  const [selectedTier, setSelectedTier] = useState<TournamentTierId>('tier_1');
  const [modalRoom, setModalRoom] = useState<TournamentRoom | null>(null);
  const [showPrizeDetails, setShowPrizeDetails] = useState(false);

  const activeTierConfig = TOURNAMENT_TIERS[selectedTier];

  const tierRooms = useMemo(() => {
    return tournaments.filter((t) => t.tierId === selectedTier);
  }, [tournaments, selectedTier]);

  const handleConfirmEnter = (tournamentId: string, acceptedTerms: boolean) => {
    const result = enterTournament(tournamentId, acceptedTerms);
    if (result.ok) {
      toast.success(result.message);
      setModalRoom(null);
      navigate(`/tournaments/${tournamentId}/play`);
    } else {
      toast.error(result.message);
    }
  };

  return (
    <div className="space-y-6">
      {/* Christmas Opening Hero Banner preserving Dream Arena poster */}
      <section className="arena-hero clay-card overflow-hidden relative">
        <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="relative lg:col-span-6 min-h-[190px] sm:min-h-[220px] lg:min-h-[260px] bg-[#DCD1FF]/40 overflow-hidden">
            <img
              src={CHRISTMAS_POSTER_SRC}
              alt="Dream Arena Christmas Tournament"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-center"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#2B2438]/55 via-transparent to-transparent lg:hidden" />
            <div className="absolute bottom-3 left-4 right-4 text-white lg:hidden">
              <p className="text-[11px] font-bold tracking-wide opacity-95">
                40-Day Christmas Launch · {CURRENCY_CONFIG.symbol} on {CURRENCY_CONFIG.network}
              </p>
            </div>
          </div>

          <div className="lg:col-span-6 p-5 sm:p-6 lg:p-8 flex flex-col justify-center gap-3 bg-gradient-to-br from-[#FFFFFF] via-[#FFFCF8] to-[#F7F3FF]">
            <div className="arena-style-badge"><span className="test-badge">Christmas Test</span><span className="sport-badge">Super Sport · Christmas Techno</span></div>
            <div className="flex items-center gap-2 text-xs font-bold text-[#6B52C9]">
              <MiniPineIcon className="w-5 h-5" />
              <span>Christmas Opening</span>
              <span aria-hidden="true">·</span>
              <span>40-Day Window</span>
            </div>
            <h1 className="font-display font-bold text-2xl sm:text-3xl leading-tight text-[#2B2438] text-balance">
              PEEKABOO Skill Tournaments
            </h1>
            <p className="text-sm text-[#5E5470] leading-relaxed max-w-prose">
              Enter a 100-player room, play your single official offline-first round, and wait for server-side verification to reveal final rankings and distribute the {CURRENCY_CONFIG.symbol} prize pool.
            </p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 text-xs font-semibold text-[#5E5470]">
              <span>100 players per room</span>
              <span aria-hidden="true">·</span>
              <span>1 official attempt</span>
              <span aria-hidden="true">·</span>
              <span>Demo preview only</span>
            </div>
          </div>
        </div>
      </section>

      {/* Tier Segmented Tabs: 1 Gram & 5 Gram */}
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Tournament entry tiers"
          className="grid grid-cols-2 p-1.5 rounded-2xl bg-[#EAE4F7]/85 border border-[#2B2438]/[0.06] w-full sm:w-auto sm:min-w-[300px]"
        >
          {(['tier_1', 'tier_5'] as TournamentTierId[]).map((tierId) => {
            const cfg = TOURNAMENT_TIERS[tierId];
            const active = selectedTier === tierId;
            return (
              <button
                key={tierId}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedTier(tierId)}
                className={`min-h-[44px] px-4 rounded-xl font-display font-bold text-sm transition-all duration-150 cursor-pointer whitespace-nowrap flex items-center justify-center gap-2 ${
                  active
                    ? 'bg-white text-[#2B2438] shadow-sm'
                    : 'text-[#5E5470] hover:text-[#2B2438]'
                }`}
              >
                <span>{cfg.shortLabel}</span>
                <span className="text-[11px] font-sans font-bold opacity-75 tabular-nums">
                  ({formatCurrency(cfg.prizePoolNano, 0)})
                </span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => setShowPrizeDetails((prev) => !prev)}
          className="min-h-[44px] px-4 rounded-2xl clay-btn-secondary text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer self-start sm:self-auto whitespace-nowrap"
        >
          <Info className="w-4 h-4 text-[#6B52C9]" aria-hidden="true" />
          <span>{showPrizeDetails ? 'Hide Prize & Refund Rules' : 'Prize & Refund Rules'}</span>
        </button>
      </section>

      {/* Expandable Transparent Rules & Prize Breakdown */}
      {showPrizeDetails && (
        <motion.section
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18 }}
          className="clay-soft p-5 space-y-4"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <h2 className="font-display font-bold text-base text-[#2B2438] mb-2">
                {activeTierConfig.title} Payout Table
              </h2>
              <div className="divide-y divide-[#2B2438]/[0.07] text-sm">
                <div className="flex justify-between py-1.5">
                  <span className="text-[#5E5470]">Entry Fee</span>
                  <span className="font-mono font-bold tabular-nums">{formatCurrency(activeTierConfig.entryFeeNano)}</span>
                </div>
                <div className="flex justify-between py-1.5">
                  <span className="text-[#5E5470]">Total Prize Pool</span>
                  <span className="font-mono font-bold tabular-nums text-[#1E8A62]">
                    {formatCurrency(activeTierConfig.prizePoolNano, 0)}
                  </span>
                </div>
                {activeTierConfig.prizes.map((row) => (
                  <div key={row.label} className="flex justify-between py-1.5">
                    <span className="text-[#5E5470]">{row.label}</span>
                    <span className="font-mono font-bold tabular-nums">
                      {formatCurrency(row.amountNanoEach, 0)}
                      {row.ranks.length > 1 ? ' each' : ''}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-2.5 text-xs text-[#3C334D] leading-relaxed">
              <h2 className="font-display font-bold text-base text-[#2B2438]">
                Key Competition Terms
              </h2>
              <p>
                <strong>40-Day Fill Deadline:</strong> Rooms have up to {TOURNAMENT_POLICY.launchWindowDays} days to fill all {TOURNAMENT_POLICY.capacity} seats. Refunds are not processed before the 40-day period ends under normal conditions.
              </p>
              <p>
                <strong>Unfilled Rooms Refunded 100%:</strong> After day 40, unfilled rooms are cancelled and the entire entry fee returns to your internal {CURRENCY_CONFIG.symbol} balance.
              </p>
              <p>
                <strong>Post-Prize Remainder Split:</strong> From {formatCurrency(activeTierConfig.remainderNano, 0)} remaining per filled room, 50% funds the Referral &amp; Official Partner program ({formatCurrency(activeTierConfig.referralRewardPerEntryNano)} per eligible entry) and 50% supports Dream Arena.
              </p>
              <p>
                <strong>Tie-Breaker:</strong> {TOURNAMENT_POLICY.tieBreakerRule.label}
              </p>
            </div>
          </div>
        </motion.section>
      )}

      {/* Tournament Rooms Grid */}
      {tierRooms.length === 0 ? (
        <div className="clay-card p-10 text-center flex flex-col items-center gap-3">
          <ClaySnowmanIllustration className="w-20 h-20" />
          <h2 className="font-display font-bold text-lg text-[#2B2438]">No Rooms Available</h2>
          <p className="text-sm text-[#5E5470] max-w-sm">
            New {activeTierConfig.shortLabel} {activeTierConfig.gameName} rooms open soon. Check the other tier meanwhile.
          </p>
        </div>
      ) : (
        <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {tierRooms.map((room) => {
            const tier = TOURNAMENT_TIERS[room.tierId];
            const progressPct = Math.min(100, Math.round((room.filledCount / room.capacity) * 100));
            const statusMeta = STATUS_META[room.status];
            const canEnter = !room.userJoined && (room.status === 'active' || room.status === 'pending') && room.filledCount < room.capacity;
            const needsPlay = room.userJoined && room.userSubmissionStatus === 'not_started' && (room.status === 'active' || room.status === 'pending');
            const isPendingOffline = room.userSubmissionStatus === 'pending_submission';

            return (
              <article key={room.id} className="arena-room-card clay-card overflow-hidden flex flex-col">
                {/* Custom Generated PEEKABOO Christmas 3D Clay Artwork */}
                <div className="relative aspect-[16/9] bg-[#DCD1FF]/35 overflow-hidden">
                  <img
                    src={tier.artworkSrc}
                    alt={tier.artworkAlt}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#2B2438]/45 via-transparent to-transparent" />
                  <div className="absolute bottom-2.5 left-3.5 right-3.5 flex items-center justify-between text-white text-xs font-bold">
                    <span className="font-display text-sm tracking-wide drop-shadow-sm">
                      {tier.gameName}
                    </span>
                    <span className="drop-shadow-sm tabular-nums">{room.roomCode}</span>
                  </div>
                </div>

                {/* Card Body */}
                <div className="p-4 sm:p-5 flex-1 flex flex-col gap-3.5">
                  {/* Quiet Single-Line Unboxed Metadata */}
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[#5E5470] mb-1">
                      <span className={statusMeta.colorClass}>{statusMeta.label}</span>
                      <span aria-hidden="true">·</span>
                      <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        {room.status === 'completed'
                          ? 'Finalized'
                          : room.status === 'refunded'
                          ? 'Refunded 100%'
                          : formatRemainingTime(room.deadlineAt)}
                      </span>
                    </div>
                    <h2 className="font-display font-bold text-lg text-[#2B2438] leading-snug">
                      {room.title}
                    </h2>
                  </div>

                  {/* Pool & Entry Row */}
                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <div>
                      <span className="text-[11px] font-semibold text-[#5E5470] block">Prize Pool</span>
                      <span className="font-display font-bold text-lg tabular-nums text-[#1E8A62]">
                        {formatCurrency(tier.prizePoolNano, 0)}
                      </span>
                    </div>
                    <div>
                      <span className="text-[11px] font-semibold text-[#5E5470] block">Entry Fee</span>
                      <span className="font-display font-bold text-lg tabular-nums text-[#2B2438]">
                        {formatCurrency(tier.entryFeeNano)}
                      </span>
                    </div>
                  </div>

                  {/* Capacity Progress Bar */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span className="text-[#5E5470] flex items-center gap-1">
                        <Users className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Players</span>
                      </span>
                      <span className="font-mono font-bold tabular-nums text-[#2B2438]">
                        {room.filledCount} / {room.capacity}
                      </span>
                    </div>
                    <div className="h-2.5 rounded-full bg-[#EFEAF7] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${progressPct}%`,
                          background:
                            room.status === 'completed'
                              ? 'linear-gradient(90deg, #74B9FF, #6B52C9)'
                              : room.status === 'refunded'
                              ? '#E89AB8'
                              : 'linear-gradient(90deg, #FF9EC4, #A991F7)',
                        }}
                      />
                    </div>
                  </div>

                  {/* Current User State Notice */}
                  {room.userJoined && (
                    <div className="text-xs font-semibold text-[#5E5470] pt-0.5 flex items-center gap-1.5">
                      {isPendingOffline ? (
                        <>
                          <RotateCcw className="w-3.5 h-3.5 text-[#C7632D]" aria-hidden="true" />
                          <span className="text-[#8A3B12]">Pending Submission (Offline)</span>
                        </>
                      ) : room.userSubmissionStatus === 'verified' ? (
                        <>
                          <ShieldCheck className="w-3.5 h-3.5 text-[#1E8A62]" aria-hidden="true" />
                          <span className="text-[#1E8A62]">
                            Rank #{room.userFinalRank} · {room.userPrizeNano > 0 ? `+${formatCurrency(room.userPrizeNano, 0)}` : 'Completed'}
                          </span>
                        </>
                      ) : room.userSubmissionStatus === 'submitted' ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#6B52C9]" aria-hidden="true" />
                          <span>Your score: {room.userScore} pts · Others hidden</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5 text-[#D95D91]" aria-hidden="true" />
                          <span className="text-[#9E2A5C]">Entry active · 1 official attempt ready</span>
                        </>
                      )}
                    </div>
                  )}

                  {/* Actions */}
                  <div className="mt-auto pt-2 flex flex-col gap-2">
                    {canEnter && (
                      <button
                        type="button"
                        onClick={() => setModalRoom(room)}
                        className="w-full min-h-[46px] rounded-2xl clay-btn-primary text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <Trophy className="w-4 h-4" aria-hidden="true" />
                        <span>Enter · {formatCurrency(tier.entryFeeNano)}</span>
                      </button>
                    )}

                    {needsPlay && (
                      <button
                        type="button"
                        onClick={() => navigate(`/tournaments/${room.id}/play`)}
                        className="w-full min-h-[46px] rounded-2xl clay-btn-mint text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <Play className="w-4 h-4" aria-hidden="true" />
                        <span>Play Official Attempt</span>
                      </button>
                    )}

                    {isPendingOffline && (
                      <button
                        type="button"
                        onClick={() => navigate('/history')}
                        className="w-full min-h-[46px] rounded-2xl clay-btn-lavender text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <RotateCcw className="w-4 h-4" aria-hidden="true" />
                        <span>Sync Pending Record</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => navigate(`/tournaments/${room.id}/leaderboard`)}
                      className="w-full min-h-[44px] rounded-2xl clay-btn-secondary text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <span>View Leaderboard</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </section>
      )}

      {/* Pre-Entry Rules & Confirmation Modal */}
      <EntryRulesModal
        tournament={modalRoom}
        walletBalanceNano={balanceNano}
        walletConnected={walletConnected}
        isOfflineSimulated={isOfflineSimulated}
        onClose={() => setModalRoom(null)}
        onConfirmEnter={handleConfirmEnter}
        onConnectWallet={() => {
          connectDemoWallet();
          toast.success('Demo wallet connected.');
        }}
      />
    </div>
  );
}
