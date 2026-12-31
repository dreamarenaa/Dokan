import React, { useMemo, useState, useRef } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { motion } from 'motion/react';
import { ArrowLeft, ShieldCheck, Trophy, CheckSquare, Square, AlertTriangle, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import {
  resolveTier,
  centsToGramString,
  TOURNAMENT_RULES_SECTIONS,
} from '../lib/tournamentEngine';
import { useSupabase, getTelegramAuthHeaders } from '../contexts/SupabaseContext';
import { triggerHaptic, triggerHapticNotification } from '../lib/haptic';

export default function TournamentJoin() {
  const { tier: tierParam } = useParams<{ tier: string }>();
  const navigate = useNavigate();
  const { address } = useSupabase();

  const tier = useMemo(() => resolveTier(tierParam || ''), [tierParam]);
  const joinKey=useRef<string|null>(null);
  const [accepted, setAccepted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!tier) {
    return (
      <div className="w-full max-w-md mx-auto px-4 pt-12 pb-28 text-white text-center">
        <p className="text-sm font-black uppercase tracking-wider text-white/70 mb-4">
          Tournament tier not found
        </p>
        <button
          onClick={() => {
            triggerHaptic('light');
            navigate('/games');
          }}
          className="px-5 py-3 rounded-2xl bg-white text-black text-xs font-black uppercase tracking-wider cursor-pointer"
        >
          Back to Arena
        </button>
      </div>
    );
  }

  const handleConfirmJoin = async () => {
    setErrorMsg(null);
    if (!address) {
      toast.error('Please connect your TON wallet first.');
      setErrorMsg('Connect your TON wallet from the home screen before joining a tournament room.');
      triggerHapticNotification('error');
      return;
    }
    if (!accepted) {
      toast.error('Please confirm you agree to the Tournament Rules & Terms.');
      triggerHapticNotification('warning');
      return;
    }

    setSubmitting(true);
    triggerHaptic('heavy');
    try {
      const idempotencyKey = joinKey.current ?? (joinKey.current=crypto.randomUUID());
      const res = await fetch('/api/tournaments/join', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getTelegramAuthHeaders(),
        },
        body: JSON.stringify({
          address,
          tier: tier.id,
          acceptedRules: true,
          idempotencyKey,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok || !data.room?.id) {
        const msg = data.error || 'Could not join tournament room.';
        setErrorMsg(msg);
        toast.error(msg);
        triggerHapticNotification('error');
        return;
      }

      triggerHapticNotification('success');
      toast.success(data.alreadyJoined ? 'Returning to your active room' : `Joined ${data.room.name}!`);
      joinKey.current=null;
      navigate(`/tournament/${data.room.id}`);
    } catch (_e) {
      setErrorMsg('Network error while joining tournament. Please try again.');
      toast.error('Network error while joining tournament.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="w-full max-w-md mx-auto px-4 pt-3 pb-28 text-white font-sans select-none">
      {/* Top Bar */}
      <div className="flex items-center justify-between mb-4">
        <button
          onClick={() => {
            triggerHaptic('light');
            navigate('/games');
          }}
          data-snow-rim="pill"
          className="w-10 h-10 rounded-xl bg-[#121215] border border-white/10 flex items-center justify-center text-white/80 hover:text-white cursor-pointer"
          aria-label="Back to games"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>

        <div className="text-center">
          <h1 className="text-sm font-black uppercase tracking-tight text-white">
            Rules &amp; Confirmation
          </h1>
        </div>

        <div className="w-10" />
      </div>

      {/* Entry Summary Card */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="rounded-[22px] border p-4 mb-4 bg-[#111113]"
        style={{ borderColor: `${tier.accentColor}33` }}
      >
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2.5">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center border"
              style={{ backgroundColor: `${tier.accentColor}15`, borderColor: `${tier.accentColor}33` }}
            >
              <Trophy className="w-5 h-5" style={{ color: tier.accentColor }} />
            </div>
            <div>
              <h2 className="text-sm font-black uppercase tracking-tight text-white">{tier.title}</h2>
              <p className="text-[10px] font-bold text-white/45">100 Unique Players &bull; Single Attempt</p>
            </div>
          </div>

          <div className="text-right">
            <div className="text-[8px] font-black uppercase tracking-wider text-white/35">Total Entry</div>
            <div className="text-base font-black" style={{ color: tier.accentColor }}>
              {centsToGramString(tier.entryCents)} GRAM
            </div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 pt-3 border-t border-white/[0.06] text-center">
          <div className="bg-black/40 rounded-xl p-2 border border-white/[0.05]">
            <div className="text-[7.5px] font-black uppercase tracking-wider text-white/40">Prize Stake</div>
            <div className="text-[11px] font-black text-white mt-0.5">{centsToGramString(tier.baseStakeCents)} GRAM</div>
          </div>
          <div className="bg-black/40 rounded-xl p-2 border border-white/[0.05]">
            <div className="text-[7.5px] font-black uppercase tracking-wider text-white/40">Arena Fee</div>
            <div className="text-[11px] font-black text-white mt-0.5">{centsToGramString(tier.platformFeeCents)} GRAM</div>
          </div>
          <div className="bg-black/40 rounded-xl p-2 border border-white/[0.05]">
            <div className="text-[7.5px] font-black uppercase tracking-wider text-white/40">Prize Pool</div>
            <div className="text-[11px] font-black text-white mt-0.5">{centsToGramString(tier.prizePoolCents)} GRAM</div>
          </div>
        </div>

        <div className="grid grid-cols-4 gap-1.5 mt-3">
          {tier.prizeSlots.map((slot) => (
            <div key={slot.label} className="bg-black/30 rounded-lg px-1.5 py-1.5 text-center border border-white/[0.04]">
              <div className="text-[7px] font-black uppercase text-white/40 truncate">{slot.label}</div>
              <div className="text-[10px] font-black text-white mt-0.5">
                {centsToGramString(slot.amountCents)}
                {slot.rankEnd > slot.rankStart ? ' ea' : ''}
              </div>
            </div>
          ))}
        </div>

        <div className="mt-3 flex items-center justify-between text-[9px] font-bold text-white/50 bg-black/30 rounded-xl px-3 py-2 border border-white/[0.04]">
          <span className="flex items-center gap-1">
            <Sparkles className="w-3 h-3 text-white" />
            Referral Reward (on completion)
          </span>
          <span className="text-white font-black">{centsToGramString(tier.referralRewardCents)} GRAM</span>
        </div>
      </motion.div>

      {/* English Rules & Terms (All 14 Sections) */}
      <div className="rounded-[22px] border border-white/10 bg-[#111113] p-4 mb-4">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-xs font-black uppercase tracking-wider text-white">
            Official Rules &amp; Terms ({TOURNAMENT_RULES_SECTIONS.length} Sections)
          </h3>
          <span className="text-[9px] font-bold uppercase text-white/35">Scroll to read</span>
        </div>

        <div className="max-h-[280px] overflow-y-auto pr-2 space-y-3 text-left scrollbar-thin">
          {TOURNAMENT_RULES_SECTIONS.map((section) => (
            <div key={section.number} className="border-b border-white/[0.05] pb-2.5 last:border-b-0 last:pb-0">
              <div className="text-[10.5px] font-black uppercase tracking-wide text-white/90 mb-1">
                {section.number}. {section.title}
              </div>
              <p className="text-[10.5px] leading-relaxed text-white/55 font-medium">
                {section.body}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Acceptance Checkbox */}
      <button
        type="button"
        onClick={() => {
          triggerHaptic('light');
          setAccepted((prev) => !prev);
          setErrorMsg(null);
        }}
        className="w-full flex items-start gap-3 text-left p-3.5 rounded-2xl bg-[#111113] border border-white/10 hover:border-white/25 transition-colors mb-4 cursor-pointer"
      >
        {accepted ? (
          <CheckSquare className="w-5 h-5 text-white shrink-0 mt-0.5" />
        ) : (
          <Square className="w-5 h-5 text-white/35 shrink-0 mt-0.5" />
        )}
        <span className="text-[11px] font-bold text-white/85 leading-snug">
          I have read and agree to the Dream Arena Tournament Rules &amp; Terms, including the Disconnection Policy (1 free retry), Room Extension &amp; Refund Policy (50% threshold / 72h once / 100% refund), and entry fee of {centsToGramString(tier.entryCents)} GRAM.
        </span>
      </button>

      {errorMsg && (
        <div className="mb-4 flex items-start gap-2.5 p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-[11px] font-medium leading-relaxed">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Confirm & Join CTA */}
      <button
        type="button"
        onClick={handleConfirmJoin}
        disabled={submitting || !accepted}
        className={`w-full py-4 rounded-2xl text-xs font-black uppercase tracking-widest transition-all cursor-pointer border ${
          accepted && !submitting
            ? 'bg-white text-black border-white active:scale-[0.98]'
            : 'bg-white/10 text-white/35 border-white/10 cursor-not-allowed'
        }`}
      >
        {submitting
          ? 'Joining Tournament Room...'
          : `Confirm & Join (${centsToGramString(tier.entryCents)} GRAM)`}
      </button>
    </div>
  );
}
