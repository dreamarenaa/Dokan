import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  ArrowLeft,
  Clock,
  Users,
  Lock,
  CheckCircle2,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import { toast } from 'sonner';
import { useSupabase, getTelegramAuthHeaders } from '../contexts/SupabaseContext';
import { triggerHaptic, triggerHapticNotification } from '../lib/haptic';
import {
  TOURNAMENT_TIERS,
  formatRankingTime,
  type TournamentTierId,
} from '../lib/tournamentEngine';
import { getTournamentTierIconPath } from '../lib/christmasIcons';
import { LoadingDots } from '../components/SplashScreen';
import CupAndBooGame from '../components/CupAndBooGame';

function formatCountdown(expiresAt: number, nowMs: number): string {
  const diff = Math.max(0, expiresAt - nowMs);
  const totalSec = Math.floor(diff / 1000);
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatExpiryDate(expiresAt: number): string {
  try {
    return new Date(expiresAt).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export default function TournamentRoom() {
  const { roomId } = useParams<{ roomId: string }>();
  const navigate = useNavigate();
  const { address, refreshProfile, isAuthReady } = useSupabase();

  const [loading, setLoading] = useState(true);
  const [roomData, setRoomData] = useState<any>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(Date.now());
  const [finishedThisSession, setFinishedThisSession] = useState(false);
  const [claimingPrize, setClaimingPrize] = useState(false);

  const fetchRoom = useCallback(async () => {
    if (!roomId || !address || !isAuthReady) {setLoading(false);setErrorMsg('Verified wallet and Telegram session required.');return;}
    try {
      const qs = address ? `?address=${encodeURIComponent(address)}` : '';
      const res = await fetch(`/api/tournaments/room/${encodeURIComponent(roomId)}${qs}`);
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || 'Tournament room not found.');
        return;
      }
      setRoomData(data);
      setErrorMsg(null);
    } catch (_e) {
      setErrorMsg('Unable to load tournament room.');
    } finally {
      setLoading(false);
    }
  }, [roomId, address, isAuthReady]);

  useEffect(() => {
    fetchRoom();
    const poll = setInterval(fetchRoom, 15000);
    return () => clearInterval(poll);
  }, [fetchRoom]);

  useEffect(() => {
    const tick = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(tick);
  }, []);

  const handleOfficialFinalized = useCallback(
    async (summary: { score: number; level: number; durationMs: number; reason: string }) => {
      setFinishedThisSession(true);
      toast.success(`Well played! Final score: ${summary.score}`);
      triggerHapticNotification('success');
      await fetchRoom();
    },
    [fetchRoom]
  );

  const handleDisconnectHandled = useCallback(
    async (action: 'retry_granted' | 'finalized') => {
      if (action === 'retry_granted') {
        toast.info('Connection interrupted. 1 free retry is available from Level 1.');
      } else {
        toast.info('Second disconnection recorded. Your last valid score was submitted.');
      }
      await fetchRoom();
    },
    [fetchRoom]
  );

  const handleClaimTournamentPrize = useCallback(async () => {
    if (!roomId || !address || claimingPrize) return;
    triggerHaptic('heavy');
    setClaimingPrize(true);
    try {
      const res = await fetch('/api/tournaments/claim-prize', {
        method: 'POST',
        headers: getTelegramAuthHeaders(),
        body: JSON.stringify({ roomId, address }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        toast.error(data.error || 'Could not claim tournament prize.');
        return;
      }
      triggerHapticNotification('success');
      toast.success(`+${data.amountGram} GRAM credited to your internal wallet!`);
      await fetchRoom();
      refreshProfile();
    } catch {
      toast.error('Network error while claiming prize.');
    } finally {
      setClaimingPrize(false);
    }
  }, [roomId, address, claimingPrize, fetchRoom, refreshProfile]);

  if (loading) {
    return (
      <div className="w-full max-w-md mx-auto px-4 pt-24 flex items-center justify-center">
        <LoadingDots size="md" label="Loading tournament room" />
      </div>
    );
  }

  if (errorMsg || !roomData?.room) {
    return (
      <div className="w-full max-w-md mx-auto px-4 pt-16 text-center text-white">
        <p className="text-sm font-black uppercase tracking-wider text-white/70 mb-4">
          {errorMsg || 'Room unavailable'}
        </p>
        <button
          onClick={() => {
            triggerHaptic('light');
            navigate('/games');
          }}
          className="px-5 py-3 rounded-2xl bg-[#ef8a8a] text-black text-xs font-black uppercase tracking-wider cursor-pointer"
        >
          Back to Tournaments
        </button>
      </div>
    );
  }

  const room = roomData.room;
  const tier = roomData.tier;
  const leaderboard: any[] = roomData.leaderboard || [];
  const progressPct = Math.min(100, (room.playersJoined / room.maxPlayers) * 100);
  const canPlayAttempt = room.status === 'active' && room.userJoined && !room.userSubmitted;
  const canReenter = room.userSubmitted;

  const tierConfig = TOURNAMENT_TIERS[room.tierId as TournamentTierId];
  const accentColor = tierConfig?.accentColor || '#0ea5e9';

  const statusColor =
    room.status === 'completed'
      ? '#0ea5e9'
      : room.status === 'refunded'
      ? '#ff637e'
      : accentColor;

  return (
    <div className="w-full max-w-md mx-auto px-4 pt-3 pb-28 text-white font-sans select-none">
      {/* Header Bar */}
      <div className="flex items-center justify-between mb-4">
        <button
          onClick={() => {
            triggerHaptic('light');
            navigate('/games');
          }}
          className="w-10 h-10 rounded-xl bg-[#121215] border border-white/10 flex items-center justify-center text-white/80 hover:text-white cursor-pointer"
          aria-label="Back to games"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>

        <div className="text-center">
          <span className="text-[9px] font-black uppercase tracking-[0.18em] text-white/40">
            Room ID: {room.id}
          </span>
          <h1 className="text-sm font-black uppercase tracking-tight text-white flex items-center justify-center gap-1.5">
            <img
              src={getTournamentTierIconPath(room.tierId)}
              alt=""
              className="w-5 h-5 object-contain shrink-0 select-none"
              draggable={false}
            />
            <span>{room.name}</span>
          </h1>
        </div>

        <button
          onClick={() => {
            triggerHaptic('light');
            fetchRoom();
          }}
          className="w-10 h-10 rounded-xl bg-[#121215] border border-white/10 flex items-center justify-center text-white/70 hover:text-white cursor-pointer"
          aria-label="Refresh room"
        >
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>

      {/* Prize Pool & Tournament Header Card (Play button is integrated inside this card) */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        data-no-snow="true"
        className="rounded-[24px] border p-4 mb-4 relative overflow-hidden"
        style={{
          borderColor: `${accentColor}40`,
          background: '#111113',
        }}
      >
        <div className="flex items-center justify-between mb-3 relative z-10">
          <span
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[9px] font-black uppercase tracking-widest border"
            style={{
              color: statusColor,
              borderColor: `${statusColor}40`,
              backgroundColor: `${statusColor}14`,
            }}
          >
            {room.status}
          </span>

          <div className="flex items-center gap-1.5 text-[10px] font-black font-mono text-white/80">
            <Clock className="w-3.5 h-3.5 text-white/50" />
            <span>
              {room.status === 'active'
                ? formatCountdown(room.expiresAt, nowMs)
                : room.status.toUpperCase()}
            </span>
          </div>
        </div>

        <div className="flex items-center justify-between text-[10px] font-black uppercase text-white/50 mb-1.5 relative z-10">
          <span className="flex items-center gap-1">
            <Users className="w-3 h-3" />
            {room.playersJoined} / {room.maxPlayers} Joined
          </span>
          <span>{room.submittedCount} Records Submitted</span>
        </div>

        <div className="h-2 rounded-full bg-white/10 overflow-hidden mb-3 relative z-10">
          <div
            className="h-full rounded-full transition-all duration-500"
            style={{ width: `${progressPct}%`, backgroundColor: accentColor }}
          />
        </div>

        {/* User Personal Standing */}
        <div className="grid grid-cols-3 gap-2 pt-3 border-t border-white/[0.06] text-center relative z-10">
          <div className="bg-black/35 rounded-xl p-2 border border-white/[0.04]">
            <div className="text-[7.5px] font-black uppercase text-white/40">Your Rank</div>
            <div className="text-xs font-black text-white mt-0.5">
              {room.userRank ? `#${room.userRank}` : '—'}
            </div>
          </div>
          <div className="bg-black/35 rounded-xl p-2 border border-white/[0.04]">
            <div className="text-[7.5px] font-black uppercase text-white/40">Your Score</div>
            <div className="text-xs font-black mt-0.5 text-white">
              {room.userScore !== null ? `${room.userScore} PTS` : 'Not Played'}
            </div>
          </div>
          <div className="bg-black/35 rounded-xl p-2 border border-white/[0.04]">
            <div className="text-[7.5px] font-black uppercase text-white/40">
              {room.status === 'completed'
                ? room.userPrizeClaimed
                  ? 'Prize Claimed'
                  : 'Prize Earned'
                : 'Prize Pool'}
            </div>
            <div className="text-xs font-black text-white mt-0.5">
              {room.status === 'completed'
                ? `${room.userPrizeGram} GRAM`
                : `${room.prizePoolGram} GRAM`}
            </div>
          </div>
        </div>

        {/* Prize Breakdown */}
        {tier?.prizeSlots && (
          <div className="grid grid-cols-4 gap-1.5 mt-3 relative z-10">
            {tier.prizeSlots.map((slot: any) => (
              <div
                key={slot.label}
                className="bg-black/30 rounded-lg px-1.5 py-1.5 text-center border border-white/[0.04]"
              >
                <div className="text-[7px] font-black uppercase text-white/40 truncate">{slot.label}</div>
                <div className="text-[10px] font-black text-white mt-0.5">
                  {slot.amountGram}
                  {slot.rankEnd > slot.rankStart ? ' ea' : ''}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Extended deadline indicator when room auto-extended once (+72h) */}
        {room.extendedOnce && room.status === 'active' && (
          <div className="mt-3 rounded-xl bg-white/[0.05] border border-white/15 px-3 py-2 flex items-center justify-between text-[9.5px] font-bold text-white/80 relative z-10">
            <span className="uppercase tracking-wider">Extended once (+72h)</span>
            <span className="font-mono text-white/60">Ends {formatExpiryDate(room.expiresAt)}</span>
          </div>
        )}

        {/* Free retry indicator after 1st disconnect */}
        {canPlayAttempt && room.disconnectCount === 1 && (
          <div className="mt-3 rounded-xl bg-white/[0.06] border border-white/20 px-3 py-2 text-[9.5px] font-bold text-white/85 relative z-10">
            1 free retry remaining — restarting officially begins at Level 1, Score 0, Time 0.
          </div>
        )}

        {/* Cup & Boo Official Tournament Game INTEGRATED INSIDE THE PRIZE POOL CARD */}
        <div className="mt-4 pt-3 border-t border-white/[0.06] relative z-10">
          {(canPlayAttempt || finishedThisSession) && room.status === 'active' && room.userJoined && (
            <div className="mb-3">
              <CupAndBooGame
                mode="tournament"
                roomId={room.id}
                address={address}
                initialDisconnectCount={room.disconnectCount ?? 0}
                onOfficialFinalized={handleOfficialFinalized}
                onDisconnectHandled={handleDisconnectHandled}
                onBack={() => navigate('/games')}
              />
            </div>
          )}

          {canReenter && (
            <div
              className="rounded-xl border p-3 flex items-center justify-between gap-3 bg-black/40"
              style={{ borderColor: `${accentColor}40` }}
            >
              <div className="flex items-center gap-2 text-left">
                <CheckCircle2 className="w-4 h-4 shrink-0" style={{ color: accentColor }} />
                <div>
                  <div className="text-[10px] font-black uppercase text-white">Attempt Recorded</div>
                  <div className="text-[9.5px] font-semibold text-white/55">
                    You can join another room in this tier right away.
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  navigate(`/tournament/join/${room.tierSlug}`);
                }}
                className="px-3.5 py-2 rounded-xl bg-white text-black text-[10px] font-black uppercase tracking-wider shrink-0 flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Re-Enter
              </button>
            </div>
          )}
        </div>
      </motion.div>

      {/* Leaderboard (Placed directly below the Prize Pool card per user instruction) */}
      <div className="rounded-[24px] border border-white/10 bg-[#111113] p-4">
        <div className="flex items-center justify-between mb-3.5">
          <div className="flex items-center gap-2">
            <img
              src={getTournamentTierIconPath(room.tierId)}
              alt=""
              className="w-5 h-5 object-contain shrink-0 select-none"
              draggable={false}
            />
            <h2 className="text-xs font-black uppercase tracking-wider text-white">
              Leaderboard ({leaderboard.length})
            </h2>
          </div>

          {room.status === 'active' && (
            <span className="inline-flex items-center gap-1 text-[8.5px] font-black uppercase tracking-wider text-white/45">
              <Lock className="w-2.5 h-2.5" />
              Other scores hidden
            </span>
          )}
        </div>

        {leaderboard.length === 0 ? (
          <p className="text-center text-[11px] font-semibold text-white/40 py-6">
            Waiting for players to enter this room.
          </p>
        ) : (
          <div className="space-y-2">
            {leaderboard.map((row, idx) => {
              const pos: number | null = typeof row.position === 'number' ? row.position : null;
              const isFirst = pos === 1;
              const isSecond = pos === 2;
              const isThird = pos === 3;
              const isTop3 = pos !== null && pos >= 1 && pos <= 3;
              const isNext7 = pos !== null && pos >= 4 && pos <= 10;

              const rowSurfaceClass = isFirst
                ? 'bg-amber-400/[0.11] border-amber-300/45 py-3'
                : isSecond
                ? 'bg-slate-200/[0.09] border-slate-200/35 py-3'
                : isThird
                ? 'bg-orange-400/[0.09] border-orange-300/35 py-3'
                : isNext7
                ? 'bg-white/[0.045] border-white/15 py-2.5'
                : 'bg-black/35 border-white/[0.06] py-2.5';

              const badgeClass = isFirst
                ? 'bg-amber-300 text-black border border-amber-200'
                : isSecond
                ? 'bg-slate-200 text-black border border-white/60'
                : isThird
                ? 'bg-orange-300 text-black border border-orange-200'
                : isNext7
                ? 'bg-white/12 text-white border border-white/20'
                : 'bg-white/[0.05] text-white/55 border border-white/10';

              const tierLabel = isFirst
                ? '1st Place'
                : isSecond
                ? '2nd Place'
                : isThird
                ? '3rd Place'
                : isNext7
                ? 'Prize Zone'
                : null;

              const tierLabelClass = isFirst
                ? 'text-amber-300'
                : isSecond
                ? 'text-slate-200'
                : isThird
                ? 'text-orange-300'
                : 'text-white/65';

              return (
                <div
                  key={`${row.displayTag}-${idx}`}
                  className={`flex items-center justify-between rounded-2xl px-3 border transition-colors ${rowSurfaceClass} ${
                    row.isSelf ? 'ring-1 ring-white/55' : ''
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-8 h-8 rounded-xl flex items-center justify-center text-[11px] font-black font-mono shrink-0 ${badgeClass}`}
                    >
                      {pos !== null ? (
                        isTop3 ? (
                          <span className="flex items-center justify-center leading-none">{pos}</span>
                        ) : (
                          pos
                        )
                      ) : (
                        '—'
                      )}
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className={`font-black font-mono text-white truncate ${isTop3 ? 'text-[12px]' : 'text-[11px]'}`}>
                          {row.displayTag}
                        </span>
                        {row.isSelf && (
                          <span className="px-1.5 py-0.5 rounded-md bg-white text-black text-[7px] font-black uppercase tracking-wider leading-none shrink-0">
                            You
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        {tierLabel && (
                          <span className={`text-[8px] font-black uppercase tracking-wider ${tierLabelClass}`}>
                            {tierLabel}
                          </span>
                        )}
                        {tierLabel && <span className="text-white/20 text-[8px]">•</span>}
                        <span className="text-[8px] font-bold uppercase tracking-wide text-white/40">
                          {row.submitted
                            ? row.isSharedRank
                              ? 'Shared Rank'
                              : 'Submitted'
                            : 'Pending'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="text-right shrink-0 ml-2">
                    {row.scoreMasked ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-black text-white/45 blur-[3.5px] select-none">
                        888 PTS
                      </span>
                    ) : row.submitted ? (
                      <div>
                        <span className={`font-black font-mono text-white ${isTop3 ? 'text-[12px]' : 'text-[11px]'}`}>
                          {row.score} PTS
                        </span>
                        {typeof row.durationMs === 'number' && (
                          <div className="text-[8px] font-mono font-bold text-white/40">
                            {formatRankingTime(row.durationMs, leaderboard.some(other=>other!==row&&other.score===row.score&&typeof other.durationMs==='number'&&Math.floor(other.durationMs/100)===Math.floor(row.durationMs/100))?2:leaderboard.some(other=>other!==row&&other.score===row.score&&typeof other.durationMs==='number'&&Math.floor(other.durationMs/1000)===Math.floor(row.durationMs/1000))?1:0)}
                          </div>
                        )}
                      </div>
                    ) : (
                      <span className="text-[10px] font-bold text-white/30">—</span>
                    )}

                    {row.prizeCents > 0 && (
                      <div className={`text-[8.5px] font-black mt-0.5 ${isFirst ? 'text-amber-300' : isSecond ? 'text-slate-200' : isThird ? 'text-orange-300' : 'text-white/75'}`}>
                        +{row.prizeGram} GRAM
                      </div>
                    )}

                    {row.isSelf && room.status === 'completed' && row.prizeCents > 0 && (
                      <div className="mt-1.5">
                        {row.suspicious ? (
                          <span className="inline-block px-2 py-0.5 rounded-lg bg-white/10 border border-white/15 text-[8px] font-black uppercase tracking-wider text-white/70">
                            Under Review
                          </span>
                        ) : row.prizeClaimed || room.userPrizeClaimed ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/10 border border-white/15 text-[8px] font-black uppercase tracking-wider text-white">
                            <CheckCircle2 className="w-2.5 h-2.5" />
                            Claimed
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={claimingPrize}
                            onClick={() => void handleClaimTournamentPrize()}
                            className="px-2.5 py-1 rounded-lg bg-white text-black text-[8.5px] font-black uppercase tracking-wider cursor-pointer active:scale-95 transition-transform disabled:opacity-60 whitespace-nowrap"
                          >
                            {claimingPrize ? 'Claiming...' : `Claim +${row.prizeGram}G`}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
