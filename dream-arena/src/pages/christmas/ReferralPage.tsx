import { arenaFetch } from '../../lib/arenaFetch';
import React, { useEffect, useState } from 'react';
import { useTonAddress } from '@tonconnect/ui-react';
import { referralLink } from '../../../server/arenaPolicy';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Copy, Share2, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import {
  CURRENCY_CONFIG,
  TOURNAMENT_TIERS,
  formatCurrency,
} from '../../config/tournamentConfig';
import { useChristmasDemo, ReferralAccountType } from '../../contexts/ChristmasDemoContext';
import { ClayGiftIllustration } from '../../components/ChristmasDecor';

export default function ReferralPage() {
  const navigate = useNavigate();
  const {
    referralAccountType,
    referralCode,
    totalInvited,
    eligibleEntries,
    referralActivity,
    createOrUpdateReferralCode,
  } = useChristmasDemo();

  const address = useTonAddress();
  const [liveAccount, setLiveAccount] = useState<{ referralCode: string; referralRole: ReferralAccountType } | null>(null);
  const [codeDraft, setCodeDraft] = useState(referralCode);
  useEffect(() => {
    if (!address) { setLiveAccount(null); return; }
    let cancelled = false;
    arenaFetch(`/api/christmas/wallet?address=${encodeURIComponent(address)}`)
      .then(r => r.ok ? r.json() : null)
      .then(d => { if (!cancelled && d?.wallet) { setLiveAccount(d.wallet); setCodeDraft(d.wallet.referralCode); } })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [address]);
  const effectiveCode = address ? liveAccount?.referralCode || '' : referralCode;
  const effectiveRole = address ? liveAccount?.referralRole || 'standard' : referralAccountType;
  const personalLink = referralLink(window.location.origin + import.meta.env.BASE_URL, effectiveCode, effectiveRole);

  const settledNano = referralActivity
    .filter((i) => i.status === 'settled')
    .reduce((sum, i) => sum + i.rewardNano, 0);

  const pendingNano = referralActivity
    .filter((i) => i.status === 'pending_finalization')
    .reduce((sum, i) => sum + i.rewardNano, 0);

  const handleSaveCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (address) {
      try {
        const response = await arenaFetch('/api/christmas/referral/code', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ address, code: codeDraft })
        });
        const data = await response.json();
        if (!response.ok || !data.ok) throw new Error(data.error || 'Could not save code.');
        setLiveAccount(prev => prev ? { ...prev, referralCode: data.referralCode } : prev);
        toast.success('Referral code saved.');
      } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not save code.'); }
      return;
    }
    const res = createOrUpdateReferralCode(codeDraft);
    if (res.ok) toast.success(res.message);
    else toast.error(res.message);
  };

  const handleCopy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${label} copied.`);
    } catch {
      toast.info(text);
    }
  };

  const handleShare = async () => {
    const text = `Join me in the Dream Arena Christmas Tournament preview with my referral code: ${effectiveCode}`;
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({ title: 'Dream Arena Referral', text, url: personalLink });
        return;
      } catch {
        // Fallback to copy
      }
    }
    await handleCopy(personalLink, 'Referral link');
  };

  return (
    <div className="space-y-5 max-w-2xl mx-auto">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => navigate('/wallet')}
          className="min-h-[44px] px-3.5 rounded-2xl clay-btn-secondary text-xs font-bold flex items-center gap-1.5 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Wallet</span>
        </button>
      </div>

      {/* Header Card */}
      <section className="clay-card p-6 flex items-center gap-4 bg-gradient-to-br from-[#FFFFFF] via-[#FFF9FC] to-[#F6F2FF]">
        <ClayGiftIllustration className="w-16 h-16 shrink-0" />
        <div className="space-y-1">
          <p className="text-xs font-bold text-[#6B52C9]">
            {effectiveRole === 'partner' ? 'Gold Partnership' : 'Standard User Account'} · Demo
          </p>
          <h1 className="font-display font-bold text-2xl text-[#2B2438]">
            Referral Program
          </h1>
          <p className="text-xs text-[#5E5470] leading-relaxed">
            Earn <strong>{formatCurrency(TOURNAMENT_TIERS.tier_1.referralRewardPerEntryNano)}</strong> per eligible {TOURNAMENT_TIERS.tier_1.shortLabel} entry and <strong>{formatCurrency(TOURNAMENT_TIERS.tier_5.referralRewardPerEntryNano)}</strong> per eligible {TOURNAMENT_TIERS.tier_5.shortLabel} entry once rooms finalize.
          </p>
        </div>
      </section>

      <section className={`clay-soft p-4 space-y-2 ${effectiveRole === 'partner' ? 'border-2 border-[#D4A64A] bg-[#FFF2C8]' : ''}`}>
        <p className="font-bold text-sm text-[#2B2438]">
          {effectiveRole === 'partner' ? 'Gold Partnership Membership' : 'Standard Membership'}
        </p>
        <p className="text-[11px] text-[#5E5470]">
          Gold partners receive a distinct invitation link. Partnership is assigned by the administrator.
        </p>
      </section>

      {/* Create Referral Code & Personal Link */}
      <section className="clay-card p-5 space-y-4">
        <form onSubmit={handleSaveCode} className="space-y-2">
          <label htmlFor="ref-code-input" className="font-display font-bold text-sm text-[#2B2438] block">
            Create Referral Code
          </label>
          <div className="flex gap-2">
            <input
              id="ref-code-input"
              type="text"
              value={codeDraft}
              onChange={(e) => setCodeDraft(e.target.value.toUpperCase())}
              maxLength={16}
              className="flex-1 min-h-[46px] px-4 rounded-2xl bg-[#FFFCF8] border border-[#2B2438]/15 font-mono font-bold text-sm text-[#2B2438]"
              placeholder="DREAMXMAS26"
            />
            <button
              type="submit"
              className="min-h-[46px] px-5 rounded-2xl clay-btn-primary text-xs font-bold cursor-pointer shrink-0"
            >
              Save
            </button>
          </div>
        </form>

        <div className="space-y-2 pt-2 border-t border-[#2B2438]/[0.06]">
          <span className="font-display font-bold text-sm text-[#2B2438] block">
            Personal Referral Link
          </span>
          <div className="rounded-2xl bg-[#F6F2FF] border border-[#DCD1FF] px-3.5 py-3 font-mono text-xs text-[#2B2438] break-all">
            {personalLink}
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => handleCopy(personalLink, 'Referral link')}
              className="min-h-[44px] rounded-2xl clay-btn-secondary text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Copy Link</span>
            </button>
            <button
              type="button"
              onClick={handleShare}
              className="min-h-[44px] rounded-2xl clay-btn-lavender text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Share</span>
            </button>
          </div>
        </div>
      </section>

      {/* Statistics */}
      <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="clay-soft p-4">
          <span className="text-[11px] font-semibold text-[#5E5470] block">Invited</span>
          <span className="font-display font-bold text-2xl tabular-nums text-[#2B2438]">
            {totalInvited}
          </span>
        </div>
        <div className="clay-soft p-4">
          <span className="text-[11px] font-semibold text-[#5E5470] block">Eligible Entries</span>
          <span className="font-display font-bold text-2xl tabular-nums text-[#2B2438]">
            {eligibleEntries}
          </span>
        </div>
        <div className="clay-soft p-4">
          <span className="text-[11px] font-semibold text-[#5E5470] block">Pending</span>
          <span className="font-display font-bold text-lg tabular-nums text-[#6B52C9]">
            {formatCurrency(pendingNano)}
          </span>
        </div>
        <div className="clay-soft p-4">
          <span className="text-[11px] font-semibold text-[#5E5470] block">Settled</span>
          <span className="font-display font-bold text-lg tabular-nums text-[#1E8A62]">
            {formatCurrency(settledNano)}
          </span>
        </div>
      </section>

      {/* Referral Rewards Ledger */}
      <section className="clay-card overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#2B2438]/[0.07] font-display font-bold text-sm text-[#2B2438]">
          Referral Rewards Activity
        </div>
        <div className="divide-y divide-[#2B2438]/[0.06]">
          {referralActivity.map((item) => (
            <div key={item.id} className="px-5 py-3.5 flex items-center justify-between gap-3">
              <div>
                <p className="font-bold text-sm text-[#2B2438]">{item.inviteeLabel}</p>
                <p className="text-[11px] font-semibold text-[#5E5470]">
                  {item.roomCode} · {item.status === 'settled' ? 'Settled' : 'Pending room finalization'}
                </p>
              </div>
              <span className="font-mono font-bold text-sm tabular-nums text-[#1E8A62]">
                +{formatCurrency(item.rewardNano)}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Partnership Terms */}
      <section className="rounded-2xl bg-[#F6F2FF] border border-[#DCD1FF] p-5 space-y-2 text-xs text-[#3C334D] leading-relaxed">
        <div className="flex items-center gap-2 font-display font-bold text-sm text-[#2B2438]">
          <ShieldCheck className="w-4 h-4 text-[#6B52C9]" aria-hidden="true" />
          <span>Partnership &amp; Anti-Abuse Terms</span>
        </div>
        <p>
          Rewards are funded strictly from <strong>50% of the post-prize remainder</strong> of completed, filled rooms. No referral reward is released from funds still eligible for refund during the 40-day launch window.
        </p>
        <p>
          Self-referrals, duplicate claims, synthetic account rings, and cancelled or refunded entries are disqualified. All payouts remain disabled in this preview pending server-side verification and final review.
        </p>
        <p className="text-[#5E5470]">
          Currency displayed ({CURRENCY_CONFIG.symbol} on {CURRENCY_CONFIG.network}) is configurable.
        </p>
      </section>
    </div>
  );
}
