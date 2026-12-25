import React, { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import {
  CURRENCY_CONFIG,
  TOURNAMENT_POLICY,
  TOURNAMENT_TIERS,
  formatCurrency,
} from '../../config/tournamentConfig';
import { useChristmasDemo } from '../../contexts/ChristmasDemoContext';
import { ClaySnowmanIllustration, ClayTrophyIllustration } from '../../components/ChristmasDecor';

export default function LeaderboardPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { tournaments } = useChristmasDemo();

  const room = tournaments.find((t) => t.id === id);
  // Preview toggle lets stakeholders inspect BOTH hidden and revealed states cleanly
  const [previewReveal, setPreviewReveal] = useState<boolean>(false);

  if (!room) {
    return (
      <div className="clay-card p-8 text-center flex flex-col items-center gap-4 max-w-md mx-auto mt-8">
        <ClaySnowmanIllustration className="w-20 h-20" />
        <h1 className="font-display font-bold text-xl text-[#2B2438]">Leaderboard Not Found</h1>
        <p className="text-sm text-[#5E5470]">
          This tournament room could not be located in the current preview.
        </p>
        <button
          type="button"
          onClick={() => navigate('/')}
          className="min-h-[44px] px-5 rounded-2xl clay-btn-primary text-sm font-bold cursor-pointer"
        >
          Back to Tournaments
        </button>
      </div>
    );
  }

  const tier = TOURNAMENT_TIERS[room.tierId];
  const isOfficiallyRevealed = room.status === 'completed' && room.leaderboardRevealed;
  const showRevealed = isOfficiallyRevealed || previewReveal;

  const placeholderRows = Array.from({ length: 8 }, (_, idx) => idx + 1);

  return (
    <div className="space-y-5 max-w-3xl mx-auto">
      {/* Header Navigation */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="min-h-[44px] px-3.5 rounded-2xl clay-btn-secondary text-xs font-bold flex items-center gap-1.5 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Back</span>
        </button>

        {!isOfficiallyRevealed && room.rankings.length > 0 && (
          <button
            type="button"
            onClick={() => setPreviewReveal((prev) => !prev)}
            className="min-h-[40px] px-3.5 rounded-2xl bg-[#DCD1FF]/55 hover:bg-[#DCD1FF]/80 text-[#49319E] text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            {previewReveal ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{previewReveal ? 'Back to Hidden State' : 'Preview Revealed State'}</span>
          </button>
        )}
      </div>

      {/* Room Summary Card */}
      <section className="clay-card p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <ClayTrophyIllustration className="w-14 h-14 shrink-0" />
          <div>
            <p className="text-xs font-bold text-[#6B52C9]">
              {tier.title} · {tier.gameName} · {room.roomCode}
            </p>
            <h1 className="font-display font-bold text-2xl text-[#2B2438] leading-tight">
              {room.title}
            </h1>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-semibold text-[#5E5470] mt-1">
              <span className="capitalize">{room.status}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {room.filledCount}/{room.capacity} players
              </span>
              <span aria-hidden="true">·</span>
              <span className="text-[#1E8A62] font-bold tabular-nums">
                Pool {formatCurrency(tier.prizePoolNano, 0)}
              </span>
            </div>
          </div>
        </div>

        <div className="rounded-2xl bg-[#F6F2FF] border border-[#DCD1FF] px-4 py-3 text-left sm:text-right shrink-0">
          <span className="text-[11px] font-semibold text-[#5E5470] block">Your Record</span>
          <span className="font-display font-bold text-xl tabular-nums text-[#2B2438]">
            {room.userScore !== null ? `${room.userScore} pts` : 'Not played'}
          </span>
          {room.userFinalRank && isOfficiallyRevealed && (
            <span className="text-xs font-bold text-[#1E8A62] block">
              Final Rank #{room.userFinalRank}
            </span>
          )}
        </div>
      </section>

      {/* Transparency / Security Status Banner */}
      {!showRevealed ? (
        <section className="rounded-2xl bg-[#FFF4DC] border border-[#E7C98B]/55 p-4 flex items-start gap-3 text-xs text-[#6B4B16]">
          <Lock className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1 leading-relaxed">
            <p className="font-bold text-sm">Other Players&apos; Scores Are Hidden During Match</p>
            <p>
              In production, competitor records and exact ranks remain strictly hidden on the server until all {room.capacity} valid records are verified. The blur shown below is a visual placeholder only.
            </p>
            {room.incompleteRecordsCount > 0 && (
              <p className="font-semibold">
                {room.incompleteRecordsCount} player submission(s) currently pending final check.
              </p>
            )}
          </div>
        </section>
      ) : (
        <section className="rounded-2xl bg-[#C5F1DD]/55 border border-[#4BA880]/30 p-4 flex items-start gap-3 text-xs text-[#196346]">
          <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1 leading-relaxed">
            <p className="font-bold text-sm">
              {isOfficiallyRevealed ? 'Verified Final Results (Demo)' : 'Revealed State Preview (Simulated)'}
            </p>
            <p>
              All eligible scores shown here represent finalized rankings after validation. Tie-breaker policy: {TOURNAMENT_POLICY.tieBreakerRule.label}
            </p>
          </div>
        </section>
      )}

      {/* Refunded Room State */}
      {room.status === 'refunded' ? (
        <section className="clay-card p-8 text-center flex flex-col items-center gap-3">
          <ClaySnowmanIllustration className="w-20 h-20" />
          <h2 className="font-display font-bold text-lg text-[#2B2438]">
            Room Unfilled &amp; Refunded 100%
          </h2>
          <p className="text-sm text-[#5E5470] max-w-md">
            This room did not reach {room.capacity} players before the 40-day deadline and was cancelled. All entry fees ({formatCurrency(tier.entryFeeNano)}) were refunded to users&apos; internal {CURRENCY_CONFIG.symbol} balance in this demo.
          </p>
        </section>
      ) : (
        <section className="clay-card overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#2B2438]/[0.07] flex items-center justify-between text-xs font-bold text-[#5E5470]">
            <span>Rank &amp; Player</span>
            <span>{showRevealed ? `Score · Prize (${CURRENCY_CONFIG.symbol})` : 'Status · Record'}</span>
          </div>

          {/* Current User Row pinned clearly at top during active match */}
          {!showRevealed && room.userJoined && (
            <div className="px-5 py-4 bg-[#FFC9DE]/25 border-b border-[#2B2438]/[0.07] flex items-center justify-between gap-3">
              <div>
                <p className="font-display font-bold text-base text-[#2B2438]">You</p>
                <p className="text-xs font-semibold text-[#5E5470]">
                  Rank hidden until room completes · {room.userSubmissionStatus === 'pending_submission' ? 'Pending Submission' : 'Attempt Recorded'}
                </p>
              </div>
              <div className="text-right">
                <span className="font-mono font-bold text-base tabular-nums text-[#2B2438]">
                  {room.userScore !== null ? `${room.userScore} pts` : '—'}
                </span>
                {room.userReactionMs !== null && (
                  <span className="block text-[11px] font-mono tabular-nums text-[#5E5470]">
                    {room.userReactionMs} ms avg
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Hidden Placeholder Rows */}
          {!showRevealed ? (
            <div className="divide-y divide-[#2B2438]/[0.05]">
              {placeholderRows.map((num) => (
                <div
                  key={num}
                  className="px-5 py-3.5 flex items-center justify-between gap-3 select-none"
                  aria-label="Hidden competitor entry"
                >
                  <div className="flex items-center gap-3">
                    <span className="w-7 font-mono text-xs font-bold text-[#5E5470]/60 tabular-nums">
                      #?
                    </span>
                    <div className="space-y-1.5 blur-[4px] opacity-60">
                      <div className="h-3 w-28 rounded-full bg-[#DCD1FF]" />
                      <div className="h-2.5 w-16 rounded-full bg-[#C5E5FF]" />
                    </div>
                  </div>
                  <div className="blur-[4px] opacity-60 text-right space-y-1.5">
                    <div className="h-3 w-12 rounded-full bg-[#FFC9DE] ml-auto" />
                    <div className="h-2.5 w-16 rounded-full bg-[#C5F1DD] ml-auto" />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            /* Revealed Final Rankings */
            <div className="divide-y divide-[#2B2438]/[0.06]">
              {room.rankings.map((entry) => (
                <div
                  key={entry.playerId}
                  className={`px-5 py-3.5 flex items-center justify-between gap-3 ${
                    entry.isCurrentUser ? 'bg-[#FFC9DE]/25' : ''
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-8 h-8 rounded-xl font-display font-bold text-sm flex items-center justify-center shrink-0 tabular-nums ${
                        entry.rank === 1
                          ? 'bg-[#FFE28A] text-[#6B4B16]'
                          : entry.rank === 2
                          ? 'bg-[#E5E8F5] text-[#3A4366]'
                          : entry.rank === 3
                          ? 'bg-[#FFD6BB] text-[#8A3B12]'
                          : 'bg-[#F4F1FA] text-[#5E5470]'
                      }`}
                    >
                      {entry.rank}
                    </span>
                    <div className="min-w-0">
                      <p className="font-bold text-sm text-[#2B2438] truncate">
                        {entry.playerName}
                        {entry.isCurrentUser ? ' (You)' : ''}
                      </p>
                      <p className="text-[11px] font-semibold text-[#5E5470] tabular-nums">
                        {entry.reactionMs} ms avg ·{' '}
                        {entry.payoutStatus === 'credited'
                          ? 'Credited to balance (Demo)'
                          : entry.prizeNano > 0
                          ? 'Payout pending'
                          : 'Verified'}
                      </p>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <span className="font-mono font-bold text-sm tabular-nums text-[#2B2438] block">
                      {entry.score} pts
                    </span>
                    {entry.prizeNano > 0 ? (
                      <span className="text-xs font-bold text-[#1E8A62] tabular-nums inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                        <span>+{formatCurrency(entry.prizeNano, 0)}</span>
                      </span>
                    ) : (
                      <span className="text-[11px] text-[#5E5470]">—</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
