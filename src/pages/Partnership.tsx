import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { ShieldAlert, Crown, Lock } from 'lucide-react';
import { useSupabase, getTelegramAuthHeaders } from '../contexts/SupabaseContext';
import { triggerHaptic, triggerHapticNotification } from '../lib/haptic';
import { toast } from 'sonner';
import { LoadingDots } from '../components/SplashScreen';

export default function Partnership() {
  const { address, isAuthReady } = useSupabase();
  const [loading, setLoading] = useState(true);
  const [partnerData, setPartnerData] = useState<any>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as any });
  }, []);

  useEffect(() => {
    if(!isAuthReady){setLoading(false);setPartnerData(null);return;}
    let active = true;
    const verifyPartner = async () => {
      setLoading(true);
      try {
        const qs = address ? `?address=${encodeURIComponent(address)}` : '';
        const res = await fetch(`/api/partnership/status${qs}`, {
          headers: getTelegramAuthHeaders(),
        });
        const data = await res.json();
        if (active) {
          setPartnerData(data);
        }
      } catch (_e) {
        if (active) {
          setPartnerData({ ok: false, isPartner: false, status: 'error' });
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    verifyPartner();
    return () => {
      active = false;
    };
  }, [address,isAuthReady]);

  if (loading) {
    return (
      <div className="w-full max-w-md mx-auto mt-[64px] pb-28 flex items-center justify-center">
        <LoadingDots size="md" label="Verifying partner credentials" />
      </div>
    );
  }

  // Server-verified gate: connecting a wallet alone NEVER grants Official Golden Partner access
  if (!partnerData?.isPartner) {
    return (
      <div className="w-full max-w-md mx-auto mt-[28px] px-4 pb-28 text-white font-sans select-none">
        <motion.div
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-[#111111] border border-white/[0.08] rounded-[28px] p-7 text-center"
        >
          <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-400/10 border border-amber-400/25 flex items-center justify-center mb-4 text-amber-300">
            {address ? <Lock className="w-6 h-6" /> : <ShieldAlert className="w-6 h-6" />}
          </div>
          <h1 className="text-lg font-black uppercase tracking-tight text-white mb-2">
            Official Golden Partners Only
          </h1>
          <p className="text-[11px] font-bold text-white/50 leading-relaxed max-w-xs mx-auto">
            {address
              ? 'This private dashboard is restricted to server-approved Official Golden Partners. Connecting a wallet alone does not grant partnership access.'
              : 'Please connect your approved partner wallet to verify your Official Golden Partner credentials.'}
          </p>

          <div className="mt-5 pt-4 border-t border-white/[0.06] grid grid-cols-2 gap-2.5 text-left">
            <div className="bg-black/50 rounded-2xl p-3 border border-white/[0.05]">
              <div className="text-[8px] font-black uppercase text-white/40">1.20 GRAM Tier</div>
              <div className="text-sm font-black text-white mt-0.5">0.10 GRAM</div>
              <div className="text-[9px] font-bold text-white/40 mt-0.5">Per completed entry</div>
            </div>
            <div className="bg-black/50 rounded-2xl p-3 border border-white/[0.05]">
              <div className="text-[8px] font-black uppercase text-white/40">6.00 GRAM Tier</div>
              <div className="text-sm font-black text-white mt-0.5">0.50 GRAM</div>
              <div className="text-[9px] font-bold text-white/40 mt-0.5">Per completed entry</div>
            </div>
          </div>
        </motion.div>
      </div>
    );
  }

  const botUsername = 'dreamarenarobot';
  const partnerCode = partnerData.partnerCode || 'GOLDEN';
  const referralLink = `https://t.me/${botUsername}/app?startapp=${partnerCode}`;
  const stats = partnerData.stats || {
    totalEarnedGram: '0.00',
    tier1RewardGram: '0.00',
    tier2RewardGram: '0.00',
    totalCompletedEntries: 0,
    invitedCount: 0,
    invitedUsers: [],
  };

  const handleCopy = async () => {
    triggerHaptic('light');
    try {
      await navigator.clipboard.writeText(referralLink);
      setCopied(true);
      triggerHapticNotification('success');
      toast.success('Official Partner Link Copied!');
      setTimeout(() => setCopied(false), 2000);
    } catch (_e) {
      toast.error('Could not copy link');
    }
  };

  const handleTelegramShare = () => {
    triggerHaptic('light');
    const shareText = `Join Dream Arena 100-player tournaments through my Official Partner link and compete for real GRAM prizes:\n${referralLink}`;
    const shareUrl = `https://t.me/share/url?text=${encodeURIComponent(shareText)}`;
    const tg = (window as any).Telegram?.WebApp;
    if (tg?.openTelegramLink) {
      tg.openTelegramLink(shareUrl);
    } else {
      window.open(shareUrl, '_blank');
    }
  };

  return (
    <div className="w-full max-w-md mx-auto mt-[24px] pb-28 text-white font-sans select-none relative">
      <div className="flex flex-col gap-5 px-0 pb-6">
        {/* 1-2-3 Graphic matching Referral (Friends.tsx) */}
        <motion.div
          className="grid grid-cols-3 gap-2.5 bg-[#111111] rounded-[28px] p-5 text-center border border-white/[0.08]"
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <div className="flex flex-col items-center">
            <div className="w-[42px] h-[42px] bg-white rounded-[14px] flex items-center justify-center mb-2.5 text-[#222222]">
              <Crown className="w-5 h-5" />
            </div>
            <div className="text-[11px] font-black uppercase text-white mb-0.5">1. Share</div>
            <div className="text-[10px] font-bold text-[#999] leading-tight">Send your<br />partner link.</div>
          </div>
          <div className="flex flex-col items-center">
            <div className="w-[42px] h-[42px] bg-white rounded-[14px] flex items-center justify-center mb-2.5 text-[#222222]">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <rect x="2" y="6" width="20" height="12" rx="2" />
                <path d="M6 12h4m-2-2v4M16 10v4" />
              </svg>
            </div>
            <div className="text-[11px] font-black uppercase text-white mb-0.5">2. Compete</div>
            <div className="text-[10px] font-bold text-[#999] leading-tight">Players join<br />tournaments.</div>
          </div>
          <div className="flex flex-col items-center">
            <div className="w-[42px] h-[42px] bg-white rounded-[14px] flex items-center justify-center mb-2.5 text-[#222222]">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <circle cx="12" cy="12" r="10" />
                <path d="M12 6v6m0 0l4-4m-4 4l-4-4" />
              </svg>
            </div>
            <div className="text-[11px] font-black uppercase text-white mb-0.5">3. Settle</div>
            <div className="text-[10px] font-bold text-[#999] leading-tight">Earn after<br />room closes.</div>
          </div>
        </motion.div>

        {/* Partner Invite Card */}
        <motion.div
          className="bg-[#111111] rounded-[28px] p-6 border border-white/[0.08]"
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
        >
          <div className="inline-flex items-center gap-1.5 text-[9px] font-black uppercase tracking-widest text-amber-300 mb-2">
            <Crown className="w-3 h-3" />
            Official Golden Partner
          </div>
          <div className="text-[24px] font-black leading-[0.98] tracking-tight text-white mb-2.5">
            Build Your Arena,<br />&amp; Earn Unlimited.
          </div>
          <div className="text-[11px] text-[#888] font-bold mb-5">
            Earn 0.10 GRAM per completed 1.20 GRAM tournament entry and 0.50 GRAM per completed 6.00 GRAM entry. Refunded rooms pay zero referral rewards.
          </div>

          <div className="bg-black rounded-[20px] p-2 flex justify-between items-center border border-white/[0.05]">
            <span className="font-mono text-[11px] font-bold text-white pl-3 truncate flex-1">
              {referralLink}
            </span>
            <button
              onClick={handleCopy}
              className="bg-white text-black px-5 py-3 rounded-[16px] font-black text-[11px] cursor-pointer shrink-0 active:scale-95 transition-transform"
            >
              {copied ? 'COPIED!' : 'COPY'}
            </button>
          </div>

          <button
            onClick={handleTelegramShare}
            className="w-full mt-4 h-[50px] bg-white text-black rounded-[20px] text-[12px] font-black uppercase tracking-widest active:scale-[0.98] transition-all cursor-pointer"
          >
            SHARE VIA TELEGRAM
          </button>
        </motion.div>

        {/* Stats Bento */}
        <div className="grid grid-cols-2 gap-2">
          <div className="col-span-2 bg-[#111111] rounded-[20px] p-4 text-center">
            <span className="block text-[8.5px] font-black uppercase tracking-wider text-[#777] mb-1">
              LIFETIME PARTNER REVENUE
            </span>
            <div className="text-[18px] font-black text-white">{stats.totalEarnedGram} GRAM</div>
          </div>
          <div className="bg-[#111111] rounded-[20px] p-3 text-center">
            <span className="block text-[7.5px] font-black uppercase text-[#777] mb-1">
              1.20 TIER REWARDS
            </span>
            <div className="text-[12px] font-black text-white">{stats.tier1RewardGram} GRAM</div>
          </div>
          <div className="bg-[#111111] rounded-[20px] p-3 text-center">
            <span className="block text-[7.5px] font-black uppercase text-[#777] mb-1">
              6.00 TIER REWARDS
            </span>
            <div className="text-[12px] font-black text-white">{stats.tier2RewardGram} GRAM</div>
          </div>
        </div>

        {/* Dual Revenue Model Cards */}
        <div className="grid grid-cols-2 gap-3">
          <div className="bg-[#111111] rounded-[24px] p-4">
            <span className="block text-[8px] font-black uppercase text-[#777] mb-1.5">1.20 GRAM Entry</span>
            <div className="text-[20px] font-black tracking-tight text-white mb-1.5">0.10 GRAM</div>
            <div className="text-[9px] font-bold text-[#aaa] leading-snug">
              50% of the 0.20 GRAM platform fee credited once the 100-player room settles.
            </div>
          </div>
          <div className="bg-[#111111] rounded-[24px] p-4">
            <span className="block text-[8px] font-black uppercase text-[#777] mb-1.5">6.00 GRAM Entry</span>
            <div className="text-[20px] font-black tracking-tight text-white mb-1.5">0.50 GRAM</div>
            <div className="text-[9px] font-bold text-[#aaa] leading-snug">
              50% of the 1.00 GRAM platform fee credited once the 100-player room settles.
            </div>
          </div>
        </div>

        {/* Active Referred Players */}
        <div className="flex flex-col gap-2">
          <div className="text-[11px] font-black uppercase tracking-[2.5px] text-white mt-2 mb-1">
            PARTNER NETWORK ({stats.invitedCount})
          </div>

          {stats.invitedUsers.length === 0 ? (
            <div className="text-center py-10 px-5 border border-white/[0.03] bg-white/[0.015] rounded-[24px]">
              <p className="text-white/40 text-[10px] font-bold uppercase tracking-widest">
                No completed tournament referrals yet.
              </p>
            </div>
          ) : (
            stats.invitedUsers.map((u: any, idx: number) => (
              <div
                key={`${u.displayTag}-${idx}`}
                className="bg-[#111111] rounded-[22px] p-4 border border-white/[0.08] flex items-center justify-between"
              >
                <div>
                  <div className="text-sm font-black font-mono text-white">{u.displayTag}</div>
                  <div className="text-[9px] font-bold uppercase text-white/40 mt-0.5">
                    {u.completedTournaments} Completed Tournaments
                  </div>
                </div>
                <div className="text-xs font-black font-mono text-[#ef8a8a]">
                  +{u.earnedGram} GRAM
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
