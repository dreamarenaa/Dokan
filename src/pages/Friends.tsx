import React, { useState, useEffect } from 'react';
import { useSupabase, getTelegramAuthHeaders, normalizeAddress } from '../contexts/SupabaseContext';
import { supabase } from '../lib/supabaseClient';
import { triggerHaptic, triggerHapticNotification, triggerHapticSelection } from '../lib/haptic';
import { LoadingDots } from '../components/SplashScreen';
import { toast } from 'sonner';
import { motion, AnimatePresence } from 'motion/react';
import { formatDecimalNumber } from '../lib/gameLogic';

interface ReferralMetadata {
  dismissed_friends?: string[];
  claimed_friends?: string[];
  transactions?: Array<{
    id: string;
    type: string;
    amount: string;
    date: string;
    status: string;
    is_win?: boolean;
  }>;
}

export default function Friends() {
  const { profile, address, refreshProfile } = useSupabase();
  const [copied, setCopied] = useState(false);
  const [recruits, setRecruits] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showExactBounty, setShowExactBounty] = useState(false);
  const [showExactMatch, setShowExactMatch] = useState(false);
  const [tourneyRefSummary, setTourneyRefSummary] = useState<{
    claimableCents: number;
    claimedCents: number;
    pendingCents: number;
    totalEarnedCents: number;
    claimableGram: string;
    claimedGram: string;
    pendingGram: string;
    totalEarnedGram: string;
    claimableCount: number;
    completedCount: number;
    pendingCount: number;
    invitedCount: number;
    items: Array<{
      roomId: string;
      roomName: string;
      tierId: string;
      referredAddress: string;
      referredTag: string;
      roomStatus: 'active' | 'completed' | 'refunded';
      rewardCents: number;
      rewardGram: string;
      claimed: boolean;
      claimable: boolean;
      claimedAt: number | null;
      settledAt: number | null;
      joinedAt: number;
    }>;
  } | null>(null);
  const [claimingTourneyRoomId, setClaimingTourneyRoomId] = useState<string | null>(null);
  const [isClaimingAllTourney, setIsClaimingAllTourney] = useState<boolean>(false);

  // Search and Pagination states for handling 1000+ invitees gracefully
  const [searchTerm, setSearchTerm] = useState('');
  const [visibleCount, setVisibleCount] = useState(10);

  // Generate unique 10-character referral code from wallet address to guarantee zero collision while keeping it short and clean
  const refCode = (profile?.referralCode && profile.referralCode.length >= 10)
    ? profile.referralCode
    : (address 
      ? (address.length >= 12 ? address.substring(2, 12).toUpperCase() : address.substring(0, 10).toUpperCase())
      : 'ELITE10');
  const botUsername = "dreamarenarobot"; 
  const referralLink = `https://t.me/${botUsername}/app?startapp=${refCode}`;

  // Helper to format wallet address beautifully: 6 characters uppercase
  const formatWalletAddress = (addr: string) => {
    if (!addr) return 'UNKNOWN';
    return addr.toUpperCase().substring(0, 6);
  };

  // Parse custom metadata from photoURL
  const getMetadata = (): ReferralMetadata => {
    if (!profile?.photoURL) return {};
    try {
      if (profile.photoURL.startsWith('{')) {
        return JSON.parse(profile.photoURL);
      }
    } catch (e) {
      console.error("Failed to parse referral metadata from photoURL:", e);
    }
    return {};
  };

  const saveMetadata = async (metadata: ReferralMetadata) => {
    if (!address) return;
    const jsonStr = JSON.stringify(metadata);
    const { error } = await supabase
      .from('users')
      .update({ photo_url: jsonStr })
      .eq('uid', address);
    
    if (error) {
      console.error("Failed to update user metadata:", error);
      toast.error("Failed to save referral data.");
    }
  };

  // Fetch real recruits from Supabase
  const fetchRecruits = async (silent = false) => {
    if (!profile?.uid) {
      if (!silent) setLoading(false);
      return;
    }
    try {
      if (!silent) setLoading(true);
      const { data, error } = await supabase
        .from('users')
        .select('*')
        .eq('referred_by', profile.uid)
        .order('created_at', { ascending: false });

      if (error) {
        const isNetworkError =
          /failed to fetch|networkerror|fetch failed|load failed/i.test(
            `${error.message || ''} ${error.details || ''}`
          );
        if (isNetworkError) {
          console.warn("Supabase unreachable; unable to refresh recruits list.");
        } else {
          console.warn("Error fetching recruits:", error.message || error);
        }
      } else if (data) {
        setRecruits(data);
      }
    } catch (err) {
      console.warn("Unexpected error fetching recruits:", err);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  const fetchTournamentReferrals = async () => {
    if (!address) {
      setTourneyRefSummary(null);
      return;
    }
    try {
      const res = await fetch(
        `/api/referrals/tournament-summary?address=${encodeURIComponent(address)}`,
        { headers: getTelegramAuthHeaders() }
      );
      const data = await res.json();
      if (data && data.ok) {
        setTourneyRefSummary(data);
      }
    } catch (_e) {
      // Non-fatal; leave existing state intact
    }
  };

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as any });
  }, []);

  useEffect(() => {
    if (address) {
      void fetchTournamentReferrals();
    }
  }, [address]);

  useEffect(() => {
    if (profile?.uid) {
      fetchRecruits();
      
      // Real-time updates for recruits
      const channel = supabase
        .channel(`recruits_${profile.uid}`)
        .on('postgres_changes', {
          event: '*',
          schema: 'public',
          table: 'users',
          filter: `referred_by=eq.${profile.uid}`
        }, () => {
          fetchRecruits(true);
        })
        .subscribe();

      return () => {
        supabase.removeChannel(channel);
      };
    }
  }, [profile?.uid]);

  const handleCopy = async () => {
    triggerHaptic('light');
    try {
      await navigator.clipboard.writeText(referralLink);
      setCopied(true);
      triggerHapticNotification('success');
      toast.success('Telegram Referral Link Copied!');
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error('Failed to copy link:', err);
      // Fallback
      const textArea = document.createElement("textarea");
      textArea.value = referralLink;
      document.body.appendChild(textArea);
      textArea.select();
      try {
        document.execCommand('copy');
        setCopied(true);
        triggerHapticNotification('success');
        toast.success('Telegram Referral Link Copied!');
        setTimeout(() => setCopied(false), 2000);
      } catch (e) {
        toast.error('Could not copy link');
      }
      document.body.removeChild(textArea);
    }
  };

  const handleTelegramShare = () => {
    triggerHaptic('light');
    const shareText = `💰 CLAIM FREE SIGNUP BONUS & EARN REAL GRAM INSTANTLY! 🚀 Join my Elite Math Squad, win fast matches, and cash out real crypto immediately. Grab your share now:\n${referralLink}`;
    const shareUrl = `https://t.me/share/url?text=${encodeURIComponent(shareText)}`;
    
    const tg = (window as any).Telegram?.WebApp;
    if (tg && tg.openTelegramLink) {
      tg.openTelegramLink(shareUrl);
    } else {
      window.open(shareUrl, '_blank');
    }
  };

  // Get metadata arrays
  const meta = getMetadata();
  const dismissed = meta.dismissed_friends || [];
  const rawClaimed: string[] = Array.isArray(meta.claimed_friends) ? meta.claimed_friends : [];

  // Robust helper to check if a friend UID is claimed
  const isFriendClaimed = (friendUid: string) => {
    if (!friendUid) return false;
    const norm = normalizeAddress(friendUid) || friendUid.toLowerCase();
    if (!norm) return false;
    return rawClaimed.some((c: string) => {
      if (!c) return false;
      return c === friendUid || (normalizeAddress(c) || c.toLowerCase()) === norm;
    });
  };

  // Active friends are recruits who have NOT been dismissed from the bounty tracker
  const allRecruits = recruits;
  const activeFriends = allRecruits.filter(r => !dismissed.includes(r.uid));

  // Count premium mode matches played for a user
  const getMatchesCount = (user: any) => {
    if (user && user.photo_url) {
      try {
        if (user.photo_url.startsWith('{')) {
          const parsed = JSON.parse(user.photo_url);
          if (parsed && typeof parsed.premium_matches_count === 'number') {
            return parsed.premium_matches_count;
          }
        }
      } catch (e) {}
    }
    return 0; // Only Premium Mode matches qualify
  };

  // Filter qualified active friends
  const qualifiedActiveFriends = activeFriends.filter(r => getMatchesCount(r) >= 10 && !isFriendClaimed(r.uid));
  const claimableTotalReward = qualifiedActiveFriends.length * 0.4;

  const [claimingFriendId, setClaimingFriendId] = useState<string | null>(null);
  const [isClaimingAll, setIsClaimingAll] = useState<boolean>(false);

  // Elegant formatter for Bento stats handling large values beautifully
  const formatValue3Decimals = (val: number) => {
    return formatDecimalNumber(val);
  };

  const formatBentoValue = (val: number) => {
    if (val >= 1000000) {
      return (val / 1000000).toFixed(3).replace(/\.000$/, '').replace(/(\.[0-9]*[1-9])0+$/, '$1') + 'M';
    }
    if (val >= 100000) {
      return (val / 1000).toFixed(0) + 'K';
    }
    if (val >= 1000) {
      return (val / 1000).toFixed(1).replace(/\.0$/, '') + 'K';
    }
    return formatValue3Decimals(val);
  };

  const getFriendRoyalties = (friend: any) => {
    if (!friend) return 0;
    const friendUid = typeof friend === 'object' ? friend.uid : friend;
    let earned = 0;
    const formattedName = formatWalletAddress(friendUid).toLowerCase();
    if (meta.transactions && Array.isArray(meta.transactions)) {
      meta.transactions.forEach(tx => {
        if (tx.type && tx.type.toLowerCase().includes(formattedName) && (tx.type.toLowerCase().includes('commission') || tx.type.toLowerCase().includes('reward'))) {
          const val = parseFloat(tx.amount.replace(/[^\d.]/g, ''));
          if (!isNaN(val)) {
            earned += val;
          }
        }
      });
    }
    return Math.round(earned * 1000) / 1000;
  };

  // Calculate dynamic stats using ONLY real verified earnings
  const claimedQualifiedCount = activeFriends.filter(r => getMatchesCount(r) >= 10 && isFriendClaimed(r.uid)).length;
  const totalBountyEarned = Math.round((claimedQualifiedCount * 0.4) * 1000) / 1000;
  const legacyCommissionEarned = Math.round(allRecruits.reduce((sum, r) => sum + getFriendRoyalties(r), 0) * 1000) / 1000;
  const tourneyClaimedGramNum = tourneyRefSummary ? tourneyRefSummary.claimedCents / 100 : 0;
  const totalCommissionEarned = Math.round((legacyCommissionEarned + tourneyClaimedGramNum) * 1000) / 1000;
  const totalEarnings = Math.round((totalBountyEarned + totalCommissionEarned) * 1000) / 1000;

  // Calculate how much a specific friend has contributed to the referrer's earnings
  const getFriendEarnings = (friendUid: string, friendAddress: string) => {
    let earned = 0;
    // 1. Bounty reward (0.40 GRAM) if qualified and claimed
    const friendObj = allRecruits.find(r => r.uid === friendUid);
    const matches = friendObj ? getMatchesCount(friendObj) : 0;
    if (matches >= 10 && isFriendClaimed(friendUid)) {
      earned += 0.40;
    }
    // 2. Parse royalties
    earned += getFriendRoyalties(friendObj || friendAddress);
    return Math.round(earned * 1000) / 1000;
  };

  // Claim a milestone reward (0.4 TON per qualified friend) securely via backend API
  const handleClaimReward = async (friendUid: string, friendAddress: string) => {
    if (!address || !profile || claimingFriendId) return;
    triggerHaptic('heavy');
    setClaimingFriendId(friendUid);

    try {
      const response = await fetch('/api/claim-bounties', {
        method: 'POST',
        headers: getTelegramAuthHeaders(),
        body: JSON.stringify({ address, friendUid })
      });
      const data = await response.json();
      if (data.ok) {
        triggerHapticNotification('success');
        toast.success(data.message);
        refreshProfile();
        fetchRecruits(true);
      } else {
        toast.error(data.error || "Claim failed");
      }
    } catch (err) {
      console.error("Failed to claim reward:", err);
      toast.error("Claim failed. Please try again.");
    } finally {
      setClaimingFriendId(null);
    }
  };

  // Claim all eligible bounties at once securely via backend API
  const handleClaimAll = async () => {
    if (!address || !profile || qualifiedActiveFriends.length === 0 || isClaimingAll) return;
    triggerHaptic('heavy');
    setIsClaimingAll(true);

    try {
      const response = await fetch('/api/claim-bounties', {
        method: 'POST',
        headers: getTelegramAuthHeaders(),
        body: JSON.stringify({ address })
      });
      const data = await response.json();
      if (data.ok) {
        triggerHapticNotification('success');
        toast.success(data.message);
        refreshProfile();
        fetchRecruits(true);
      } else {
        toast.error(data.error || "Claim all failed");
      }
    } catch (err) {
      console.error("Failed to claim all rewards:", err);
      toast.error("Claim all failed. Please try again.");
    } finally {
      setIsClaimingAll(false);
    }
  };

  // Claim one or all eligible tournament referral rewards atomically via server ledger
  const handleClaimTournamentReferral = async (roomId?: string) => {
    if (!address) return;
    if (roomId && claimingTourneyRoomId) return;
    if (!roomId && isClaimingAllTourney) return;
    triggerHaptic('heavy');
    if (roomId) setClaimingTourneyRoomId(roomId);
    else setIsClaimingAllTourney(true);

    try {
      const response = await fetch('/api/referrals/claim-tournament', {
        method: 'POST',
        headers: getTelegramAuthHeaders(),
        body: JSON.stringify(roomId ? { address, roomId } : { address }),
      });
      const data = await response.json();
      if (response.ok && data.ok) {
        triggerHapticNotification('success');
        toast.success(`+${data.totalClaimedGram} GRAM referral reward credited!`);
        await fetchTournamentReferrals();
        refreshProfile();
      } else {
        toast.error(data.error || 'Could not claim tournament referral reward.');
      }
    } catch {
      toast.error('Network error while claiming tournament referral reward.');
    } finally {
      setClaimingTourneyRoomId(null);
      setIsClaimingAllTourney(false);
    }
  };

  // Filter and Paginate the active partners list
  const filteredActiveFriends = activeFriends.filter(f => {
    const searchStr = (f.display_name || f.uid || '').toLowerCase();
    return searchStr.includes(searchTerm.toLowerCase());
  });

  const displayedActiveFriends = filteredActiveFriends.slice(0, visibleCount);

  return (
    <div className="w-full max-w-md mx-auto mt-[24px] pb-28 text-white font-sans select-none relative">
      <style dangerouslySetInnerHTML={{ __html: `
        :root { --main-lime: #ef8a8a; --bg-dark: #080808; }
        .friends-raw-container { 
            background-color: var(--bg-dark); 
            font-family: -apple-system, system-ui, sans-serif; 
            color: #fff; 
            -webkit-font-smoothing: antialiased;
            min-height: 100vh;
        }

        .friends-main-container { padding: 5px 0px 25px 0px; display: flex; flex-direction: column; gap: 20px; }

        /* ۱-۲-۳ گرافیکی با بکگراند تیره لوکس */
        .how-it-works-white {
            display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 10px;
            background: #111111; border-radius: 28px; padding: 22px 15px;
            text-align: center; border: 1px solid rgba(255,255,255,0.08);
        }
        .step-item {
            display: flex;
            flex-direction: column;
            align-items: center;
            text-align: center;
        }
        .step-icon-black { width: 42px; height: 42px; background: #ffffff; border-radius: 14px; display: flex; align-items: center; justify-content: center; margin: 0 auto 10px; border: 1px solid rgba(255,255,255,0.1); flex-shrink: 0; color: #222222; }
        .step-icon-black svg { stroke: #222222; }
        .step-title-black { font-size: 11px; font-weight: 900; color: #fff; text-transform: uppercase; margin-bottom: 3px; letter-spacing: 0.5px; }
        .step-sub-black { font-size: 10px; color: #999; font-weight: 700; line-height: 1.25; }

        @media (max-width: 520px) {
            .revenue-model {
                grid-template-columns: 1fr !important;
                gap: 10px;
            }
        }

        /* باکس دعوت با متن تیره جدید */
        .white-card { background: #111111; border-radius: 28px; padding: 25px; color: #fff; border: 1px solid rgba(255,255,255,0.08); }
        .card-title { font-size: 25px; font-weight: 950; line-height: 0.95; margin-bottom: 10px; letter-spacing: -1.2px; color: #fff; }
        .card-sub { font-size: 11px; color: #888; font-weight: 700; margin-bottom: 22px; }

        /* فیلد کپی ذغالی */
        .copy-area {
            background: #000000; border-radius: 20px; padding: 8px;
            display: flex; justify-content: space-between; align-items: center;
            border: 1px solid rgba(255,255,255,0.05);
        }
        .link-val { font-family: monospace; font-size: 11px; font-weight: 700; color: #fff; padding-left: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1; min-width: 0; }
        .copy-btn { 
            background: #ffffff; color: #000; border: none; 
            padding: 12px 22px; border-radius: 16px; font-weight: 950; font-size: 11px;
            cursor: pointer; transition: transform 0.1s; flex-shrink: 0;
        }
        .copy-btn:active { transform: scale(0.95); }

        /* داشبورد سه تایی آمار رفرال */
        .stats-bento { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; width: 100%; }
        .stat-box-white {
            background: #111111; border-radius: 20px; padding: 12px 4px; color: #fff;
            text-align: center; border: 1px solid rgba(255,255,255,0.08);
            min-width: 0;
            display: flex;
            flex-direction: column;
            justify-content: center;
        }
        .stat-box-large {
            grid-column: span 2;
            padding: 16px 8px;
        }
        .stat-lbl { 
            font-size: 7.5px; font-weight: 900; color: #777; text-transform: uppercase; margin-bottom: 4px; 
            display: block; width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; 
        }
        .stat-val { 
            font-size: 11px; font-weight: 950; color: #fff; letter-spacing: -0.5px; 
            width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; 
        }
        .stat-box-large .stat-lbl {
            font-size: 8.5px;
            letter-spacing: 0.5px;
        }
        .stat-box-large .stat-val {
            font-size: 16px;
        }

        /* مدلهای درآمدی الماسی با توضیحات کامل */
        .revenue-model { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
        .earn-card { 
            background: #111111; border-radius: 24px; padding: 18px; color: #fff; 
            border: 1px solid rgba(255,255,255,0.08);
        }
        .e-label { font-size: 8px; font-weight: 900; color: #777; text-transform: uppercase; margin-bottom: 6px; display: block; }
        .e-value { font-size: 20px; font-weight: 950; letter-spacing: -1px; margin-bottom: 6px; color: #fff; }
        .e-explain { font-size: 9px; color: #aaa; font-weight: 700; line-height: 1.3; }

        /* دکمه کلیم گروهی جدید */
        .claim-all-bar {
            background: #111111; border-radius: 24px; padding: 16px; color: #fff;
            display: flex; justify-content: space-between; align-items: center;
            border: 1px solid rgba(255,255,255,0.08);
        }
        .claim-all-btn {
            background: #ffffff; color: #000000; border: none;
            padding: 12px 20px; border-radius: 16px; font-size: 10px; font-weight: 950;
            cursor: pointer; text-transform: uppercase; transition: transform 0.1s;
        }
        .claim-all-btn:active { transform: scale(0.97); }
        .claim-all-btn:disabled { background: #222; color: #555; cursor: not-allowed; }

        /* لیست اکتیویتی مهندسی شده */
        .list-header { font-size: 11px; font-weight: 900; color: #ffffff; letter-spacing: 2.5px; margin-top: 10px; margin-bottom: 5px; text-transform: uppercase; }
        .activity-stack { display: flex; flex-direction: column; gap: 12px; }
        
        /* ردیف دوستان بازطراحی شده و لوکس */
        .friend-row {
            background: #111111; border-radius: 26px; padding: 20px; color: #fff;
            display: flex; flex-direction: column; gap: 14px;
            border: 1px solid rgba(255,255,255,0.08);
            transition: all 0.25s ease;
        }
        .friend-row:hover {
            transform: translateY(-2px);
        }
        
        .friend-top {
            display: flex; justify-content: space-between; align-items: center; gap: 12px;
        }

        .f-info { display: flex; align-items: center; gap: 12px; min-width: 0; }
        
        .f-pfp { 
            width: 42px; height: 42px; background: #000000; border-radius: 14px; 
            display: flex; align-items: center; justify-content: center; shrink: 0; 
            border: 1px solid rgba(255,255,255,0.1);
        }
        
        .f-name-block { min-width: 0; display: flex; flex-direction: column; gap: 2px; }
        
        .f-name { 
            font-size: 14px; font-weight: 900; color: #fff; 
            overflow: hidden; text-overflow: ellipsis; white-space: nowrap; 
            font-family: monospace; letter-spacing: -0.2px;
        }
        
        .f-contrib {
            font-size: 9px; font-weight: 900; color: #777; text-transform: uppercase;
            letter-spacing: 0.5px; display: flex; align-items: center; gap: 4px;
        }
        .f-contrib-val { color: #fff; font-weight: 950; }

        /* لایه پیشرفت مسابقات */
        .progress-container {
            background: rgba(255,255,255,0.05); border-radius: 10px; height: 8px; width: 100%;
            position: relative; overflow: hidden;
        }
        .progress-bar-fill {
            background: #ffffff; height: 100%; border-radius: 10px;
            transition: width 0.4s cubic-bezier(0.1, 0.8, 0.2, 1);
        }
        .progress-bar-fill.qualified {
            background: #ffffff;
        }

        /* بخش پائینی دکمه ها و آمار */
        .friend-bottom {
            display: flex; justify-content: space-between; align-items: center; gap: 12px;
            border-top: 1px solid rgba(255,255,255,0.05); padding-top: 12px;
        }

        /* وضعیتهای هوشمند SVG */
        .status-box { display: flex; align-items: center; gap: 5px; font-size: 9px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.5px; }
        .st-ok { color: #ffffff; }
        .st-wait { color: #777; }

        /* دکمههای جدید کلیم و حذف */
        .claim-btn {
          background: #ffffff; color: #000000; border: none; font-size: 10px; font-weight: 950;
          padding: 10px 18px; border-radius: 14px; cursor: pointer; text-transform: uppercase;
          box-shadow: none; transition: all 0.15s;
          white-space: nowrap; letter-spacing: 0.5px;
        }
        .claim-btn:active { transform: scale(0.96); box-shadow: none; }
        
        .dismiss-btn {
          background: rgba(255,59,48,0.1); color: #ff3b30; border: 1px solid rgba(255,59,48,0.2); font-size: 10px; font-weight: 950;
          padding: 10px 18px; border-radius: 14px; cursor: pointer; text-transform: uppercase;
          transition: all 0.15s; white-space: nowrap; letter-spacing: 0.5px;
        }
        .dismiss-btn:active { transform: scale(0.96); }

        /* دکمه کلیم شده لوکس */
        .claimed-badge {
          background: #ccff6600; color: #ffffff; border: 1px solid #ffffff0a; font-size: 10px; font-weight: 950;
          padding: 10px 18px; border-radius: 14px; cursor: default; text-transform: uppercase;
          display: flex; align-items: center; gap: 6px; letter-spacing: 0.5px;
          white-space: nowrap;
        }

        /* فیلد جستجوی شیک */
        .search-input-wrapper {
          position: relative; margin-bottom: 14px;
        }
        .search-input {
          width: 100%; background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.08);
          border-radius: 16px; padding: 12px 16px 12px 42px; font-size: 11px; font-weight: 700;
          color: #fff; outline: none; transition: all 0.2s;
        }
        .search-input:focus {
          border-color: #ffffff; background: rgba(255,255,255,0.05);
        }
        .search-icon {
          position: absolute; left: 16px; top: 50%; transform: translateY(-50%);
          color: #666; pointer-events: none;
        }
      `}} />

      <div className="friends-main-container">
        
        {/* Christmas Referral How It Works */}
        <motion.div 
          data-snow-rim="card"
          className="how-it-works-white"
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.1, ease: "easeOut" }}
        >
            <div className="step-item">
                <div className="step-icon-black">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#222222" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>
                    <circle cx="8.5" cy="7" r="4"/>
                    <line x1="20" y1="8" x2="20" y2="14"/>
                    <line x1="23" y1="11" x2="17" y2="11"/>
                  </svg>
                </div>
                <div className="flex flex-col">
                  <div className="step-title-black">1. Invite</div>
                  <div className="step-sub-black">Share Christmas<br/>referral link.</div>
                </div>
            </div>
            <div className="step-item">
                <div className="step-icon-black">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#222222" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="2" y="6" width="20" height="12" rx="2"/>
                    <path d="M6 12h4m-2-2v4M16 10v4"/>
                  </svg>
                </div>
                <div className="flex flex-col">
                  <div className="step-title-black">2. Compete</div>
                  <div className="step-sub-black">Squad plays<br/>tournaments.</div>
                </div>
            </div>
            <div className="step-item">
                <div className="step-icon-black">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#222222" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="10"/>
                    <path d="M12 6v6m0 0l4-4m-4 4l-4-4" strokeLinecap="round" strokeLinejoin="round"/>
                  </svg>
                </div>
                <div className="flex flex-col">
                  <div className="step-title-black">3. Earn</div>
                  <div className="step-sub-black">Get 1 GRAM max<br/>per holiday entry.</div>
                </div>
            </div>
        </motion.div>

        {/* Christmas Campaign Invite Card */}
        <motion.div 
          data-snow-rim="card"
          className="white-card"
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.3, ease: "easeOut" }}
        >
            <div className="card-title">Christmas Referral Campaign</div>
            <div className="card-sub">Build your Christmas Squad, invite friends to Dream Arena tournaments, and earn up to 1.00 GRAM reward per completed entry (1 GRAM for 12 GRAM tier, 0.50 GRAM for 6 GRAM tier, 0.10 GRAM for 1.20 GRAM tier).</div>
            <div className="copy-area">
                <span className="link-val">{referralLink}</span>
                <button 
                  className="copy-btn" 
                  onClick={handleCopy}
                  style={{ backgroundColor: copied ? '#e0e0e0' : '#ffffff' }}
                >
                  {copied ? 'COPIED!' : 'COPY'}
                </button>
            </div>
            
            <button 
              onClick={handleTelegramShare}
              className="w-full mt-4 h-[50px] bg-white text-black rounded-[20px] text-[12px] font-black uppercase tracking-widest transition-all active:scale-[0.98] cursor-pointer flex items-center justify-center gap-2"
              style={{ fontFamily: 'Inter, sans-serif' }}
            >
              SHARE CHRISTMAS SQUAD LINK
            </button>
        </motion.div>

        {/* داشبورد سه تایی آمار رفرال */}
        <motion.div 
          className="stats-bento"
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.5, ease: "easeOut" }}
        >
            <div data-snow-rim="card" className="stat-box-white stat-box-large" title={`${formatValue3Decimals(totalEarnings)} GRAM`}>
                <span className="stat-lbl">LIFETIME CHRISTMAS REVENUE</span>
                <div className="stat-val">{formatBentoValue(totalEarnings)} GRAM</div>
            </div>
            <div 
              data-snow-rim="card"
              className="stat-box-white relative cursor-pointer select-none" 
              title={`${formatValue3Decimals(totalBountyEarned)} GRAM`}
              onMouseEnter={() => setShowExactBounty(true)}
              onMouseLeave={() => setShowExactBounty(false)}
              onTouchStart={(e) => {
                triggerHaptic('light');
                setShowExactBounty(true);
              }}
              onTouchEnd={() => setShowExactBounty(false)}
            >
                <span className="stat-lbl">MILESTONE BOUNTIES</span>
                <div className="stat-val">{formatBentoValue(totalBountyEarned)} GRAM</div>

                <AnimatePresence>
                  {showExactBounty && (
                    <motion.div
                      initial={{ opacity: 0, y: 5, scale: 0.95 }}
                      animate={{ opacity: 1, y: -4, scale: 1 }}
                      exit={{ opacity: 0, y: 5, scale: 0.95 }}
                      transition={{ duration: 0.12 }}
                      className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 bg-white text-black font-black text-[10px] tracking-wider uppercase px-2.5 py-1.5 rounded-lg shadow-xl border border-black/15 z-50 pointer-events-none whitespace-nowrap"
                    >
                      Exact: {formatValue3Decimals(totalBountyEarned)} GRAM
                    </motion.div>
                  )}
                </AnimatePresence>
            </div>
            <div 
              data-snow-rim="card"
              className="stat-box-white relative cursor-pointer select-none" 
              title={`${formatValue3Decimals(totalCommissionEarned)} GRAM`}
              onMouseEnter={() => setShowExactMatch(true)}
              onMouseLeave={() => setShowExactMatch(false)}
              onTouchStart={(e) => {
                triggerHaptic('light');
                setShowExactMatch(true);
              }}
              onTouchEnd={() => setShowExactMatch(false)}
            >
                <span className="stat-lbl">TOURNAMENT COMMISSIONS</span>
                <div className="stat-val">{formatBentoValue(totalCommissionEarned)} GRAM</div>

                <AnimatePresence>
                  {showExactMatch && (
                    <motion.div
                      initial={{ opacity: 0, y: 5, scale: 0.95 }}
                      animate={{ opacity: 1, y: -4, scale: 1 }}
                      exit={{ opacity: 0, y: 5, scale: 0.95 }}
                      transition={{ duration: 0.12 }}
                      className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 bg-white text-black font-black text-[10px] tracking-wider uppercase px-2.5 py-1.5 rounded-lg shadow-xl border border-black/15 z-50 pointer-events-none whitespace-nowrap"
                    >
                      Exact: {formatValue3Decimals(totalCommissionEarned)} GRAM
                    </motion.div>
                  )}
                </AnimatePresence>
            </div>
        </motion.div>

        {/* Christmas Reward Tiers */}
        <motion.div 
          className="revenue-model"
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.7, ease: "easeOut" }}
        >
            <div data-snow-rim="card" className="earn-card">
                <span className="e-label">Mega 12G Tournament</span>
                <div className="e-value">1.00 GRAM</div>
                <div className="e-explain">Exact referrer reward credited upon successful 12 GRAM tournament room completion.</div>
            </div>
            <div data-snow-rim="card" className="earn-card">
                <span className="e-label">Holiday Tiers 1.2G & 6G</span>
                <div className="e-value">0.10G / 0.50G</div>
                <div className="e-explain">Earn 0.10 GRAM (1.2G entry) and 0.50 GRAM (6G entry) upon room settlement.</div>
            </div>
        </motion.div>

        {/* Claimable Tournament Referral Rewards */}
        {tourneyRefSummary && (
          <motion.div
            data-snow-rim="card"
            className="claim-all-bar"
            style={{ flexDirection: 'column', alignItems: 'stretch', gap: '12px' }}
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.85, ease: "easeOut" }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
              <div>
                <div style={{ fontSize: '10px', fontWeight: 900, color: '#999' }}>TOURNAMENT REFERRAL REWARDS</div>
                <div style={{ fontSize: '16px', fontWeight: 950, color: '#fff' }}>
                  {tourneyRefSummary.claimableGram} GRAM
                </div>
                {tourneyRefSummary.pendingCount > 0 && (
                  <div style={{ fontSize: '9px', fontWeight: 700, color: '#999', marginTop: '2px' }}>
                    Pending ({tourneyRefSummary.pendingCount} active): {tourneyRefSummary.pendingGram} GRAM
                  </div>
                )}
              </div>
              <button
                className="claim-all-btn"
                onClick={() => void handleClaimTournamentReferral()}
                disabled={tourneyRefSummary.claimableCount === 0 || isClaimingAllTourney}
              >
                {isClaimingAllTourney ? 'Claiming...' : `Claim (${tourneyRefSummary.claimableCount})`}
              </button>
            </div>

            {tourneyRefSummary.items.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: '10px' }}>
                {tourneyRefSummary.items.slice(0, 6).map((item) => (
                  <div
                    key={`${item.roomId}-${item.referredAddress}`}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '8px',
                      background: 'rgba(255,255,255,0.04)',
                      border: '1px solid rgba(255,255,255,0.06)',
                      borderRadius: '12px',
                      padding: '8px 10px',
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: '10px', fontWeight: 900, color: '#fff' }}>
                        {item.roomName} • {item.referredTag}
                      </div>
                      <div style={{ fontSize: '9px', fontWeight: 700, color: '#999', textTransform: 'uppercase' }}>
                        {item.roomStatus === 'completed'
                          ? item.claimed
                            ? 'Claimed'
                            : 'Ready to claim'
                          : item.roomStatus === 'refunded'
                          ? 'Refunded (0.00 GRAM)'
                          : 'Waiting for room completion'}
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                      <span style={{ fontSize: '10px', fontWeight: 900, color: '#fff', fontFamily: 'monospace' }}>
                        +{item.rewardGram}G
                      </span>
                      {item.claimable && (
                        <button
                          className="claim-btn"
                          style={{ padding: '6px 10px', fontSize: '9px', borderRadius: '10px' }}
                          disabled={claimingTourneyRoomId === item.roomId}
                          onClick={() => void handleClaimTournamentReferral(item.roomId)}
                        >
                          {claimingTourneyRoomId === item.roomId ? '...' : 'CLAIM'}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </motion.div>
        )}

        {/* دکمه کلیم گروهی */}
        <motion.div 
          data-snow-rim="card"
          className="claim-all-bar"
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.9, ease: "easeOut" }}
        >
            <div>
                <div style={{ fontSize: '10px', fontWeight: 900, color: '#999' }}>UNCLAIMED BOUNTIES</div>
                <div style={{ fontSize: '16px', fontWeight: 950, color: '#fff' }}>{formatDecimalNumber(claimableTotalReward)} GRAM</div>
            </div>
            <button 
              className="claim-all-btn"
              onClick={() => {
                triggerHaptic('light');
                handleClaimAll();
              }}
              disabled={qualifiedActiveFriends.length === 0 || isClaimingAll}
            >
              {isClaimingAll ? 'Claiming...' : `Claim All (${qualifiedActiveFriends.length})`}
            </button>
        </motion.div>

        {/* لیست اعضای شبکه */}
        <motion.div 
          className="flex flex-col gap-2"
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 1.1, ease: "easeOut" }}
        >
          <div className="flex justify-between items-center mb-1">
            <div className="list-header">ACTIVE PARTNERS ({filteredActiveFriends.length})</div>
          </div>

          {/* فیلد جستجوی پیشرفته کیف پول */}
          {activeFriends.length > 5 && (
            <div className="search-input-wrapper">
              <svg className="search-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
                <circle cx="11" cy="11" r="8"/>
                <line x1="21" y1="21" x2="16.65" y2="16.65"/>
              </svg>
              <input 
                type="text" 
                placeholder="SEARCH PARTNER WALLET ADDRESS..." 
                className="search-input"
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setVisibleCount(10); // Reset pagination on search
                  triggerHapticSelection();
                }}
              />
            </div>
          )}

          <div className="activity-stack">
              {loading ? (
                <div className="flex justify-center py-8">
                  <LoadingDots size="sm" />
                </div>
              ) : filteredActiveFriends.length === 0 ? (
                <div className="text-center py-10 px-5 sm:py-12 sm:px-6 border border-white/[0.03] bg-white/[0.015] rounded-[24px] flex flex-col items-center justify-center relative overflow-hidden backdrop-blur-sm">
                  <p className="empty-friends-text text-white/40 text-[10px] sm:text-xs font-bold uppercase tracking-wider sm:tracking-widest leading-relaxed">
                    {searchTerm ? "No matching wallets found." : "No invitees yet. Share your link!"}
                  </p>
                </div>
              ) : (
                <>
                  {displayedActiveFriends.map((friend, index) => {
                    const matchesCount = getMatchesCount(friend);
                    const isQualified = matchesCount >= 10;
                    const isClaimed = isFriendClaimed(friend.uid);
                    const totalFriendEarnings = getFriendEarnings(friend.uid, friend.display_name || friend.uid);
                    const percentage = Math.min(100, (matchesCount / 10) * 100);

                    return (
                      <motion.div 
                        key={friend.uid} 
                        className="friend-row"
                        initial={{ opacity: 0, scale: 0.96, y: 15 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        transition={{ duration: 0.35, delay: index * 0.04, ease: "easeOut" }}
                      >
                        {/* 1. Header Row */}
                        <div className="friend-top">
                          <div className="f-info">
                            <div className="f-pfp">
                              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5">
                                <path d="M20 21v-2a4 4 0 0 0-3-3.87"/>
                                <circle cx="9" cy="7" r="4"/>
                              </svg>
                            </div>
                            <div className="f-name-block">
                              <div className="f-name">{formatWalletAddress(friend.uid)}</div>
                            </div>
                          </div>

                          {/* Top-Right Action Button / Status Badge */}
                          <div>
                            {isQualified && isClaimed ? (
                              <div className="claimed-badge">
                                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4">
                                  <polyline points="20 6 9 17 4 12"/>
                                </svg>
                                Claimed
                              </div>
                            ) : isQualified && !isClaimed ? (
                              <button 
                                className="claim-btn"
                                disabled={claimingFriendId === friend.uid}
                                onClick={() => {
                                  triggerHaptic('light');
                                  handleClaimReward(friend.uid, friend.display_name || friend.uid);
                                }}
                              >
                                {claimingFriendId === friend.uid ? 'CLAIMING...' : 'CLAIM REWARD'}
                              </button>
                            ) : null}
                          </div>
                        </div>

                        {/* 2. Matches Progress Section */}
                        <div className="flex flex-col gap-1.5">
                          <div className="flex justify-between items-center text-[10px] font-black uppercase text-gray-500">
                            <span>Match Milestone</span>
                            <span className="text-white">
                              {matchesCount > 999999 ? "+999999 Matches" : `${matchesCount} Matches`}
                            </span>
                          </div>
                          <div className="progress-container">
                            <div 
                              className={`progress-bar-fill ${isQualified ? 'qualified' : ''}`}
                              style={{ width: `${percentage}%` }}
                            />
                          </div>
                        </div>

                        {/* 3. Footer Row with Earnings */}
                        <div className="friend-bottom flex justify-center text-center">
                          <div className="text-[10px] font-black uppercase tracking-wider text-white">
                            Reward: <span className="text-white font-black font-mono">+{formatValue3Decimals(totalFriendEarnings)} GRAM</span>
                          </div>
                        </div>
                      </motion.div>
                    );
                  })}

                  {/* دکمه نمایش بیشتر برای بارگذاری رکوردهای بعدی */}
                  {filteredActiveFriends.length > visibleCount && (
                    <button 
                      className="w-full py-4 text-center text-xs font-black uppercase tracking-wider text-white bg-[#111] border border-white/10 rounded-2xl transition active:scale-[0.98] mt-2 cursor-pointer"
                      onClick={() => {
                        triggerHaptic('light');
                        setVisibleCount(prev => prev + 10);
                      }}
                    >
                      Show More (+{filteredActiveFriends.length - visibleCount} remaining)
                    </button>
                  )}
                </>
              )}
          </div>
        </motion.div>

      </div>
    </div>
  );
}
