import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, Clock, Play, RotateCcw, Trophy } from 'lucide-react';
import { toast } from 'sonner';
import {
  TOURNAMENT_TIERS,
  formatCurrency,
  formatRemainingTime,
} from '../../config/tournamentConfig';
import { useChristmasDemo, TournamentRoom } from '../../contexts/ChristmasDemoContext';
import { ClaySnowmanIllustration } from '../../components/ChristmasDecor';

type HistoryTab = 'active' | 'completed';

const STATUS_LABEL: Record<TournamentRoom['status'], { label: string; colorClass: string }> = {
  pending: { label: 'Pending', colorClass: 'text-[#6B52C9]' },
  active: { label: 'Active', colorClass: 'text-[#1E8A62]' },
  completed: { label: 'Completed', colorClass: 'text-[#2B75B8]' },
  cancelled: { label: 'Cancelled', colorClass: 'text-[#8A3B12]' },
  refunded: { label: 'Refunded', colorClass: 'text-[#9E2A5C]' },
};

export default function HistoryPage() {
  const navigate = useNavigate();
  const { tournaments, pendingAttempts, syncPendingAttempt, isOfflineSimulated } = useChristmasDemo();
  const [tab, setTab] = useState<HistoryTab>('active');

  const joinedRooms = useMemo(() => tournaments.filter((t) => t.userJoined), [tournaments]);

  const activeRooms = useMemo(
    () => joinedRooms.filter((t) => t.status === 'active' || t.status === 'pending'),
    [joinedRooms]
  );

  const completedRooms = useMemo(
    () =>
      joinedRooms.filter(
        (t) => t.status === 'completed' || t.status === 'cancelled' || t.status === 'refunded'
      ),
    [joinedRooms]
  );

  const list = tab === 'active' ? activeRooms : completedRooms;

  const handleSync = (roomId: string) => {
    const res = syncPendingAttempt(roomId);
    if (res.ok) toast.success(res.message);
    else toast.error(res.message);
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div className="space-y-1">
        <h1 className="font-display font-bold text-2xl sm:text-3xl text-[#2B2438]">
          Tournament History
        </h1>
        <p className="text-sm text-[#5E5470]">
          Track active rooms, offline pending submissions, final ranks, and refunds.
        </p>
      </div>

      {/* Two Internal Tabs: Active & Completed */}
      <div
        role="tablist"
        aria-label="History filter"
        className="grid grid-cols-2 p-1.5 rounded-2xl bg-[#EAE4F7]/85 border border-[#2B2438]/[0.06] max-w-xs"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'active'}
          onClick={() => setTab('active')}
          className={`min-h-[44px] px-4 rounded-xl font-display font-bold text-sm transition-colors cursor-pointer whitespace-nowrap ${
            tab === 'active'
              ? 'bg-white text-[#2B2438] shadow-sm'
              : 'text-[#5E5470] hover:text-[#2B2438]'
          }`}
        >
          Active ({activeRooms.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'completed'}
          onClick={() => setTab('completed')}
          className={`min-h-[44px] px-4 rounded-xl font-display font-bold text-sm transition-colors cursor-pointer whitespace-nowrap ${
            tab === 'completed'
              ? 'bg-white text-[#2B2438] shadow-sm'
              : 'text-[#5E5470] hover:text-[#2B2438]'
          }`}
        >
          Completed ({completedRooms.length})
        </button>
      </div>

      {/* List / Empty State */}
      {list.length === 0 ? (
        <section className="clay-card p-10 text-center flex flex-col items-center gap-3">
          <ClaySnowmanIllustration className="w-20 h-20" />
          <h2 className="font-display font-bold text-lg text-[#2B2438]">
            {tab === 'active' ? 'No Active Tournaments' : 'No Completed Tournaments Yet'}
          </h2>
          <p className="text-sm text-[#5E5470] max-w-sm">
            {tab === 'active'
              ? 'Join a 100-player PEEKABOO room from Tournaments to see your progress here.'
              : 'Finished, cancelled, and refunded rooms will appear here once finalized.'}
          </p>
          <button
            type="button"
            onClick={() => navigate('/')}
            className="mt-2 min-h-[44px] px-5 rounded-2xl clay-btn-primary text-sm font-bold cursor-pointer"
          >
            Browse Tournaments
          </button>
        </section>
      ) : (
        <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {list.map((room) => {
            const tier = TOURNAMENT_TIERS[room.tierId];
            const statusMeta = STATUS_LABEL[room.status];
            const hasPendingLocal = Boolean(pendingAttempts[room.id]) || room.userSubmissionStatus === 'pending_submission';
            const needsPlay = room.userSubmissionStatus === 'not_started' && (room.status === 'active' || room.status === 'pending');

            return (
              <article key={room.id} className="clay-card p-5 flex flex-col gap-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[#5E5470] mb-0.5">
                      <span className={statusMeta.colorClass}>{statusMeta.label}</span>
                      <span aria-hidden="true">·</span>
                      <span>{tier.shortLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{room.roomCode}</span>
                    </div>
                    <h2 className="font-display font-bold text-lg text-[#2B2438]">
                      {room.title}
                    </h2>
                  </div>
                  <span className="text-xs font-bold text-[#5E5470] tabular-nums shrink-0">
                    {room.filledCount}/{room.capacity}
                  </span>
                </div>

                {/* Personal Score / Rank / Prize summary */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 py-3 border-y border-[#2B2438]/[0.07]">
                  <div>
                    <span className="text-[11px] font-semibold text-[#5E5470] block">Your Score</span>
                    <span className="font-mono font-bold text-sm tabular-nums text-[#2B2438]">
                      {room.userScore !== null ? `${room.userScore} pts` : 'Not played'}
                    </span>
                  </div>

                  {tab === 'completed' ? (
                    <>
                      <div>
                        <span className="text-[11px] font-semibold text-[#5E5470] block">Final Rank</span>
                        <span className="font-mono font-bold text-sm tabular-nums text-[#2B2438]">
                          {room.userFinalRank ? `#${room.userFinalRank}` : '—'}
                        </span>
                      </div>
                      <div>
                        <span className="text-[11px] font-semibold text-[#5E5470] block">
                          {room.status === 'refunded' ? 'Refund' : 'Prize'}
                        </span>
                        <span
                          className={`font-mono font-bold text-sm tabular-nums ${
                            room.status === 'refunded'
                              ? 'text-[#9E2A5C]'
                              : room.userPrizeNano > 0
                              ? 'text-[#1E8A62]'
                              : 'text-[#5E5470]'
                          }`}
                        >
                          {room.status === 'refunded'
                            ? `+${formatCurrency(tier.entryFeeNano)}`
                            : room.userPrizeNano > 0
                            ? `+${formatCurrency(room.userPrizeNano, 0)}`
                            : '0 Gram'}
                        </span>
                      </div>
                    </>
                  ) : (
                    <div>
                      <span className="text-[11px] font-semibold text-[#5E5470] block">Deadline</span>
                      <span className="text-xs font-bold text-[#2B2438] inline-flex items-center gap-1 mt-0.5">
                        <Clock className="w-3.5 h-3.5 text-[#6B52C9]" aria-hidden="true" />
                        <span>{formatRemainingTime(room.deadlineAt)}</span>
                      </span>
                    </div>
                  )}
                </div>

                {/* Offline Pending Submission Notice */}
                {hasPendingLocal && (
                  <div className="rounded-xl bg-[#FFD6BB]/45 border border-[#E29A6A]/40 p-3 text-xs text-[#8A3B12] flex items-start gap-2">
                    <RotateCcw className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                      <p className="font-bold">Pending Submission (Saved Offline)</p>
                      <p className="mt-0.5 opacity-90">
                        Attempt {room.userAttemptId} is stored locally. Reconnect to sync for server validation.
                      </p>
                    </div>
                  </div>
                )}

                {room.status === 'completed' && room.userPrizeNano > 0 && (
                  <p className="text-xs font-semibold text-[#1E8A62] flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Prize credited to internal balance (Demo)</span>
                  </p>
                )}

                {/* Actions */}
                <div className="mt-auto flex flex-wrap gap-2 pt-1">
                  {hasPendingLocal && (
                    <button
                      type="button"
                      disabled={isOfflineSimulated}
                      onClick={() => handleSync(room.id)}
                      className="flex-1 min-h-[44px] px-4 rounded-2xl clay-btn-lavender text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{isOfflineSimulated ? 'Go Online to Sync' : 'Retry Sync'}</span>
                    </button>
                  )}

                  {needsPlay && (
                    <button
                      type="button"
                      onClick={() => navigate(`/tournaments/${room.id}/play`)}
                      className="flex-1 min-h-[44px] px-4 rounded-2xl clay-btn-mint text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Play Attempt</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => navigate(`/tournaments/${room.id}/leaderboard`)}
                    className="flex-1 min-h-[44px] px-4 rounded-2xl clay-btn-secondary text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Trophy className="w-3.5 h-3.5 text-[#6B52C9]" aria-hidden="true" />
                    <span>View Leaderboard</span>
                  </button>
                </div>
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
}
