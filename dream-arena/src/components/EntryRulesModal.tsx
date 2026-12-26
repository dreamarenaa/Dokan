import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle, CheckCircle2, ShieldAlert, X } from 'lucide-react';
import {
  CURRENCY_CONFIG,
  TOURNAMENT_POLICY,
  TOURNAMENT_TIERS,
  formatCurrency,
} from '../config/tournamentConfig';
import type { TournamentRoom } from '../contexts/ChristmasDemoContext';

interface EntryRulesModalProps {
  tournament: TournamentRoom | null;
  fullPage?: boolean;
  busy?: boolean;
  walletBalanceNano: number;
  walletConnected: boolean;
  isOfflineSimulated: boolean;
  onClose: () => void;
  onConfirmEnter: (tournamentId: string, acceptedTerms: boolean) => void;
  onConnectWallet: () => void;
}

export default function EntryRulesModal({
  tournament,
  fullPage = false,
  busy = false,
  walletBalanceNano,
  walletConnected,
  isOfflineSimulated,
  onClose,
  onConfirmEnter,
  onConnectWallet,
}: EntryRulesModalProps) {
  const [accepted, setAccepted] = useState(false);

  const tier = tournament ? TOURNAMENT_TIERS[tournament.tierId] : null;
  const hasEnough = tier ? walletBalanceNano >= tier.entryFeeNano : false;

  const handleClose = () => {
    setAccepted(false);
    onClose();
  };

  return (
    <AnimatePresence>
      {tournament && tier && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className={fullPage ? "w-full" : "fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#2B2438]/40 backdrop-blur-sm p-0 sm:p-4"}
          onClick={fullPage ? undefined : handleClose}
          role={fullPage ? "region" : "dialog"}
          aria-modal={fullPage ? undefined : true}
          aria-labelledby="entry-modal-title"
        >
          <motion.div
            initial={{ opacity: 0, y: 28, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.98 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className={fullPage ? "arena-rules-page w-full max-w-3xl mx-auto p-5 sm:p-8 rounded-3xl" : "w-full sm:max-w-lg max-h-[88dvh] overflow-y-auto bg-[#FFFCF8] rounded-t-[28px] sm:rounded-[28px] p-5 sm:p-6 shadow-2xl border border-[#2B2438]/10 text-[#2B2438]"}
          >
            {/* Mobile Drag Handle */}
            <div className="w-10 h-1.5 bg-[#DCD1FF] rounded-full mx-auto mb-4 sm:hidden" />

            <div className="flex items-start justify-between gap-3 mb-4">
              <div>
                <p className="text-xs font-bold text-[#6B52C9]">
                  {tier.title} · {tier.gameName} · {tournament.roomCode}
                </p>
                <h2 id="entry-modal-title" className="font-display font-bold text-xl text-[#2B2438] mt-0.5">
                  Review Rules & Entry Terms
                </h2>
              </div>
              <button
                type="button"
                onClick={handleClose}
                className="min-w-[40px] min-h-[40px] rounded-xl bg-[#DCD1FF]/35 hover:bg-[#DCD1FF]/60 flex items-center justify-center text-[#2B2438] cursor-pointer"
                aria-label="Close entry rules"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Demo Preview Banner */}
            <div className="rounded-2xl bg-[#FFF4DC] border border-[#E7C98B]/55 p-3.5 text-xs text-[#6B4B16] mb-4 flex gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <p className="leading-relaxed">
                Entry is deducted from your verified internal {CURRENCY_CONFIG.symbol} balance after confirmation.
              </p>
            </div>

            {/* Key Entry Figures */}
            <div className="grid grid-cols-3 gap-2.5 mb-4">
              <div className="rounded-2xl bg-white border border-[#2B2438]/[0.07] p-3">
                <span className="text-[11px] font-semibold text-[#5E5470] block">Entry Fee</span>
                <span className="font-display font-bold text-base tabular-nums text-[#2B2438]">
                  {formatCurrency(tier.entryFeeNano)}
                </span>
              </div>
              <div className="rounded-2xl bg-white border border-[#2B2438]/[0.07] p-3">
                <span className="text-[11px] font-semibold text-[#5E5470] block">Prize Pool</span>
                <span className="font-display font-bold text-base tabular-nums text-[#1E8A62]">
                  {formatCurrency(tier.prizePoolNano, 0)}
                </span>
              </div>
              <div className="rounded-2xl bg-white border border-[#2B2438]/[0.07] p-3">
                <span className="text-[11px] font-semibold text-[#5E5470] block">Capacity</span>
                <span className="font-display font-bold text-base tabular-nums text-[#2B2438]">
                  {tournament.filledCount}/{tournament.capacity}
                </span>
              </div>
            </div>

            {/* Prize Distribution */}
            <div className="rounded-2xl bg-white border border-[#2B2438]/[0.07] p-4 mb-4">
              <h3 className="font-display font-bold text-sm text-[#2B2438] mb-2.5">
                Prize Distribution ({formatCurrency(tier.prizePoolNano, 0)} Pool)
              </h3>
              <div className="divide-y divide-[#2B2438]/[0.06] text-xs">
                {tier.prizes.map((row) => (
                  <div key={row.label} className="flex items-center justify-between py-2">
                    <span className="font-semibold text-[#5E5470]">{row.label}</span>
                    <span className="font-mono font-bold tabular-nums text-[#2B2438]">
                      {formatCurrency(row.amountNanoEach, 0)}
                      {row.ranks.length > 1 ? ' each' : ''}
                    </span>
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-[#5E5470] mt-2.5 leading-relaxed">
                From the remaining {formatCurrency(tier.remainderNano, 0)} after prizes per filled room:{' '}
                <strong>{TOURNAMENT_POLICY.remainderSplit.referralPoolPercent}%</strong> supports Official Partner &amp; Referral rewards ({formatCurrency(tier.referralRewardPerEntryNano)} per eligible entry) and{' '}
                <strong>{TOURNAMENT_POLICY.remainderSplit.platformPercent}%</strong> supports Dream Arena.
              </p>
            </div>

            {/* Mandatory Terms Summary */}
            <div className="rounded-2xl bg-[#F6F2FF] border border-[#DCD1FF] p-4 mb-4 space-y-2 text-xs text-[#3C334D] leading-relaxed">
              <p>
                <strong>Room Deadline &amp; Refunds:</strong> Rooms have up to {TOURNAMENT_POLICY.launchWindowDays} days to reach {TOURNAMENT_POLICY.capacity} players. Under normal conditions, refunds are <strong>not</strong> issued before this window closes. Any room still unfilled after 40 days is cancelled and <strong>100% of entry fees</strong> are refunded to internal balance.
              </p>
              <p>
                <strong>One Official Attempt:</strong> Each entry grants exactly <strong>1 official {tier.gameName} attempt</strong>. You cannot pick the best score from multiple tries.
              </p>
              <p>
                <strong>Hidden Scores &amp; Verification:</strong> Other players&apos; records remain hidden until all 100 valid records are verified server-side. Only verified results receive prizes.
              </p>
              <p>
                <strong>Tie-Breaker (Configurable):</strong> {TOURNAMENT_POLICY.tieBreakerRule.label}
              </p>
              <p className="flex items-start gap-1.5 text-[11px] text-[#5E5470] pt-1">
                <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#6B52C9]" aria-hidden="true" />
                <span>{TOURNAMENT_POLICY.restrictedJurisdictionsNotice}</span>
              </p>
            </div>

            {/* Acceptance Checkbox */}
            <label className="flex items-start gap-3 p-3 rounded-2xl bg-white border border-[#2B2438]/10 cursor-pointer mb-4">
              <input
                type="checkbox"
                checked={accepted}
                onChange={(e) => setAccepted(e.target.checked)}
                className="w-5 h-5 mt-0.5 accent-[#D95D91] rounded shrink-0 cursor-pointer"
              />
              <span className="text-xs text-[#2B2438] leading-snug">
                I understand the refund policy and the single official attempt rule (Terms {TOURNAMENT_POLICY.termsVersion}).
              </span>
            </label>

            {isOfflineSimulated && (
              <p className="text-xs font-semibold text-[#8A3B12] bg-[#FFD6BB]/55 rounded-xl px-3 py-2 mb-3">
                You are in Offline Demo mode. Switch to Online Demo in the top bar to enter a room.
              </p>
            )}

            {!walletConnected ? (
              <button
                type="button"
                onClick={onConnectWallet}
                className="w-full min-h-[48px] rounded-2xl clay-btn-lavender font-bold text-sm cursor-pointer"
              >
                Connect Wallet to Enter
              </button>
            ) : !hasEnough ? (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#9E2A5C] text-center">
                  Balance ({formatCurrency(walletBalanceNano)}) is lower than {formatCurrency(tier.entryFeeNano)}. Use Wallet to add funds.
                </p>
                <button
                  type="button"
                  onClick={handleClose}
                  className="w-full min-h-[48px] rounded-2xl clay-btn-secondary font-bold text-sm cursor-pointer"
                >
                  Close
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={!accepted || isOfflineSimulated || busy}
                onClick={() => {
                  onConfirmEnter(tournament.id, accepted);
                  setAccepted(false);
                }}
                className="w-full min-h-[48px] rounded-2xl clay-btn-primary font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                <span>Confirm Entry · {formatCurrency(tier.entryFeeNano)}</span>
              </button>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
