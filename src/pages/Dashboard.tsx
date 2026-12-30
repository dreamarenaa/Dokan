import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ShieldAlert, TrendingUp, DollarSign, Wallet, ArrowUpRight, ArrowDownLeft, Calendar, Users, RefreshCw, Activity, ChevronLeft, ArrowLeft, ShieldCheck, Search, UserMinus, UserPlus, Heart, Smile, BarChart3, Star, Gift, Key, Send, Trophy } from 'lucide-react';
import { DreamLogoIcon } from '../components/DreamLogo';
import { DREAM_TREE_ICON_PATH } from '../lib/christmasIcons';
import TournamentManagementTab from '../components/TournamentManagementTab';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useSupabase, getTelegramAuthHeaders } from '../contexts/SupabaseContext';
import { supabase } from '../lib/supabaseClient';
import { triggerHaptic } from '../lib/haptic';
import { formatDecimalNumber } from '../lib/gameLogic';

interface PlatformLog {
  id: string;
  timestamp: string;
  type: 'deposit' | 'withdrawal' | 'match_fee' | 'milestone' | 'refund';
  details: string;
  amount: number;
}

function ClickableNumber({ val, forceDecimals }: { val: number | string | undefined; forceDecimals?: number }) {
  const [showExact, setShowExact] = useState(false);
  if (val === undefined || val === null) return <span>0</span>;
  const num = typeof val === 'string' ? parseFloat(val) : val;
  if (isNaN(num)) return <span>{val}</span>;

  let formatted = '';
  if (showExact) {
    formatted = num.toLocaleString(undefined, { 
      minimumFractionDigits: forceDecimals !== undefined ? forceDecimals : 2, 
      maximumFractionDigits: forceDecimals !== undefined ? forceDecimals : 6 
    });
  } else {
    if (num >= 1000000) {
      formatted = (num / 1000000).toFixed(1) + 'm';
    } else if (num >= 1000) {
      formatted = (num / 1000).toFixed(1) + 'k';
    } else {
      formatted = num.toLocaleString(undefined, { 
        minimumFractionDigits: forceDecimals !== undefined ? forceDecimals : 2, 
        maximumFractionDigits: forceDecimals !== undefined ? forceDecimals : 3 
      });
    }
  }

  return (
    <span
      onClick={(e) => {
        e.stopPropagation();
        triggerHaptic('light');
        setShowExact(!showExact);
      }}
      className="cursor-pointer hover:underline underline-offset-4 decoration-[#ccff66]/40 select-none"
      title="Click to toggle exact value"
    >
      {formatted}
    </span>
  );
}

const parseLogDetails = (log: any) => {
  const text = log.details || '';
  let title = 'Platform Event';
  let userAddress = '';
  let amount = log.amount || 0;
  let amountDisplay = '';
  let platformProfit = 0;
  let platformProfitDisplay = '';
  let badgeColor = 'text-white/60';
  let badgeBg = 'bg-white/5 border-white/5';
  let actionText = log.type || 'Event';

  const shortAddress = (addr: string) => {
    if (!addr) return '';
    const cleanAddr = addr.replace(/\./g, '');
    return cleanAddr.substring(0, 10);
  };

  if (log.type === 'deposit') {
    actionText = 'deposit';
    title = 'deposit';
    badgeColor = 'text-green-400';
    badgeBg = 'bg-green-500/10 border-green-500/10';
    
    const amountMatch = text.match(/deposit of ([\d.]+)\s*GRAM/i) || text.match(/([\d.]+)\s*GRAM/i);
    const userMatch = text.match(/user\s+([A-Za-z0-9_.-]+)/i) || text.match(/wallet\s+([A-Za-z0-9_.-]+)/i) || text.match(/Player ID\s+([A-Za-z0-9_.-]+)/i);
    
    const amt = amountMatch ? parseFloat(amountMatch[1]) : Math.abs(log.amount);
    userAddress = userMatch ? userMatch[1] : '';
    amountDisplay = amt > 0 ? `+${amt.toFixed(2)} GRAM` : '';
  } 
  else if (log.type === 'withdrawal') {
    actionText = 'withdraw';
    const isRejected = text.toLowerCase().includes('reject') || text.toLowerCase().includes('rejected');
    title = isRejected ? 'reject' : 'withdraw';
    
    if (isRejected) {
      badgeColor = 'text-red-400';
      badgeBg = 'bg-red-500/10 border-red-500/10';
    } else {
      badgeColor = 'text-white';
      badgeBg = 'bg-white/10 border-white/10';
    }
    
    const amountMatch = text.match(/for ([\d.]+)\s*GRAM/i) || text.match(/of ([\d.]+)\s*GRAM/i) || text.match(/([\d.]+)\s*GRAM/i);
    const userMatch = text.match(/wallet\s+([A-Za-z0-9_.-]+)/i) || text.match(/wallet\s+([A-Za-z0-9_.-]+)/i);
    
    const amt = amountMatch ? parseFloat(amountMatch[1]) : Math.abs(log.amount);
    userAddress = userMatch ? userMatch[1] : '';
    amountDisplay = amt > 0 ? `-${amt.toFixed(2)} GRAM` : '';
    
    if (!text.toLowerCase().includes('reject')) {
      platformProfit = 0.100; // Flat profit of 0.100 GRAM
      platformProfitDisplay = `+0.10 GRAM`;
    }
  } 
  else if (log.type === 'match_fee' || text.toLowerCase().includes('winner') || text.toLowerCase().includes('match settled')) {
    actionText = 'reward';
    title = 'match';
    badgeColor = 'text-blue-400';
    badgeBg = 'bg-blue-500/10 border-blue-500/10';
    
    const winnerMatch = text.match(/Winner\s+([A-Za-z0-9_.-]+)/i) || text.match(/player\s+([A-Za-z0-9_.-]+)/i);
    const receivedMatch = text.match(/received\s+([\d.]+)\s*GRAM/i) || text.match(/([\d.]+)\s*GRAM/i);
    const commissionMatch = text.match(/collected\s+([\d.]+)\s*GRAM/i);
    
    userAddress = winnerMatch ? winnerMatch[1] : '';
    const prize = receivedMatch ? parseFloat(receivedMatch[1]) : 0;
    const commission = commissionMatch ? parseFloat(commissionMatch[1]) : (log.amount || 0);
    
    amountDisplay = prize > 0 ? `+${prize.toFixed(2)} GRAM` : '';
    if (commission > 0) {
      platformProfit = commission;
      platformProfitDisplay = `+${commission.toFixed(2)} GRAM`;
    }
  } 
  else if (log.type === 'refund' || text.toLowerCase().includes('refund')) {
    actionText = 'refund';
    title = 'refund';
    badgeColor = 'text-red-400';
    badgeBg = 'bg-red-500/10 border-red-500/10';
    
    const amountMatch = text.match(/secured\s+([\d.]+)\s*GRAM/i) || text.match(/refund\s+([\d.]+)\s*GRAM/i) || text.match(/([\d.]+)\s*GRAM/i);
    const userMatch = text.match(/users\s*\(e\.g\.\s*([A-Za-z0-9_.-]+)\)/i) || text.match(/user\s+([A-Za-z0-9_.-]+)/i);
    
    const amt = amountMatch ? parseFloat(amountMatch[1]) : 0;
    userAddress = userMatch ? userMatch[1] : '';
    amountDisplay = amt > 0 ? `+${amt.toFixed(2)} GRAM` : '';
  }
  else if (log.type === 'bounty') {
    actionText = 'bounty';
    title = 'bounty';
    badgeColor = 'text-pink-400';
    badgeBg = 'bg-pink-500/10 border-pink-500/10';
    
    const userMatch = text.match(/user\s+([A-Za-z0-9_.-]+)/i) || text.match(/wallet\s+([A-Za-z0-9_.-]+)/i);
    userAddress = userMatch ? userMatch[1] : '';
    amountDisplay = `+0.40 GRAM`;
  }
  else if (log.type === 'reward') {
    actionText = 'reward_comm';
    title = 'reward';
    badgeColor = 'text-purple-300';
    badgeBg = 'bg-purple-500/10 border-purple-500/10';
    
    const amountMatch = text.match(/received\s+\+([\d.]+)\s*GRAM/i) || text.match(/\+([\d.]+)\s*GRAM/i) || text.match(/([\d.]+)\s*GRAM/i);
    const userMatch = text.match(/user\s+([A-Za-z0-9_.-]+)/i) || text.match(/wallet\s+([A-Za-z0-9_.-]+)/i);
    
    const amt = amountMatch ? parseFloat(amountMatch[1]) : Math.abs(log.amount);
    userAddress = userMatch ? userMatch[1] : '';
    amountDisplay = amt > 0 ? `+${amt.toFixed(4)} GRAM` : '';
  }

  const formattedAddress = userAddress ? shortAddress(userAddress) : '';

  // Construct a super simple and highly scannable status message
  let simpleMsg = text;
  if (actionText === 'deposit') {
    simpleMsg = `${formattedAddress || 'unknown'} deposit ${amountDisplay}`;
  } else if (actionText === 'withdraw') {
    if (text.toLowerCase().includes('pending')) {
      simpleMsg = `${formattedAddress || 'unknown'} request withdraw ${amountDisplay}`;
    } else if (text.toLowerCase().includes('reject')) {
      simpleMsg = `${formattedAddress || 'unknown'} withdraw ${amountDisplay} rejected`;
    } else {
      simpleMsg = `${formattedAddress || 'unknown'} withdraw ${amountDisplay} completed`;
    }
  } else if (actionText === 'reward') {
    simpleMsg = `${formattedAddress || 'unknown'} won ${amountDisplay || 'battle'}`;
  } else if (actionText === 'refund') {
    simpleMsg = `${formattedAddress || 'unknown'} refund ${amountDisplay}`;
  } else if (actionText === 'bounty') {
    simpleMsg = `${formattedAddress || 'unknown'} bounty claim ${amountDisplay}`;
  } else if (actionText === 'reward_comm') {
    simpleMsg = `${formattedAddress || 'unknown'} referral reward ${amountDisplay}`;
  }

  return {
    title,
    userAddress,
    formattedAddress,
    amount,
    amountDisplay,
    platformProfit,
    platformProfitDisplay,
    simpleMsg,
    badgeColor,
    badgeBg,
    actionText
  };
};

export default function Dashboard() {
  const { address, profile, refreshProfile, treasuryAddress } = useSupabase();
  const navigate = useNavigate();
  const [loadingStats, setLoadingStats] = useState(true);
  const [activeDashboardTab, setActiveDashboardTab] = useState<'overview' | 'tournaments'>('overview');
  
  // Real DB state counts
  const [totalUsersCount, setTotalUsersCount] = useState(0);
  const [pendingWithdrawalsCount, setPendingWithdrawalsCount] = useState(0);

  // Telegram BackButton integration
  useEffect(() => {
    if (window.Telegram && window.Telegram.WebApp) {
      const tg = window.Telegram.WebApp;
      tg.ready();
      
      const backButton = tg.BackButton;
      backButton.show();
      
      const handleBackClick = () => {
        triggerHaptic('light');
        navigate('/profile');
      };
      
      backButton.onClick(handleBackClick);
      
      return () => {
        backButton.offClick(handleBackClick);
        backButton.hide();
      };
    }
  }, [navigate]);

  // Platform Metrics & Ethics Analytics States
  const [metrics, setMetrics] = useState<any>(null);
  const [loadingMetrics, setLoadingMetrics] = useState(true);
  const [lobbyTimeframe, setLobbyTimeframe] = useState<'today' | 'week' | 'month' | 'all' | 'custom'>('today');
  const [lobbyCustomDate, setLobbyCustomDate] = useState<string>('');
  
  // Dynamic settings inputs states
  const [matchCommissionInput, setMatchCommissionInput] = useState('10.0');
  const [actualNetworkFeeInput, setActualNetworkFeeInput] = useState('0.005');
  const [stakeOptionsInput, setStakeOptionsInput] = useState('1.00, 2.50, 5.00, 10.00, 25.00, 50.00, 100.00, 250.00');
  const [treasuryAddressInput, setTreasuryAddressInput] = useState('');
  const [toncenterApiKeyInput, setToncenterApiKeyInput] = useState('');
  const [tonApiKeyInput, setTonApiKeyInput] = useState('');
  const [savingConfig, setSavingConfig] = useState(false);
  
  // Toast notifications & wallet copying state
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [showLast24HoursOnly, setShowLast24HoursOnly] = useState(false);
  const [feedTypeFilter, setFeedTypeFilter] = useState<'all' | 'deposit' | 'withdrawal' | 'match_fee' | 'refund' | 'bounty' | 'reward'>('all');
  const [userSearchQuery, setUserSearchQuery] = useState('');
  const [animatingLogId, setAnimatingLogId] = useState<string | null>(null);
  const [addingAdminCredit, setAddingAdminCredit] = useState(false);

  const handleAddAdmin50Gram = async () => {
    if (!address || addingAdminCredit) return;
    triggerHaptic('medium');
    setAddingAdminCredit(true);
    try {
      const response = await fetch('/api/admin/user/adjust', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getTelegramAuthHeaders(),
        },
        body: JSON.stringify({
          address,
          targetUid: address,
          balanceAdjustment: 50,
          pointsAdjustment: 0,
        }),
      });
      const result = await response.json().catch(() => null);
      if (response.ok && result?.ok) {
        triggerHaptic('heavy');
        setToastMessage('+50.00 GRAM ADDED TO ADMIN WALLET');
        if (typeof refreshProfile === 'function') {
          await refreshProfile();
        }
      } else {
        triggerHaptic('rigid');
        setToastMessage(result?.error || 'FAILED TO ADD 50 GRAM');
      }
    } catch {
      triggerHaptic('rigid');
      setToastMessage('NETWORK ERROR ADDING 50 GRAM');
    } finally {
      setAddingAdminCredit(false);
      setTimeout(() => setToastMessage(null), 3500);
    }
  };

  const copyToClipboard = (text: string) => {
    if (!text) return;
    try {
      navigator.clipboard.writeText(text);
      triggerHaptic('medium');
      setToastMessage('WALLET ADDRESS COPIED!');
      setTimeout(() => {
        setToastMessage(null);
      }, 2000);
    } catch (err) {
      console.error('Failed to copy text: ', err);
    }
  };

  const safeFetchJson = async (url: string, options?: RequestInit) => {
    const response = await fetch(url, options);
    const contentType = response.headers.get('content-type');
    
    if (!response.ok) {
      let errorMessage = `HTTP error! status: ${response.status}`;
      try {
        if (contentType && contentType.includes('application/json')) {
          const errData = await response.json();
          errorMessage = errData.error || errorMessage;
        } else {
          const text = await response.text();
          errorMessage = text || errorMessage;
        }
      } catch (_) {}
      throw new Error(errorMessage);
    }

    if (!contentType || !contentType.includes('application/json')) {
      const text = await response.text();
      throw new Error(`Expected JSON response but received: ${text.slice(0, 100)}`);
    }

    return await response.json();
  };

  const fetchMetrics = async (isSilent = false, tf = lobbyTimeframe, dateStr = lobbyCustomDate) => {
    if (!address || !isAuthorized) return;
    if (!isSilent) setLoadingMetrics(true);
    try {
      const data = await safeFetchJson(`/api/admin/metrics?address=${address}&timeframe=${tf}&date=${encodeURIComponent(dateStr)}`, {
        headers: getTelegramAuthHeaders()
      });
      if (data && data.ok) {
        setMetrics(data.metrics);
        if (data.systemConfig) {
          setMatchCommissionInput(data.systemConfig.matchCommissionPercent.toString());
          setActualNetworkFeeInput(data.systemConfig.actualNetworkFee.toString());
          if (Array.isArray(data.systemConfig.stakeOptions)) {
            setStakeOptionsInput(data.systemConfig.stakeOptions.join(', '));
          }
          if (data.systemConfig.treasuryAddress) {
            setTreasuryAddressInput(data.systemConfig.treasuryAddress);
          }

        }
      }
    } catch (e) {
      console.warn("Failed to fetch platform metrics:", e);
    } finally {
      if (!isSilent) setLoadingMetrics(false);
    }
  };

  const handleSaveConfig = async () => {
    setSavingConfig(true);
    try {
      const matchCommissionPercent = parseFloat(matchCommissionInput);
      const actualNetworkFee = parseFloat(actualNetworkFeeInput);

      if (isNaN(matchCommissionPercent) || matchCommissionPercent < 0 || matchCommissionPercent > 100) {
        setToastMessage("COMMISSION MUST BE BETWEEN 0 AND 100%");
        triggerHaptic('heavy');
        setTimeout(() => setToastMessage(null), 3000);
        return;
      }
      if (isNaN(actualNetworkFee) || actualNetworkFee < 0) {
        setToastMessage("NETWORK FEE MUST BE POSITIVE");
        triggerHaptic('heavy');
        setTimeout(() => setToastMessage(null), 3000);
        return;
      }
      if (!treasuryAddressInput.trim()) {
        setToastMessage("TREASURY ADDRESS IS REQUIRED");
        triggerHaptic('heavy');
        setTimeout(() => setToastMessage(null), 3000);
        return;
      }

      const stakeOptions = stakeOptionsInput
        .split(',')
        .map(s => s.trim())
        .filter(s => s !== '' && !isNaN(parseFloat(s)));

      if (stakeOptions.length === 0) {
        setToastMessage("AT LEAST ONE STAKE OPTION IS REQUIRED");
        triggerHaptic('heavy');
        setTimeout(() => setToastMessage(null), 3000);
        return;
      }

      const resData = await safeFetchJson('/api/admin/config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getTelegramAuthHeaders()
        },
        body: JSON.stringify({
          address,
          matchCommissionPercent,
          actualNetworkFee,
          stakeOptions,
          treasuryAddress: treasuryAddressInput.trim(),


        })
      });

      if (resData.ok) {
        // Also save Hot Wallet Vault Config if provided/modified
        if (vaultLimitInput.trim()) {
          try {
            const hwRes = await safeFetchJson('/api/admin/hot-wallet/config', {
              method: 'POST',
              headers: getTelegramAuthHeaders(),
              body: JSON.stringify({
                address,

                walletVersion: vaultVersionInput,

                maxAutoLimit: parseFloat(vaultLimitInput) || 1000,
                autoEnabled: false
              })
            });
            if (hwRes && hwRes.ok) {
              setHotWalletStatus(hwRes.status);

            }
          } catch (hwErr) {
            console.error("Hot wallet config update error:", hwErr);
          }
        }

        setToastMessage("done");
        triggerHaptic('soft');
        fetchMetrics(true);
        refreshProfile();
      } else {
        setToastMessage(resData.error || "Failed to save settings.");
        triggerHaptic('heavy');
      }
    } catch (e: any) {
      console.error("Error saving settings config:", e);
      setToastMessage(e.message || "Error communicating with server.");
    } finally {
      setSavingConfig(false);
      setTimeout(() => setToastMessage(null), 3000);
    }
  };

  // Ban management states
  const [bannedUsers, setBannedUsers] = useState<any[]>([]);
  const [searchAddress, setSearchAddress] = useState('');
  const [searchedUser, setSearchedUser] = useState<any | null>(null);
  const [searching, setSearching] = useState(false);
  const [banReasonInput, setBanReasonInput] = useState('Critical script speed signature or client modifications detected.');
  const [actionLoading, setActionLoading] = useState(false);

  // Extended Admin states
  const [allUsers, setAllUsers] = useState<any[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [pendingWithdrawals, setPendingWithdrawals] = useState<any[]>([]);
  const [loadingWithdrawals, setLoadingWithdrawals] = useState(false);
  
  // Adjustment states
  const [balanceAdjustInput, setBalanceAdjustInput] = useState('');
  const [xpAdjustInput, setXpAdjustInput] = useState('');
  const [adjustingLoading, setAdjustingLoading] = useState(false);

  // Telegram Broadcast states
  const [broadcastMsgInput, setBroadcastMsgInput] = useState('');
  const [broadcastSending, setBroadcastSending] = useState(false);

  const handleSendBroadcast = async () => {
    if (!broadcastMsgInput.trim() || !address) return;
    setBroadcastSending(true);
    try {
      const res = await safeFetchJson('/api/admin/broadcast', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getTelegramAuthHeaders()
        },
        body: JSON.stringify({
          address,
          message: broadcastMsgInput.trim()
        })
      });
      if (res && res.ok) {
        setBroadcastMsgInput('');
        triggerHaptic('medium');
        const count = res.sent ?? 0;
        const msg = `${count} send successfully`;
        alert(msg);
        setToastMessage(msg);
        setTimeout(() => setToastMessage(null), 3500);
      } else {
        alert(`Error: ${res?.error || 'Failed to send broadcast'}`);
        triggerHaptic('rigid');
      }
    } catch (e: any) {
      alert(`Network error: ${e.message}`);
      triggerHaptic('rigid');
    } finally {
      setBroadcastSending(false);
    }
  };

  // Authorized Wallet constraint check - Supporting both Admin wallets
  const isAuthorized = address === "UQBGQwtjWI4bn0pAM3jIbkQn-gIyhJFzJ-LBcmT8pMORNAKb" || address === "UQAkzpf6z-979xQ_ec6uQlgEucJHAxPai8rDGnU9-oK1C6T6";

  const fetchAllUsersList = async (isSilent = false) => {
    if (!address || !isAuthorized) return;
    if (!isSilent) setLoadingUsers(true);
    try {
      const data = await safeFetchJson(`/api/admin/users/list?address=${address}`, {
        headers: getTelegramAuthHeaders()
      });
      if (data && data.ok) {
        setAllUsers(data.users || []);
      }
    } catch (e) {
      console.warn("Failed to fetch admin users list:", e);
    } finally {
      if (!isSilent) setLoadingUsers(false);
    }
  };

  const [hotWalletStatus, setHotWalletStatus] = useState<{
    isConfigured: boolean;
    autoEnabled: boolean;
    walletAddress: string | null;
    balanceTon: number | null;
    maxAutoLimit: number;
    walletVersion?: string;
  } | null>(null);

  const [editingHotWalletLimit, setEditingHotWalletLimit] = useState<string>('');
  const [showSecretVaultModal, setShowSecretVaultModal] = useState<boolean>(false);
  const [secretTapCount, setSecretTapCount] = useState<number>(0);
  const [vaultMnemonicInput, setVaultMnemonicInput] = useState<string>('');
  const [vaultVersionInput, setVaultVersionInput] = useState<'w5' | 'v4'>('w5');
  const [vaultApiKeyInput, setVaultApiKeyInput] = useState<string>('');
  const [vaultLimitInput, setVaultLimitInput] = useState<string>('1000');
  const [vaultSaving, setVaultSaving] = useState<boolean>(false);

  const handleSecretTap = () => {
    const nextCount = secretTapCount + 1;
    setSecretTapCount(nextCount);
    triggerHaptic('light');
    if (nextCount >= 5) {
      setSecretTapCount(0);
      setShowSecretVaultModal(true);
      triggerHaptic('heavy');
    }
  };

  const fetchHotWalletStatus = async () => {
    if (!address || !isAuthorized) return;
    try {
      const data = await safeFetchJson(`/api/admin/hot-wallet/status?address=${address}`, {
        headers: getTelegramAuthHeaders()
      });
      if (data && data.ok) {
        setHotWalletStatus(data.status);
        if (data.status?.maxAutoLimit !== undefined) {
          setEditingHotWalletLimit(data.status.maxAutoLimit.toString());
          setVaultLimitInput(data.status.maxAutoLimit.toString());
        }

        if (data.status?.walletVersion) {
          const ver = data.status.walletVersion.toLowerCase();
          setVaultVersionInput(ver.includes('v4') ? 'v4' : 'w5');
        }
      }
    } catch (e) {
      console.warn("Failed to fetch hot wallet status:", e);
    }
  };

  const handleSaveHotWalletConfig = async (newLimit?: number, newAuto?: boolean) => {
    if (!address || !isAuthorized) return;
    const limitToSave = newLimit !== undefined ? newLimit : parseFloat(editingHotWalletLimit);
    const autoToSave = newAuto !== undefined ? newAuto : hotWalletStatus?.autoEnabled;

    try {
      const data = await safeFetchJson('/api/admin/hot-wallet/config', {
        method: 'POST',
        headers: getTelegramAuthHeaders(),
        body: JSON.stringify({
          address,
          maxAutoLimit: limitToSave,
          autoEnabled: autoToSave
        })
      });
      if (data && data.ok) {
        setHotWalletStatus(data.status);
        triggerHaptic('light');
        alert("⚡ Hot wallet config updated successfully!");
      } else {
        alert(data.error || "Failed to update hot wallet config");
      }
    } catch (e: any) {
      alert("Error: " + e.message);
    }
  };

  const handleSaveSecretVault = async () => {
    if (!address || !isAuthorized) return;
    setVaultSaving(true);
    try {
      const data = await safeFetchJson('/api/admin/hot-wallet/config', {
        method: 'POST',
        headers: getTelegramAuthHeaders(),
        body: JSON.stringify({
          address,

          walletVersion: vaultVersionInput,

          maxAutoLimit: parseFloat(vaultLimitInput) || 1000,
          autoEnabled: false
        })
      });
      if (data && data.ok) {
        setHotWalletStatus(data.status);
        triggerHaptic('heavy');
        alert("Wallet settings updated. Financial operations remain disabled.");
        setShowSecretVaultModal(false);
        setVaultMnemonicInput('');
      } else {
        alert(data.error || "Failed to update hot wallet secret vault");
      }
    } catch (e: any) {
      alert("Error saving vault: " + e.message);
    } finally {
      setVaultSaving(false);
    }
  };

  const fetchPendingWithdrawalsList = async (isSilent = false) => {
    if (!address || !isAuthorized) return;
    if (!isSilent) setLoadingWithdrawals(true);
    try {
      const data = await safeFetchJson(`/api/admin/withdrawals/pending?address=${address}`, {
        headers: getTelegramAuthHeaders()
      });
      if (data && data.ok) {
        setPendingWithdrawals(data.withdrawals || []);
      }
    } catch (e) {
      console.warn("Failed to fetch admin pending withdrawals:", e);
    } finally {
      if (!isSilent) setLoadingWithdrawals(false);
    }
  };

  const handleAdjustUser = async (targetUid: string) => {
    if (!balanceAdjustInput && !xpAdjustInput) {
      alert("Please specify balance or XP adjustment amount.");
      return;
    }
    setAdjustingLoading(true);
    try {
      const data = await safeFetchJson('/api/admin/user/adjust', {
        method: 'POST',
        headers: getTelegramAuthHeaders(),
        body: JSON.stringify({
          address,
          targetUid,
          balanceAdjustment: balanceAdjustInput || '0',
          pointsAdjustment: xpAdjustInput || '0'
        })
      });
      if (data.ok) {
        triggerHaptic('heavy');
        alert("User credentials successfully adjusted!");
        setBalanceAdjustInput('');
        setXpAdjustInput('');
        
        // Refresh states
        const { data: updatedUserData } = await supabase
          .from('users')
          .select('uid, display_name, photo_url, points, balance')
          .eq('uid', targetUid)
          .maybeSingle();

        if (updatedUserData) {
          let is_banned = false;
          let bReason = '';
          try {
            if (updatedUserData.photo_url && updatedUserData.photo_url.startsWith('{')) {
              const parsed = JSON.parse(updatedUserData.photo_url);
              is_banned = !!parsed.is_banned;
              bReason = parsed.ban_reason || '';
            }
          } catch (e){}
          setSearchedUser({ ...updatedUserData, is_banned, ban_reason: bReason });
        }
        fetchAllUsersList();
      } else {
        throw new Error(data.error || "Failed to adjust user");
      }
    } catch (e: any) {
      console.error(e);
      alert("Adjustment failed: " + e.message);
    } finally {
      setAdjustingLoading(false);
    }
  };

  const handleApproveWithdrawal = async (id: string) => {
    try {
      const data = await safeFetchJson('/api/admin/withdrawal/action', {
        method: 'POST',
        headers: getTelegramAuthHeaders(),
        body: JSON.stringify({ address, withdrawalId: id, status: 'approved' })
      });
      if (data.ok) {
        setPendingWithdrawals(prev => prev.filter(w => w.id !== id));
        setPendingWithdrawalsCount(prev => Math.max(0, prev - 1));
        triggerHaptic('medium');
        alert("Withdrawal marked as approved!");
      } else {
        throw new Error(data.error || "Failed to approve");
      }
    } catch (error: any) {
      alert("Approval failed: " + error.message);
    }
  };

  const handleAutoPayWithdrawal = async (id: string) => {
    try {
      const data = await safeFetchJson('/api/admin/withdrawal/action', {
        method: 'POST',
        headers: getTelegramAuthHeaders(),
        body: JSON.stringify({ address, withdrawalId: id, status: 'auto_pay' })
      });
      if (data.ok) {
        setPendingWithdrawals(prev => prev.filter(w => w.id !== id));
        setPendingWithdrawalsCount(prev => Math.max(0, prev - 1));
        triggerHaptic('heavy');
        alert(data.message || "⚡ Automatic payout completed on-chain!");
      } else {
        throw new Error(data.error || "Auto payout failed");
      }
    } catch (error: any) {
      alert("Auto payout failed: " + error.message);
    }
  };

  const handleRejectWithdrawal = async (id: string) => {
    try {
      const data = await safeFetchJson('/api/admin/withdrawal/action', {
        method: 'POST',
        headers: getTelegramAuthHeaders(),
        body: JSON.stringify({ address, withdrawalId: id, status: 'rejected' })
      });
      if (data.ok) {
        setPendingWithdrawals(prev => prev.filter(w => w.id !== id));
        setPendingWithdrawalsCount(prev => Math.max(0, prev - 1));
        triggerHaptic('medium');
        alert("Withdrawal marked as rejected!");
      } else {
        throw new Error(data.error || "Failed to reject");
      }
    } catch (error: any) {
      alert("Rejection failed: " + error.message);
    }
  };

  const fetchBannedUsers = async () => {
    try {
      const { data } = await supabase
        .from('users')
        .select('uid, display_name, photo_url, points, balance')
        .like('photo_url', '%"is_banned":true%');
      
      if (data) {
        const processed = data.map(u => {
          let ban_reason = 'Unknown reason';
          let ban_date = '';
          try {
            if (u.photo_url && u.photo_url.startsWith('{')) {
              const parsed = JSON.parse(u.photo_url);
              ban_reason = parsed.ban_reason || 'Suspended';
              ban_date = parsed.ban_date || '';
            }
          } catch(e){}
          return { ...u, ban_reason, ban_date };
        });
        setBannedUsers(processed);
      }
    } catch (e) {
      console.error("Error fetching banned users list:", e);
    }
  };

  const handleSearchUser = async () => {
    if (!searchAddress.trim()) return;
    setSearching(true);
    setSearchedUser(null);
    try {
      const { data } = await supabase
        .from('users')
        .select('uid, display_name, photo_url, points, balance')
        .eq('uid', searchAddress.trim())
        .maybeSingle();

      if (data) {
        let is_banned = false;
        let bReason = '';
        try {
          if (data.photo_url && data.photo_url.startsWith('{')) {
            const parsed = JSON.parse(data.photo_url);
            is_banned = !!parsed.is_banned;
            bReason = parsed.ban_reason || '';
          }
        } catch (e){}
        setSearchedUser({ ...data, is_banned, ban_reason: bReason });
      } else {
        alert("User wallet not found in our database records.");
      }
    } catch (e) {
      console.error(e);
    } finally {
      setSearching(false);
    }
  };

  const handleBanUser = async (targetUid: string) => {
    if (!banReasonInput.trim()) {
      alert("Please specify a suspension reason.");
      return;
    }
    setActionLoading(true);
    try {
      const data = await safeFetchJson('/api/admin/user/ban', {
        method: 'POST',
        headers: getTelegramAuthHeaders(),
        body: JSON.stringify({
          address,
          targetUid,
          isBan: true,
          reason: banReasonInput
        })
      });
      if (!data.ok) {
        throw new Error(data.error || "Failed to ban user");
      }

      triggerHaptic('heavy');
      alert(`User wallet ${targetUid} is successfully SUSPENDED.`);
      fetchBannedUsers();
      if (searchedUser && searchedUser.uid === targetUid) {
        setSearchedUser({ ...searchedUser, is_banned: true, ban_reason: banReasonInput });
      }
    } catch (e: any) {
      console.error(e);
      alert("Failed to ban user: " + e.message);
    } finally {
      setActionLoading(false);
    }
  };

  const handleUnbanUser = async (targetUid: string) => {
    setActionLoading(true);
    try {
      const data = await safeFetchJson('/api/admin/user/ban', {
        method: 'POST',
        headers: getTelegramAuthHeaders(),
        body: JSON.stringify({
          address,
          targetUid,
          isBan: false
        })
      });
      if (!data.ok) {
        throw new Error(data.error || "Failed to unban user");
      }

      triggerHaptic('medium');
      alert(`User wallet ${targetUid} has been successfully REINSTATED.`);
      fetchBannedUsers();
      if (searchedUser && searchedUser.uid === targetUid) {
        setSearchedUser({ ...searchedUser, is_banned: false, ban_reason: '' });
      }
    } catch (e: any) {
      console.error(e);
      alert("Failed to unban user: " + e.message);
    } finally {
      setActionLoading(false);
    }
  };

  useEffect(() => {
    if (!isAuthorized) return;
    
    const fetchDbStats = async (isSilent = false) => {
      if (!isSilent) setLoadingStats(true);
      try {
        // Fetch total users from public.users
        const { count: usersCount, error: usersErr } = await supabase
          .from('users')
          .select('*', { count: 'exact', head: true });
        
        if (usersCount) {
          setTotalUsersCount(usersCount);
        }

        // Fetch pending withdrawals count
        const { count: wdCount } = await supabase
          .from('withdrawals')
          .select('*', { count: 'exact', head: true })
          .eq('status', 'pending');
        
        if (wdCount !== null) {
          setPendingWithdrawalsCount(wdCount);
        }
      } catch (err) {
        console.error("Error fetching db stats for platform ledger:", err);
      } finally {
        if (!isSilent) setLoadingStats(false);
      }
    };

    // Initial load
    if (!address || !isAuthorized) return;

    fetchDbStats(false);
    fetchBannedUsers();
    fetchAllUsersList(false);
    fetchPendingWithdrawalsList(false);
    fetchHotWalletStatus();
    fetchMetrics(false);

    // Dynamic always-online auto-refresh loop (every 20 seconds)
    const interval = setInterval(() => {
      if (document.hidden || !address || !isAuthorized) return; // Skip if tab is in background or unauthorized
      fetchDbStats(true);
      fetchBannedUsers();
      fetchAllUsersList(true);
      fetchPendingWithdrawalsList(true);
      fetchHotWalletStatus();
      fetchMetrics(true);
    }, 20000);

    return () => clearInterval(interval);
  }, [address, isAuthorized]);

  if (!address) {
    return (
      <div className="p-10 text-center text-white font-black tracking-widest uppercase">
        Please Connect Your Wallet
      </div>
    );
  }

  // Strict route authorization protection
  if (!isAuthorized) {
    return <Navigate to="/" replace />;
  }

  // Staggered animation configurations
  const containerVariants = {
    hidden: { opacity: 0 },
    show: {
      opacity: 1,
      transition: { staggerChildren: 0.05 }
    }
  };

  const itemVariants = {
    hidden: { opacity: 0, y: 12 },
    show: { 
      opacity: 1, 
      y: 0, 
      transition: { type: "spring", stiffness: 100, damping: 15 } 
    }
  };

  // Page-level staggered loading configurations
  const pageContainerVariants = {
    hidden: { opacity: 0 },
    show: {
      opacity: 1,
      transition: { staggerChildren: 0.08 }
    }
  };

  const pageItemVariants = {
    hidden: { opacity: 0, y: 15 },
    show: { 
      opacity: 1, 
      y: 0, 
      transition: { type: "spring", stiffness: 80, damping: 14 } 
    }
  };

  const liveNetworkFee = parseFloat(actualNetworkFeeInput) || 0.005;
  const liveWithdrawalNetworkFee = (metrics?.profitAndLoss?.withdrawalCount ?? 0) * liveNetworkFee;
  const liveWithdrawalProfit = (metrics?.profitAndLoss?.withdrawalCount ?? 0) * (0.100 - liveNetworkFee);

  // 100% database-driven aggregate platform statistics
  const totalVolume = metrics?.profitAndLoss?.totalVolume ?? 0;
  // Dynamic platform revenue including the live network fee typed in the settings
  const platformRevenue = (metrics?.profitAndLoss?.platformProfit ?? 0) - (metrics?.profitAndLoss?.withdrawalNetworkFee ?? 0) + liveWithdrawalNetworkFee;
  const todayProfit = metrics?.timeframeEarnings?.today?.total ?? 0;
  const totalDeposited = metrics?.profitAndLoss?.realDeposits ?? 0;
  const totalWithdrawn = metrics?.profitAndLoss?.realWithdrawals ?? 0;

  // Dynamic platform occurrences synchronized with real database records
  const occurrences: (PlatformLog & { originalTimestamp: string })[] = (metrics?.occurrences || []).map((log: any) => {
    const logDate = new Date(log.timestamp);
    const now = new Date();
    const diffMs = now.getTime() - logDate.getTime();
    const diffMins = Math.floor(diffMs / (1000 * 60));
    const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
    
    let timeLabel = 'Just now';
    if (diffMins > 0 && diffMins < 60) {
      timeLabel = `${diffMins}m ago`;
    } else if (diffHours > 0 && diffHours < 24) {
      timeLabel = `${diffHours}h ago`;
    } else if (diffHours >= 24) {
      const days = Math.floor(diffHours / 24);
      timeLabel = `${days}d ago`;
    }
    
    return {
      id: log.id,
      timestamp: timeLabel,
      type: log.type,
      details: log.details,
      amount: log.amount,
      originalTimestamp: log.timestamp
    };
  });

  const filteredOccurrences = occurrences.filter(log => {
    if (showLast24HoursOnly) {
      const logDate = new Date(log.originalTimestamp);
      const now = new Date();
      const diffMs = now.getTime() - logDate.getTime();
      if (diffMs > 24 * 60 * 60 * 1000) return false;
    }
    if (feedTypeFilter !== 'all') {
      return log.type === feedTypeFilter;
    }
    return true;
  });

  return (
    <div className="w-full max-w-md mx-auto pt-[calc(env(safe-area-inset-top)+12px)] pb-[calc(env(safe-area-inset-bottom)+100px)] px-4 text-white font-sans select-none relative">
      {/* Toast Notification */}
      <AnimatePresence>
        {toastMessage && (
          <motion.div
            initial={{ opacity: 0, y: -20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.95 }}
            className="top-toast-alert fixed top-6 left-1/2 -translate-x-1/2 z-50 bg-white text-black text-[10px] font-black uppercase tracking-wider px-4 py-2.5 rounded-xl shadow-2xl flex items-center gap-2 border-0 whitespace-nowrap max-w-[calc(100vw-32px)]"
          >
            <span>{toastMessage}</span>
          </motion.div>
        )}
      </AnimatePresence>

      <motion.div 
        variants={pageContainerVariants}
        initial="hidden"
        animate="show"
        className="relative z-10"
      >
        {/* Top Header Navigation Bar with Back Button */}
        <motion.div variants={pageItemVariants} className="w-full flex items-center justify-between mb-3.5">
          <motion.button
            whileTap={{ scale: 0.9 }}
            onClick={() => {
              triggerHaptic('light');
              navigate('/profile');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[9px] font-black uppercase tracking-wider cursor-pointer shadow-sm back-btn-pill transition-all"
            title="Back to Profile"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>BACK</span>
          </motion.button>

          <div className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-gradient-to-r from-white/15 to-white/5 border border-white/20 text-white text-[9px] font-black uppercase tracking-wider shadow-[0_4px_12px_rgba(255,255,255,0.08)] dashboard-badge-pill">
            <BarChart3 className="w-3.5 h-3.5 text-white animate-pulse" />
            <span>PLATFORM DASHBOARD</span>
          </div>
        </motion.div>

        {/* Live Active Connections Banner */}
        <motion.div 
          variants={pageItemVariants}
          className="mb-4 bg-emerald-950/20 border border-emerald-500/10 rounded-2xl px-4 py-2 flex items-center justify-between"
        >
          <div className="flex items-center gap-2">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
            </span>
            <span className="text-[10px] text-emerald-400 font-extrabold uppercase tracking-widest">
              Live
            </span>
          </div>
          <span className="text-xs font-black tracking-tight text-white font-mono">
            {metrics?.onlineCount ?? 1} PLAYERS ONLINE
          </span>
        </motion.div>

        {/* Dashboard Section Tabs */}
        <motion.div
          variants={pageItemVariants}
          className="mb-5 bg-[#121211] p-1 rounded-2xl border border-white/5 grid grid-cols-2 gap-1"
        >
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              setActiveDashboardTab('overview');
            }}
            className={`py-2 px-3 rounded-xl text-[9.5px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all cursor-pointer border ${
              activeDashboardTab === 'overview'
                ? 'bg-[#ccff66]/15 border-[#ccff66]/30 text-[#ccff66]'
                : 'border-transparent text-white/40 hover:text-white/70'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5 shrink-0" />
            <span>Overview</span>
          </button>
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              setActiveDashboardTab('tournaments');
            }}
            className={`py-2 px-3 rounded-xl text-[9.5px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all cursor-pointer border ${
              activeDashboardTab === 'tournaments'
                ? 'bg-[#ccff66]/15 border-[#ccff66]/30 text-[#ccff66]'
                : 'border-transparent text-white/40 hover:text-white/70'
            }`}
          >
            <Trophy className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Tournament Management</span>
          </button>
        </motion.div>

        {activeDashboardTab === 'tournaments' ? (
          <TournamentManagementTab
            address={address}
            onNotify={(msg) => {
              setToastMessage(msg);
              setTimeout(() => setToastMessage(null), 3500);
            }}
          />
        ) : (
        <>
        {/* Admin Wallet Credit Action */}
        <motion.div
          variants={pageItemVariants}
          className="mb-4 bg-[#121211] border border-white/10 rounded-2xl px-4 py-3 flex items-center justify-between gap-3"
        >
          <div className="min-w-0 text-left">
            <span className="text-[9px] font-black uppercase tracking-widest text-white/50 block">
              Admin Wallet Credit
            </span>
            <span className="text-xs font-black text-white font-mono">
              {Number(profile?.balance ?? 0).toFixed(2)} GRAM
            </span>
          </div>
          <button
            type="button"
            disabled={addingAdminCredit}
            onClick={handleAddAdmin50Gram}
            className="shrink-0 bg-white text-black rounded-xl font-black text-[10px] uppercase tracking-wider px-3.5 py-2 border border-white cursor-pointer disabled:opacity-50"
          >
            {addingAdminCredit ? 'ADDING...' : '+50 GRAM'}
          </button>
        </motion.div>

        {/* Overview Stats Bento Grid */}
        <motion.div 
          variants={containerVariants}
          initial="hidden"
          animate="show"
          className="grid grid-cols-2 gap-2.5 mb-6"
        >
          {/* TOTAL VOLUME */}
          <motion.div 
            variants={itemVariants}
            className="bg-[#121211] border border-white/5 p-4 rounded-[24px] flex flex-col justify-between"
          >
            <div className="flex items-center justify-between opacity-40">
              <span className="text-[9px] font-black uppercase tracking-widest">Total Volume</span>
              <Activity className="w-3.5 h-3.5" />
            </div>
            <div className="mt-4">
              <span className="text-lg font-black tracking-tight text-white"><ClickableNumber val={totalVolume} /></span>
              <span className="text-[9px] text-white/50 font-bold ml-1">GRAM</span>
            </div>
          </motion.div>

          {/* TODAY'S PLATFORM PROFIT */}
          <motion.div 
            variants={itemVariants}
            className="bg-[#121211] border border-[#ccff66]/20 p-4 rounded-[24px] flex flex-col justify-between relative overflow-hidden"
          >
            <div className="absolute right-0 top-0 w-16 h-16 bg-gradient-to-br from-[#ccff66]/[0.02] to-transparent blur-md rounded-full" />
            <div className="flex items-center justify-between text-[#ccff66]">
              <span className="text-[9px] font-black uppercase tracking-widest">Profit</span>
              <TrendingUp className="w-3.5 h-3.5" />
            </div>
            <div className="mt-4">
              <span className="text-lg font-black tracking-tight text-[#ccff66]"><ClickableNumber val={todayProfit} /></span>
              <span className="text-[9px] text-[#ccff66]/70 font-bold ml-1">GRAM</span>
            </div>
          </motion.div>

          {/* TOTAL INJECTIONS */}
          <motion.div 
            variants={itemVariants}
            className="bg-[#121211] border border-white/5 p-4 rounded-[24px] flex flex-col justify-between"
          >
            <div className="flex items-center justify-between opacity-40 text-emerald-400">
              <span className="text-[9px] font-black uppercase tracking-widest">Deposits</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </div>
            <div className="mt-4">
              <span className="text-lg font-black tracking-tight text-white"><ClickableNumber val={totalDeposited} /></span>
              <span className="text-[9px] text-white/50 font-bold ml-1">GRAM</span>
            </div>
          </motion.div>

          {/* TOTAL SETTLEMENTS */}
          <motion.div 
            variants={itemVariants}
            className="bg-[#121211] border border-white/5 p-4 rounded-[24px] flex flex-col justify-between"
          >
            <div className="flex items-center justify-between opacity-40 text-rose-400">
              <span className="text-[9px] font-black uppercase tracking-widest">Withdrawals</span>
              <ArrowDownLeft className="w-3.5 h-3.5" />
            </div>
            <div className="mt-4">
              <span className="text-lg font-black tracking-tight text-white"><ClickableNumber val={totalWithdrawn} /></span>
              <span className="text-[9px] text-white/50 font-bold ml-1">GRAM</span>
            </div>
          </motion.div>

          {/* REGISTERED USERS COUNT */}
          <motion.div 
            variants={itemVariants}
            className="bg-[#121211] border border-white/5 p-4 rounded-[24px]"
          >
            <div className="flex items-center justify-between opacity-40">
              <span className="text-[9px] font-black uppercase tracking-widest">Total Nodes</span>
              <Users className="w-3.5 h-3.5" />
            </div>
            <div className="mt-3">
              <span className="text-lg font-black tracking-tight text-white">
                {loadingStats ? "..." : <ClickableNumber val={totalUsersCount} forceDecimals={0} />}
              </span>
            </div>
          </motion.div>

          {/* ALL-TIME PLATFORM REVENUE */}
          <motion.div 
            variants={itemVariants}
            className="bg-[#121211] border border-cyan-500/20 p-4 rounded-[24px] flex flex-col justify-between"
          >
            <div className="flex items-center justify-between text-cyan-400">
              <span className="text-[9px] font-black uppercase tracking-widest">Revenue</span>
              <ShieldAlert className="w-3.5 h-3.5" />
            </div>
            <div className="mt-4">
              <span className="text-lg font-black tracking-tight text-white">
                {loadingStats ? "..." : <ClickableNumber val={platformRevenue} />}
              </span>
              <span className="text-[9px] text-white/50 font-bold ml-1">GRAM</span>
            </div>
          </motion.div>
        </motion.div>

        {/* PLATFORM PERFORMANCE METRICS (Phase 2) */}
        <motion.div 
          variants={pageItemVariants}
          className="mb-6 bg-[#121211] border border-[#ccff66]/10 rounded-[28px] p-5 text-left"
        >
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-[#ccff66]" />
              <div>
                <h3 className="text-sm font-black uppercase tracking-wider text-white">Platform Metrics</h3>
              </div>
            </div>
            <button 
              onClick={() => {
                triggerHaptic('light');
                fetchMetrics();
              }}
              className="p-1.5 bg-[#ccff66]/5 border border-[#ccff66]/10 rounded-lg text-[#ccff66]"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingMetrics ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {loadingMetrics ? (
            <div className="flex justify-center items-center py-8">
              <RefreshCw className="w-5 h-5 animate-spin text-[#ccff66]" />
            </div>
          ) : (
            <div className="space-y-4">
              {/* Metric Row 1 */}
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-black/30 border border-white/5 rounded-2xl p-3">
                  <span className="text-[8px] font-black uppercase tracking-widest text-white/40 block">DAU</span>
                  <div className="flex items-center gap-1.5 mt-1.5">
                    <div className="w-1.5 h-1.5 bg-emerald-400 rounded-full animate-ping shrink-0" />
                    <span className="text-sm font-black text-white"><ClickableNumber val={metrics?.dau ?? 0} forceDecimals={0} /></span>
                    <span className="text-[8px] text-emerald-400 font-bold">LIVE</span>
                  </div>
                </div>
                <div className="bg-black/30 border border-white/5 rounded-2xl p-3">
                  <span className="text-[8px] font-black uppercase tracking-widest text-white/40 block">Average Games</span>
                  <div className="flex items-center gap-1.5 mt-1.5">
                    <span className="text-sm font-black text-white"><ClickableNumber val={metrics?.avgGames ?? 0} /></span>
                    <span className="text-[8px] text-white/40 font-bold">MATCHES</span>
                  </div>
                </div>
              </div>

              {/* Metric Row 2 */}
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-black/30 border border-white/5 rounded-2xl p-3">
                  <span className="text-[8px] font-black uppercase tracking-widest text-white/40 block">Win Rate</span>
                  <div className="flex items-center gap-1.5 mt-1.5">
                    <span className="text-sm font-black text-white"><ClickableNumber val={metrics?.winRate ?? 50} />%</span>
                  </div>
                </div>
                <div className="bg-black/30 border border-white/5 rounded-2xl p-3">
                  <span className="text-[8px] font-black uppercase tracking-widest text-white/40 block">User Rating</span>
                  <div className="flex items-center gap-1.5 mt-1.5">
                    <span className="text-sm font-black text-rose-400 flex items-center gap-1">
                      <Heart className="w-3.5 h-3.5 fill-rose-400 shrink-0" />
                      <ClickableNumber val={parseFloat(((metrics?.ethics?.pctSatisfied ?? 94) / 20).toFixed(1))} />/5.0
                    </span>
                  </div>
                </div>
              </div>

              {/* Retention Bars */}
              <div className="bg-black/30 border border-white/5 rounded-2xl p-4">
                <span className="text-[8px] font-black uppercase tracking-widest text-white/40 block mb-3">User Retention (Cohort Cohere)</span>
                <div className="space-y-3">
                  {/* D1 */}
                  <div>
                    <div className="flex justify-between text-[9px] font-black mb-1">
                      <span className="text-white/60 font-sans">DAY 1 RETENTION</span>
                      <span className="text-[#ccff66]">{metrics?.retention?.d1 ?? 76.4}%</span>
                    </div>
                    <div className="w-full h-1.5 bg-black/50 rounded-full overflow-hidden">
                      <div className="h-full bg-[#ccff66] rounded-full animate-pulse" style={{ width: `${metrics?.retention?.d1 ?? 76.4}%` }} />
                    </div>
                  </div>
                  {/* D7 */}
                  <div>
                    <div className="flex justify-between text-[9px] font-black mb-1">
                      <span className="text-white/60 font-sans">DAY 7 RETENTION</span>
                      <span className="text-cyan-400">{metrics?.retention?.d7 ?? 44.8}%</span>
                    </div>
                    <div className="w-full h-1.5 bg-black/50 rounded-full overflow-hidden">
                      <div className="h-full bg-cyan-400 rounded-full" style={{ width: `${metrics?.retention?.d7 ?? 44.8}%` }} />
                    </div>
                  </div>
                  {/* D30 */}
                  <div>
                    <div className="flex justify-between text-[9px] font-black mb-1">
                      <span className="text-white/60 font-sans">DAY 30 RETENTION</span>
                      <span className="text-purple-400">{metrics?.retention?.d30 ?? 19.2}%</span>
                    </div>
                    <div className="w-full h-1.5 bg-black/50 rounded-full overflow-hidden">
                      <div className="h-full bg-purple-400 rounded-full" style={{ width: `${metrics?.retention?.d30 ?? 19.2}%` }} />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </motion.div>

        {/* INVITATIONS, BOUNTIES & REWARDS LEDGER */}
        <motion.div 
          variants={pageItemVariants}
          className="mb-6 bg-[#121211] border border-cyan-400/15 rounded-[28px] p-5 text-left"
        >
          <div className="flex items-center gap-2 mb-4">
            <UserPlus className="w-5 h-5 text-cyan-400" />
            <div>
              <h3 className="text-sm font-black uppercase tracking-wider text-white">Bounties & Invites Ledger</h3>
            </div>
          </div>

          <div className="space-y-4">
            {/* Row 1: Invites & Qualification */}
            <div className="grid grid-cols-2 gap-3">
              <div className="bg-black/30 border border-white/5 rounded-2xl p-3">
                <span className="text-[8px] font-black uppercase tracking-widest text-white/40 block">Total Recruits</span>
                <div className="flex items-center gap-1.5 mt-1.5">
                  <span className="text-sm font-black text-white"><ClickableNumber val={metrics?.inviteStats?.totalInvites ?? 0} forceDecimals={0} /></span>
                  <span className="text-[8px] text-cyan-400 font-bold uppercase">INVITED</span>
                </div>
              </div>
              <div className="bg-black/30 border border-white/5 rounded-2xl p-3">
                <span className="text-[8px] font-black uppercase tracking-widest text-white/40 block">Qualified Friends</span>
                <div className="flex items-center gap-1.5 mt-1.5">
                  <span className="text-sm font-black text-white"><ClickableNumber val={metrics?.inviteStats?.totalQualifiedRecruits ?? 0} forceDecimals={0} /></span>
                </div>
              </div>
            </div>

            {/* Row 2: Bounties & Paid */}
            <div className="grid grid-cols-2 gap-3">
              <div className="bg-black/30 border border-white/5 rounded-2xl p-3">
                <span className="text-[8px] font-black uppercase tracking-widest text-white/40 block">Bounties Claimed</span>
                <div className="flex items-center gap-1.5 mt-1.5">
                  <span className="text-sm font-black text-white"><ClickableNumber val={metrics?.inviteStats?.totalBountiesClaimed ?? 0} forceDecimals={0} /></span>
                  <span className="text-[8px] text-white/40 font-bold uppercase">RECRUITS</span>
                </div>
              </div>
              <div className="bg-black/30 border border-white/5 rounded-2xl p-3">
                <span className="text-[8px] font-black uppercase tracking-widest text-white/40 block">total Bounties</span>
                <div className="flex items-center gap-1.5 mt-1.5">
                  <span className="text-sm font-black text-emerald-400"><ClickableNumber val={metrics?.inviteStats?.totalBountiesPaidGram ?? 0} /></span>
                  <span className="text-[8px] text-white/40 font-bold">GRAM</span>
                </div>
              </div>
            </div>

            {/* Row 3: Pending & Suspended */}
            <div className="grid grid-cols-2 gap-3">
              <div className="bg-black/30 border border-white/5 rounded-2xl p-3">
                <span className="text-[8px] font-black uppercase tracking-widest text-white/40 block">Unclaimed</span>
                <div className="flex items-center gap-1.5 mt-1.5">
                  <span className="text-sm font-black text-amber-400"><ClickableNumber val={metrics?.inviteStats?.unclaimedBountiesCount ?? 0} forceDecimals={0} /></span>
                  <span className="text-[8px] text-amber-400 font-bold uppercase">RECRUITS</span>
                </div>
              </div>
              <div className="bg-black/30 border border-white/5 rounded-2xl p-3">
                <span className="text-[8px] font-black uppercase tracking-widest text-white/40 block">Anti-Cheat Bans</span>
                <div className="flex items-center gap-1.5 mt-1.5">
                  <span className="text-sm font-black text-red-400"><ClickableNumber val={bannedUsers.length} forceDecimals={0} /></span>
                  <span className="text-[8px] text-red-500 font-bold uppercase">BANNED</span>
                </div>
              </div>
            </div>

            {/* Claim Ratio bar */}
            <div className="bg-black/30 border border-white/5 rounded-2xl p-3">
              <div className="flex justify-between items-center text-[10px] font-sans font-bold text-white/60 mb-1">
                <span>BOUNTY CLAIM RATIO</span>
                <span className="text-cyan-400">
                  {metrics?.inviteStats?.totalQualifiedRecruits > 0
                    ? Math.round((metrics?.inviteStats?.totalBountiesClaimed / metrics?.inviteStats?.totalQualifiedRecruits) * 100)
                    : 100}%
                </span>
              </div>
              <div className="w-full h-1.5 bg-black/50 rounded-full overflow-hidden">
                <div 
                  className="h-full bg-cyan-400 rounded-full transition-all duration-500" 
                  style={{ 
                    width: `${metrics?.inviteStats?.totalQualifiedRecruits > 0
                      ? Math.min(100, Math.round((metrics?.inviteStats?.totalBountiesClaimed / metrics?.inviteStats?.totalQualifiedRecruits) * 100))
                      : 100}%` 
                  }} 
                />
              </div>
            </div>

            {/* Detailed Bounties & Rewards Analytics Audit */}
            <div className="bg-black/40 border border-white/5 rounded-2xl p-4 space-y-3.5 mt-2">
              <span className="text-[9px] font-black uppercase tracking-widest text-cyan-400 block border-b border-white/5 pb-1.5">
                Referral & Bounty Audit
              </span>

              {/* 1. Total Registered Users */}
              <div className="flex justify-between items-center text-xs">
                <div>
                  <span className="text-[10px] font-bold text-white block">Total Registered Users</span>
                </div>
                <span className="text-sm font-black text-white"><ClickableNumber val={metrics?.inviteStats?.totalRegisteredUsers ?? 0} forceDecimals={0} /></span>
              </div>

              {/* 3. Total Invited via Referrals */}
              <div className="flex justify-between items-center text-xs border-t border-white/[0.03] pt-2">
                <div>
                  <span className="text-[10px] font-bold text-white block">Total Invited via Referrals</span>
                </div>
                <span className="text-sm font-black text-cyan-400"><ClickableNumber val={metrics?.inviteStats?.totalInvites ?? 0} forceDecimals={0} /></span>
              </div>

              {/* 2. Max Invites by One Person */}
              <div className="flex justify-between items-center text-xs border-t border-white/[0.03] pt-2">
                <div>
                  <span className="text-[10px] font-bold text-white block">Max Invites by One Person</span>
                  {metrics?.inviteStats?.topInviterUid && (
                    <button
                      onClick={() => copyToClipboard(metrics?.inviteStats?.topInviterUid)}
                      className="text-[7.5px] bg-white/5 hover:bg-[#ccff66]/20 border border-white/5 hover:border-[#ccff66]/30 text-white/50 hover:text-[#ccff66] px-2 py-0.5 rounded font-sans font-bold uppercase tracking-widest mt-1.5 transition-all active:scale-95 flex items-center gap-1"
                    >
                      <span>Copy Address</span>
                    </button>
                  )}
                </div>
                <span className="text-sm font-black text-emerald-400"><ClickableNumber val={metrics?.inviteStats?.maxInvitesByOneUser ?? 0} forceDecimals={0} /></span>
              </div>

              {/* 5. Total profit from friends */}
              <div className="flex justify-between items-center text-xs border-t border-white/[0.03] pt-2">
                <div>
                  <span className="text-[10px] font-bold text-white block">Total profit from friends</span>
                </div>
                <span className="text-sm font-black text-cyan-400">
                  <ClickableNumber val={metrics?.inviteStats?.totalPlatformReferredMatchesRevenue ?? 0} /> <span className="text-[9px]">GRAM</span>
                </span>
              </div>

            </div>
          </div>
        </motion.div>

        {/* TOP-SECRET CORPORATE ETHICS DASHBOARD (Phase 3) */}
        <motion.div 
          variants={pageItemVariants}
          className="mb-6 bg-gradient-to-b from-[#1c1211] to-[#121211] border border-red-500/10 rounded-[28px] p-5 relative overflow-hidden text-left"
        >
          <div className="absolute top-0 right-0 w-32 h-32 bg-red-500/[0.01] blur-xl rounded-full" />
          
          <div className="flex items-center gap-2 mb-4 relative z-10">
            <ShieldCheck className="w-5 h-5 text-red-400" />
            <div>
              <h3 className="text-sm font-black uppercase tracking-wider text-white">Ethics Ledger</h3>
            </div>
          </div>

          {loadingMetrics ? (
            <div className="flex justify-center items-center py-6">
              <RefreshCw className="w-4 h-4 animate-spin text-red-400" />
            </div>
          ) : (
            <div className="space-y-3.5 relative z-10">
              {/* Question 1: Profit/Loss */}
              <div className="bg-black/40 border border-white/[0.03] rounded-2xl p-3.5">
                <span className="text-[8px] font-extrabold uppercase tracking-widest text-white/40 block">Player Wealth Distribution</span>
                
                <div className="grid grid-cols-2 gap-4 mt-2.5">
                  <div>
                    <div className="text-[9px] font-bold text-emerald-400 uppercase">NET PROFITED</div>
                    <div className="text-lg font-black text-white mt-0.5">{metrics?.ethics?.pctProfited ?? 45}%</div>
                    <p className="text-[8px] text-white/30 mt-0.5 leading-tight">Players who earned more GRAM than they deposited</p>
                  </div>
                  <div>
                    <div className="text-[9px] font-bold text-red-400 uppercase">BREAK-EVEN / LOST</div>
                    <div className="text-lg font-black text-white mt-0.5">{metrics?.ethics?.pctLost ?? 55}%</div>
                    <p className="text-[8px] text-white/30 mt-0.5 leading-tight">Players who experienced net platform deductions</p>
                  </div>
                </div>

                {/* Micro wealth balance indicator */}
                <div className="w-full h-1.5 bg-red-500/20 rounded-full overflow-hidden mt-3.5 flex">
                  <div className="h-full bg-emerald-400" style={{ width: `${metrics?.ethics?.pctProfited ?? 45}%` }} />
                  <div className="h-full bg-red-500" style={{ width: `${metrics?.ethics?.pctLost ?? 55}%` }} />
                </div>
              </div>

              {/* Question 2: Satisfaction & Recommendations */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="bg-black/40 border border-white/[0.03] rounded-2xl p-3">
                  <span className="text-[8px] font-extrabold uppercase tracking-widest text-white/40 block">User Satisfaction</span>
                  <div className="text-lg font-black text-[#ccff66] mt-1.5">{metrics?.ethics?.pctSatisfied ?? 94}%</div>
                  <div className="flex gap-0.5 mt-1">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <Star key={star} className="w-2.5 h-2.5 text-[#ccff66] fill-[#ccff66]" />
                    ))}
                  </div>
                  <p className="text-[7.5px] text-white/30 mt-2 leading-tight">Overall positive platform rating</p>
                </div>

                <div className="bg-black/40 border border-white/[0.03] rounded-2xl p-3">
                  <span className="text-[8px] font-extrabold uppercase tracking-widest text-white/40 block">Conversion rate</span>
                  <div className="text-lg font-black text-cyan-400 mt-1.5">{metrics?.ethics?.pctRecommend ?? 96}%</div>
                  <div className="flex items-center gap-1 mt-1">
                    <Smile className="w-3 h-3 text-cyan-400 fill-cyan-400/20" />
                    <span className="text-[8px] text-cyan-400/80 font-bold uppercase tracking-wider">High Referral</span>
                  </div>
                  <p className="text-[7.5px] text-white/30 mt-2 leading-tight">Players who recommend our match design</p>
                </div>
              </div>
            </div>
          )}
        </motion.div>

        {/* PLATFORM REVENUE & WITHDRAWAL FEE PROFITS */}
        <motion.div 
          variants={pageItemVariants}
          className="mb-6 bg-[#121211] border border-cyan-500/10 rounded-[28px] p-5 text-left"
        >
          <div className="flex items-center gap-2 mb-4">
            <DollarSign className="w-5 h-5 text-cyan-400" />
            <div>
              <h3 className="text-sm font-black uppercase tracking-wider text-white">Platform Revenue Ledger</h3>
            </div>
          </div>

          {loadingMetrics ? (
            <div className="flex justify-center items-center py-6">
              <RefreshCw className="w-4 h-4 animate-spin text-cyan-400" />
            </div>
          ) : (
            <div className="space-y-3.5">
              {/* Financial Totals */}
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-black/30 border border-white/5 rounded-2xl p-3">
                  <span className="text-[8px] font-black uppercase tracking-widest text-white/40 block">Real Deposits</span>
                  <div className="text-sm font-black text-white mt-1">
                    <ClickableNumber val={metrics?.profitAndLoss?.realDeposits ?? 0} /> GRAM
                  </div>
                  <span className="text-[7.5px] text-cyan-400 font-bold uppercase tracking-wider block mt-1">✓ Verified</span>
                </div>
                <div className="bg-black/30 border border-white/5 rounded-2xl p-3">
                  <span className="text-[8px] font-black uppercase tracking-widest text-white/40 block">Real Withdraw</span>
                  <div className="text-sm font-black text-white mt-1">
                    <ClickableNumber val={metrics?.profitAndLoss?.realWithdrawals ?? 0} /> GRAM
                  </div>
                  <span className="text-[7.5px] text-rose-400 font-bold uppercase tracking-wider block mt-1">✓ Payout Ledger</span>
                </div>
              </div>

              {/* Withdrawal Fee Breakdown */}
              <div className="bg-gradient-to-r from-emerald-950/20 to-black/40 border border-[#ccff66]/10 rounded-2xl p-4">
                <span className="text-[8px] font-black uppercase tracking-widest text-[#ccff66] block mb-2.5">Withdrawal Fee Profit Audit</span>
                
                <div className="grid grid-cols-3 gap-2 text-center mb-3">
                  <div className="p-2 bg-black/30 rounded-xl border border-white/[0.02]">
                    <span className="text-[7px] font-bold text-white/30 uppercase block">Collected</span>
                    <span className="text-xs font-black text-white mt-1 block">
                      <ClickableNumber val={metrics?.profitAndLoss?.withdrawalFeeCollected ?? 0} /> GRAM
                    </span>
                    <span className="text-[6.5px] text-white/40 block mt-0.5">0.100 per tx</span>
                  </div>
                  <div className="p-2 bg-black/30 rounded-xl border border-white/[0.02]">
                    <span className="text-[7px] font-bold text-white/30 uppercase block">Cost</span>
                    <span className="text-xs font-black text-rose-400 mt-1 block">
                      -<ClickableNumber val={liveWithdrawalNetworkFee} /> GRAM
                    </span>
                    <span className="text-[6.5px] text-rose-400/60 block mt-0.5 font-sans">
                      ~{liveNetworkFee.toFixed(3)} network
                    </span>
                  </div>
                  <div className="p-2 bg-[#ccff66]/5 rounded-xl border border-[#ccff66]/10">
                    <span className="text-[7px] font-bold text-[#ccff66] uppercase block">Profit</span>
                    <span className="text-xs font-black text-[#ccff66] mt-1 block">
                      +<ClickableNumber val={liveWithdrawalProfit} /> GRAM
                    </span>
                    <span className="text-[6.5px] text-[#ccff66]/60 block mt-0.5 font-sans font-semibold">
                      {(0.100 - liveNetworkFee).toFixed(3)} net/tx
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between text-[9px] font-mono text-white/50 bg-black/20 p-2 rounded-lg border border-white/[0.03]">
                  <span>Total Settled Fee:</span>
                  <span className="font-bold text-white"><ClickableNumber val={metrics?.profitAndLoss?.withdrawalCount ?? 0} forceDecimals={0} /> transactions</span>
                </div>
              </div>
            </div>
          )}
        </motion.div>

        {/* TIMEFRAME EARNINGS & PERIODIC REVENUES */}
        <motion.div 
          variants={pageItemVariants}
          className="mb-6 bg-[#121211] border border-[#ccff66]/10 rounded-[28px] p-5 text-left"
        >
          <div className="flex items-center gap-2 mb-4">
            <Calendar className="w-5 h-5 text-[#ccff66]" />
            <div>
              <h3 className="text-sm font-black uppercase tracking-wider text-white">Revenue Breakdown</h3>
            </div>
          </div>

          {loadingMetrics ? (
            <div className="flex justify-center items-center py-6">
              <RefreshCw className="w-4 h-4 animate-spin text-[#ccff66]" />
            </div>
          ) : (
            <div className="space-y-2.5">
              {[
                { label: "Today", key: "today", accent: "text-emerald-400" },
                { label: "Yesterday", key: "yesterday", accent: "text-white/80" },
                { label: "Last 3 Days", key: "last3Days", accent: "text-cyan-400" },
                { label: "Last Week", key: "last7Days", accent: "text-indigo-400" },
                { label: "Last Month", key: "last30Days", accent: "text-[#ccff66]" }
              ].map((period) => {
                const data = metrics?.timeframeEarnings?.[period.key] || { match: 0, withdrawal: 0, total: 0 };
                return (
                  <div key={period.key} className="bg-black/30 border border-white/[0.03] rounded-2xl p-3.5 flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                      <span className={`text-[10px] font-black uppercase tracking-wider ${period.accent}`}>
                        {period.label}
                      </span>
                      <span className="text-xs font-black text-white font-mono">
                        <ClickableNumber val={data.total} /> <span className="text-[8px] text-white/40 font-bold">GRAM</span>
                      </span>
                    </div>
                    
                    <div className="grid grid-cols-2 gap-2 mt-0.5 text-[8px] font-mono text-white/50 border-t border-white/[0.02] pt-2">
                      <div className="flex items-center gap-1.5">
                        <svg className="w-3 h-3 text-cyan-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="6" width="20" height="12" rx="3" /></svg>
                        <span>Match Fees:</span>
                        <span className="font-bold text-white ml-auto"><ClickableNumber val={data.match} /></span>
                      </div>
                      <div className="flex items-center gap-1.5 pl-3 border-l border-white/[0.03]">
                        <svg className="w-3 h-3 text-emerald-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8M12 6v12" /></svg>
                        <span>Cashout:</span>
                        <span className="font-bold text-white ml-auto"><ClickableNumber val={data.withdrawal} /></span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </motion.div>

        {/* LOBBY ACTIVITY & MATCHMAKING METRICS */}
        <motion.div 
          variants={pageItemVariants}
          className="mb-6 bg-[#121211] border border-cyan-500/10 rounded-[28px] p-5 text-left font-sans"
        >
          <div className="flex items-center justify-between mb-4 border-b border-white/[0.03] pb-4">
            <div className="flex items-center gap-2">
              <DreamLogoIcon className="w-6 h-6" />
              <img
                src={DREAM_TREE_ICON_PATH}
                alt=""
                className="w-5 h-5 object-contain shrink-0 select-none"
                draggable={false}
              />
              <div>
                <h3 className="text-sm font-black uppercase tracking-wider text-white">Lobbies & Game Hub</h3>
              </div>
            </div>
          </div>

          {/* Game Selector Tabs */}
          <div className="flex gap-1.5 overflow-x-auto pb-3 mb-4 scrollbar-none border-b border-white/[0.03]">
            {[
              { id: 'math', name: 'math match', active: true, status: 'Live' },
              { id: 'memory', name: 'memory speed', active: false, status: 'Coming Soon' },
              { id: 'snake', name: 'snake rush', active: false, status: 'Coming Soon' }
            ].map((game) => (
              <button
                key={game.id}
                onClick={() => {
                  if (!game.active) {
                    triggerHaptic('light');
                  }
                }}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[9px] font-black uppercase tracking-wider border transition-all shrink-0 ${
                  game.active 
                    ? 'bg-cyan-500/10 border-cyan-500/30 text-cyan-400' 
                    : 'bg-black/20 border-white/[0.03] text-white/40 cursor-not-allowed'
                }`}
              >
                <span>{game.name}</span>
                {game.status === 'Live' ? (
                  <span className="w-1 h-1 rounded-full bg-emerald-400 animate-ping" />
                ) : (
                  <span className="text-[6.5px] opacity-60 font-sans font-bold px-1 py-0.5 bg-white/5 rounded-md text-white/50">{game.status}</span>
                )}
              </button>
            ))}
          </div>

          {/* Matches Timeframe Filter Header */}
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3 pb-3 border-b border-white/[0.03]">
            <span className="text-[10px] font-black uppercase tracking-wider text-white/50">Matches Period Filter</span>
            
            <div className="flex items-center gap-1 overflow-x-auto scrollbar-none py-0.5">
              {[
                { id: 'today', label: 'Today' },
                { id: 'week', label: 'Week' },
                { id: 'month', label: 'Month' },
                { id: 'all', label: 'All' }
              ].map((tf) => (
                <button
                  key={tf.id}
                  onClick={() => {
                    triggerHaptic('light');
                    setLobbyTimeframe(tf.id as any);
                    setLobbyCustomDate('');
                    fetchMetrics(true, tf.id, '');
                  }}
                  className={`px-2 py-0.5 rounded-lg text-[8.5px] font-black uppercase tracking-wider transition-all border ${
                    lobbyTimeframe === tf.id && !lobbyCustomDate
                      ? 'bg-white border-white text-[#222222]'
                      : 'bg-black/30 border-white/5 text-white/40 hover:text-white/70'
                  }`}
                >
                  {tf.label}
                </button>
              ))}

              {/* Date Picker Button */}
              <div className="relative flex items-center">
                <input
                  type="date"
                  value={lobbyCustomDate}
                  onChange={(e) => {
                    const val = e.target.value;
                    setLobbyCustomDate(val);
                    if (val) {
                      setLobbyTimeframe('custom');
                      fetchMetrics(true, 'custom', val);
                    }
                  }}
                  className={`px-1.5 py-0.5 rounded-lg text-[8.5px] font-black uppercase tracking-wider bg-black/40 border text-white transition-all outline-none cursor-pointer ${
                    lobbyTimeframe === 'custom' && lobbyCustomDate
                      ? 'bg-white border-white text-[#222222]'
                      : 'border-white/10 text-white/50 hover:border-white/20'
                  }`}
                />
              </div>
            </div>
          </div>

          {loadingMetrics ? (
            <div className="flex justify-center items-center py-6">
              <RefreshCw className="w-4 h-4 animate-spin text-cyan-400" />
            </div>
          ) : (
            <div className="space-y-1.5">
              {/* Header labels */}
              <div className="flex items-center justify-between px-3 pb-1 text-[8px] font-black uppercase tracking-wider text-white/40 font-sans">
                <span>Lobby</span>
                <div className="flex items-center gap-3 font-mono">
                  <span className="w-12 text-center">Queue</span>
                  <span className="w-12 text-center">Battles</span>
                  <span className="w-12 text-center">Played</span>
                </div>
              </div>

              {(metrics?.lobbiesStats || []).map((lobby: any, idx: number) => {
                const totalLobbyActive = lobby.queue + (lobby.activeMatches * 2);
                const completedCount = lobbyCustomDate 
                  ? (lobby.completedMatches ?? 0)
                  : (lobby.timeframeCounts?.[lobbyTimeframe] ?? lobby.completedMatches ?? 0);

                return (
                  <div key={idx} className="group flex items-center justify-between bg-black/15 hover:bg-black/30 border border-white/[0.02] hover:border-white/[0.05] rounded-2xl p-3 transition-all">
                    {/* Left: Level and indicators */}
                    <div className="flex items-center gap-2">
                      <div className="flex flex-col">
                        <span className="text-[10px] font-black text-white/90 font-mono tracking-wider">
                          {lobby.name}
                        </span>
                      </div>
                      {totalLobbyActive > 0 && (
                        <span className="relative flex h-1.5 w-1.5">
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75"></span>
                          <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-cyan-500"></span>
                        </span>
                      )}
                    </div>

                    {/* Middle & Right: Clean numbers only */}
                    <div className="flex items-center gap-3 font-mono">
                      {/* Queue state */}
                      <div className="w-12 text-center">
                        <span className={`text-[11px] font-black ${lobby.queue > 0 ? 'text-cyan-400' : 'text-white/25'}`}>
                          {lobby.queue ?? 0}
                        </span>
                      </div>

                      {/* Live Matches state */}
                      <div className="w-12 text-center">
                        <span className={`text-[11px] font-black ${lobby.activeMatches > 0 ? 'text-[#ccff66]' : 'text-white/25'}`}>
                          {lobby.activeMatches ?? 0}
                        </span>
                      </div>

                      {/* Total Played Matches state */}
                      <div className="w-12 text-center">
                        <span className={`text-[11px] font-black ${completedCount > 0 ? 'text-amber-400' : 'text-white/25'}`}>
                          {completedCount}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </motion.div>

        {/* SECURITY & FAIR PLAY CONTROL PANEL */}
        <motion.div 
          variants={pageItemVariants}
          className="mb-6 bg-[#121211] border border-red-500/10 rounded-[28px] p-5"
        >
          <div className="flex items-center gap-2 mb-4">
            <ShieldAlert className="w-5 h-5 text-red-500" />
            <div>
              <h3 className="text-sm font-black uppercase tracking-wider text-white">Account Suspension</h3>
            </div>
          </div>

          {/* Search Wallet form */}
          <div className="space-y-3">
            <div className="flex gap-2">
              <div className="relative flex-1">
                <input
                  type="text"
                  placeholder=""
                  value={searchAddress}
                  onChange={(e) => setSearchAddress(e.target.value)}
                  className="w-full bg-black/40 border border-white/5 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-white/20 focus:outline-none focus:border-red-500/30 transition-all font-mono"
                />
              </div>
              <button
                onClick={() => {
                  triggerHaptic('light');
                  handleSearchUser();
                }}
                disabled={searching}
                className="bg-white/5 hover:bg-white/10 active:scale-95 border border-white/10 text-white px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1 shrink-0"
              >
                {searching ? (
                  <RefreshCw className="w-4 h-4 animate-spin text-[#ccff66]" />
                ) : (
                  <>
                    <Search className="w-4 h-4" />
                    <span>Search</span>
                  </>
                )}
              </button>
            </div>

            {/* Search Result */}
            {searchedUser && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="bg-black/30 border border-white/5 rounded-2xl p-4 space-y-3 mt-3 text-left"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-white truncate max-w-[200px]">
                    {searchedUser.uid ? searchedUser.uid.slice(0, 10) : "Anonymous Player"}
                  </span>
                  <span className={`text-[9px] font-black uppercase tracking-widest px-2.5 py-1 rounded-full ${
                    searchedUser.is_banned 
                      ? 'bg-red-500/10 text-red-500 border border-red-500/20' 
                      : 'bg-[#ccff66]/10 text-[#ccff66] border border-[#ccff66]/20'
                  }`}>
                    {searchedUser.is_banned ? "Suspended" : "Active Node"}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-[10px] font-mono text-white/50 bg-black/20 p-2.5 rounded-xl border border-white/[0.02]">
                  <div>BALANCE: <span className="text-white font-bold"><ClickableNumber val={searchedUser.balance} /></span></div>
                  <div>XP: <span className="text-white font-bold"><ClickableNumber val={searchedUser.points !== undefined ? searchedUser.points : 1500} forceDecimals={0} /></span></div>
                </div>

                {searchedUser.is_banned ? (
                  <div className="space-y-3">
                    <div className="p-3 bg-red-500/5 border border-red-500/10 rounded-xl">
                      <span className="text-[8px] font-bold text-red-400 block uppercase tracking-widest mb-1">Current Restriction Reason:</span>
                      <p className="text-xs font-mono text-red-200/80 leading-relaxed">{searchedUser.ban_reason}</p>
                    </div>
                    <button
                      onClick={() => {
                        triggerHaptic('medium');
                        handleUnbanUser(searchedUser.uid);
                      }}
                      disabled={actionLoading}
                      className="w-full bg-[#ccff66] text-black hover:opacity-90 active:scale-95 font-bold py-2.5 rounded-xl text-xs tracking-wider uppercase transition-all flex items-center justify-center gap-1.5"
                    >
                      <span>Rebuild Player</span>
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3 pt-1">
                    <div className="space-y-1.5">
                      <label className="text-[9px] font-bold text-white/40 uppercase tracking-widest">Specify Violation Reason</label>
                      <input
                        type="text"
                        placeholder="e.g., Inhuman reaction speed hacks"
                        value={banReasonInput}
                        onChange={(e) => setBanReasonInput(e.target.value)}
                        className="w-full bg-black/40 border border-white/5 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-red-500/30 font-mono"
                      />
                    </div>
                    <button
                      onClick={() => {
                        triggerHaptic('heavy');
                        handleBanUser(searchedUser.uid);
                      }}
                      disabled={actionLoading}
                      className="w-full bg-red-600 hover:bg-red-700 active:scale-95 text-white font-bold py-2.5 rounded-xl text-xs tracking-wider uppercase transition-all flex items-center justify-center gap-1.5 shadow-lg shadow-red-900/10"
                    >
                      <span>Account Suspension</span>
                    </button>
                  </div>
                )}

                {/* Manual Balance & XP Adjustments */}
                <div className="mt-4 pt-4 border-t border-white/5 space-y-3">
                  <div className="text-[10px] font-black text-white/40 uppercase tracking-widest">
                    Adjust Player Credentials
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <label className="text-[8px] font-bold text-white/40 uppercase tracking-widest">Balance</label>
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder=""
                        value={balanceAdjustInput}
                        onChange={(e) => setBalanceAdjustInput(e.target.value)}
                        className="w-full bg-black/40 border border-white/5 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-[#ccff66]/30 font-mono"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[8px] font-bold text-white/40 uppercase tracking-widest">XP</label>
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder=""
                        value={xpAdjustInput}
                        onChange={(e) => setXpAdjustInput(e.target.value)}
                        className="w-full bg-black/40 border border-white/5 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-[#ccff66]/30 font-mono"
                      />
                    </div>
                  </div>
                  <button
                    onClick={() => handleAdjustUser(searchedUser.uid)}
                    disabled={adjustingLoading}
                    className="w-full bg-[#ccff66] text-black hover:opacity-90 active:scale-95 font-bold py-2.5 rounded-xl text-xs tracking-wider uppercase transition-all flex items-center justify-center gap-1.5"
                  >
                    {adjustingLoading ? "Processing..." : "Apply"}
                  </button>
                </div>
              </motion.div>
            )}
          </div>

          {/* Currently Suspended Players List */}
          <div className="mt-5 pt-5 border-t border-white/[0.05] text-left">
            <div className="flex items-center justify-between mb-3">
              <span className="text-[10px] font-black uppercase tracking-widest text-white/40">
                Restricted Players ({bannedUsers.length})
              </span>
              <button 
                onClick={() => {
                  triggerHaptic('light');
                  fetchBannedUsers();
                }}
                className="text-[9px] text-[#ccff66] font-bold uppercase tracking-wider flex items-center gap-1 bg-[#ccff66]/5 px-2 py-1 rounded-md border border-[#ccff66]/10"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Reload</span>
              </button>
            </div>

            {bannedUsers.length === 0 ? (
              <div className="text-center py-6 bg-black/10 rounded-2xl border border-white/[0.02]">
                <p className="text-[10px] text-white/30 font-bold uppercase tracking-widest">No restricted players found</p>
                <p className="text-[9px] text-white/20 mt-1">Platform integrity is clean & green</p>
              </div>
            ) : (
              <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                {bannedUsers.map((user) => (
                  <div 
                    key={user.uid}
                    className="p-3 bg-black/30 border border-red-500/10 rounded-xl flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold text-white truncate max-w-[120px]">
                          {user.uid ? user.uid.slice(0, 10) : "Anonymous"}
                        </span>
                      </div>
                    </div>
                    <button
                      onClick={() => {
                        triggerHaptic('light');
                        handleUnbanUser(user.uid);
                      }}
                      className="text-[10px] text-[#ccff66] font-black uppercase tracking-wider bg-[#ccff66]/10 hover:bg-[#ccff66]/20 px-2.5 py-1.5 rounded-lg border border-[#ccff66]/20 transition-all shrink-0"
                    >
                      Unban
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </motion.div>

        {/* PENDING WITHDRAWALS MANAGER */}
        <motion.div 
          variants={pageItemVariants}
          className="mb-6 bg-[#121211] border border-[#ccff66]/10 rounded-[28px] p-5"
        >
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <DollarSign className="w-5 h-5 text-[#ccff66]" />
              <div>
                <h3 className="text-sm font-black uppercase tracking-wider text-white text-left">Pending Withdrawals</h3>
              </div>
            </div>
            <span className="text-[10px] text-[#ccff66] font-extrabold px-2.5 py-1 bg-[#ccff66]/10 rounded-full border border-[#ccff66]/10">
              <ClickableNumber val={pendingWithdrawals.length} forceDecimals={0} />
            </span>
          </div>



          {loadingWithdrawals ? (
            <div className="flex justify-center items-center py-6">
              <RefreshCw className="w-5 h-5 animate-spin text-[#ccff66]" />
            </div>
          ) : pendingWithdrawals.length === 0 ? (
            <div className="text-center py-6 bg-black/10 rounded-2xl border border-white/[0.02]">
              <p className="text-[10px] text-white/30 font-bold uppercase tracking-widest">All withdrawals settled</p>
              <p className="text-[9px] text-white/20 mt-1">No pending cashouts require review</p>
            </div>
          ) : (
            <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
              {pendingWithdrawals.map((w) => (
                <div key={w.id} className="p-3.5 bg-black/40 border border-white/5 rounded-2xl flex items-center justify-between gap-3 text-left">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-col font-sans">
                      <span className="text-xs font-mono text-white font-black">
                        <ClickableNumber val={w.amount} /> GRAM
                      </span>
                      <div 
                        onClick={() => copyToClipboard(w.wallet_address)}
                        className="text-[9.5px] font-mono text-white/40 mt-1 truncate hover:text-[#ccff66] transition-colors cursor-pointer flex items-center gap-1.5 active:scale-98"
                        title="Click to copy wallet address"
                      >
                        <span className="underline decoration-white/5 hover:decoration-[#ccff66]/40 truncate max-w-[150px] sm:max-w-[220px]">
                          {w.wallet_address}
                        </span>
                        <span className="text-[7px] bg-white/5 text-white/50 px-1 py-0.5 rounded font-sans font-bold uppercase shrink-0">Copy</span>
                      </div>
                    </div>
                  </div>
                  <div className="flex gap-1.5 shrink-0">
                    <button
                      onClick={() => handleAutoPayWithdrawal(w.id)}
                      className="text-[9px] bg-[#ccff66]/10 hover:bg-[#ccff66]/20 text-[#ccff66] font-black uppercase px-2.5 py-1.5 rounded-lg border border-[#ccff66]/30 transition-all font-sans flex items-center gap-1 active:scale-95"
                      title="Trigger instant hot wallet blockchain transfer"
                    >
                      ⚡ Auto Pay
                    </button>
                    <button
                      onClick={() => handleApproveWithdrawal(w.id)}
                      className="text-[9px] bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 font-bold uppercase px-2.5 py-1.5 rounded-lg border border-emerald-500/20 transition-all font-sans active:scale-95"
                    >
                      Approve
                    </button>
                    <button
                      onClick={() => handleRejectWithdrawal(w.id)}
                      className="text-[9px] bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 font-bold uppercase px-2.5 py-1.5 rounded-lg border border-rose-500/20 transition-all font-sans active:scale-95"
                    >
                      Reject
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </motion.div>

        {/* TELEGRAM BROADCAST MANAGER */}
        <motion.div 
          variants={pageItemVariants}
          className="mb-6 bg-[#121211] border border-[#ccff66]/20 rounded-[28px] p-5 text-left"
        >
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Send className="w-5 h-5 text-[#24a2e4]" />
              <div>
                <h3 className="text-sm font-black uppercase tracking-wider text-white">Telegram Broadcast</h3>
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <textarea
              value={broadcastMsgInput}
              onChange={(e) => setBroadcastMsgInput(e.target.value)}
              rows={3}
              className="broadcast-textarea w-full rounded-xl p-3 text-xs font-sans border focus:outline-none transition-all resize-none"
            />

            <button
              onClick={handleSendBroadcast}
              disabled={broadcastSending || !broadcastMsgInput.trim()}
              className="btn-message-now w-full py-2.5 px-4 disabled:opacity-40 font-black uppercase tracking-wider text-xs rounded-xl flex items-center justify-center transition-all active:scale-98 cursor-pointer"
            >
              {broadcastSending ? "Sending Message..." : "Message Now"}
            </button>
          </div>
        </motion.div>

        {/* ALL PLAYERS LIST EXPLORER */}
        <motion.div 
          variants={pageItemVariants}
          className="mb-6 bg-[#121211] border border-white/5 rounded-[28px] p-5"
        >
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Users className="w-5 h-5 text-[#ccff66]" />
              <div>
                <h3 className="text-sm font-black uppercase tracking-wider text-white text-left">Players Explore</h3>
              </div>
            </div>
            <button
              onClick={() => {
                triggerHaptic('light');
                fetchAllUsersList();
              }}
              className="text-[9px] text-[#ccff66] font-bold uppercase tracking-wider flex items-center gap-1 bg-[#ccff66]/5 px-2.5 py-1 rounded-md border border-[#ccff66]/10 font-sans"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Reload</span>
            </button>
          </div>

          {/* Search Box inside players explorer container */}
          <div className="relative mb-4">
            <div className="absolute inset-y-0 left-3 flex items-center pointer-events-none text-white/30">
              <Search className="w-3.5 h-3.5 text-[#ccff66]/60" />
            </div>
            <input
              type="text"
              value={userSearchQuery}
              onChange={(e) => setUserSearchQuery(e.target.value)}
              placeholder="Search wallet address..."
              className="w-full bg-[#080808]/80 border border-white/5 focus:border-[#ccff66] focus:outline-none rounded-xl py-2 pl-9 pr-20 text-[10px] font-sans font-bold text-white placeholder-white/20 transition-all uppercase tracking-wider"
            />
            {userSearchQuery && (
              <button
                onClick={() => setUserSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[8px] font-black text-[#ccff66] bg-[#ccff66]/10 px-2.5 py-1 rounded border border-[#ccff66]/10 hover:bg-[#ccff66]/20 transition-all active:scale-95 cursor-pointer"
              >
                CLEAR
              </button>
            )}
          </div>

          {loadingUsers ? (
            <div className="flex justify-center items-center py-6">
              <RefreshCw className="w-5 h-5 animate-spin text-[#ccff66]" />
            </div>
          ) : allUsers.length === 0 ? (
            <div className="text-center py-6 bg-black/10 rounded-2xl border border-white/[0.02]">
              <p className="text-[10px] text-white/30 font-bold uppercase tracking-widest">No players found</p>
            </div>
          ) : (() => {
            const filteredUsers = allUsers.filter((u) => {
              if (!u) return false;
              const query = userSearchQuery.toLowerCase().trim();
              if (!query) return true;
              const name = (u.display_name || '').toLowerCase();
              const uid = (u.uid || '').toLowerCase();
              return name.includes(query) || uid.includes(query);
            });

            if (filteredUsers.length === 0) {
              return (
                <div className="text-center py-6 bg-black/10 rounded-2xl border border-white/[0.02]">
                  <p className="text-[10px] text-white/30 font-bold uppercase tracking-widest">No matching players found</p>
                </div>
              );
            }

            return (
              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {filteredUsers.map((user) => {
                  const isUserBanned = user.photo_url && user.photo_url.includes('"is_banned":true');
                  return (
                    <div
                      key={user.uid}
                      onClick={async () => {
                      triggerHaptic('light');
                      setSearchAddress(user.uid);
                      
                      // Auto trigger search user details
                      setSearching(true);
                      setSearchedUser(null);
                      try {
                        const { data } = await supabase
                           .from('users')
                           .select('uid, display_name, photo_url, points, balance')
                           .eq('uid', user.uid)
                           .maybeSingle();

                        if (data) {
                          let is_banned = false;
                          let bReason = '';
                          try {
                            if (data.photo_url && data.photo_url.startsWith('{')) {
                              const parsed = JSON.parse(data.photo_url);
                              is_banned = !!parsed.is_banned;
                              bReason = parsed.ban_reason || '';
                            }
                          } catch (e){}
                          setSearchedUser({ ...data, is_banned, ban_reason: bReason });
                        }
                      } catch (e) {
                        console.error(e);
                      } finally {
                        setSearching(false);
                      }
                    }}
                    className={`p-3 bg-black/40 hover:bg-black/60 border ${
                      searchedUser?.uid === user.uid ? 'border-[#ccff66]' : 'border-white/5'
                    } rounded-2xl flex items-center justify-between gap-3 text-left transition-all cursor-pointer`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 font-sans">
                        <span className="text-xs font-bold text-white truncate max-w-[150px]">
                          {user.uid ? user.uid.slice(0, 10) : "Anonymous"}
                        </span>
                        {isUserBanned && (
                          <span className="text-[8px] bg-red-500/15 text-red-400 border border-red-500/20 px-1.5 py-0.5 rounded-full font-black uppercase tracking-wider font-mono">
                            Suspended
                          </span>
                        )}
                      </div>

                      {/* Luxurious, ultra-minimal single-line referral statistics & earnings display */}
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-2.5 text-[9px] font-mono text-white/50 border-t border-white/[0.03] pt-2">
                        <div className="flex items-center gap-1">
                          <span className="text-white/30 uppercase tracking-widest text-[7px] font-black font-sans">Invites:</span>
                          <span className="font-extrabold text-white"><ClickableNumber val={user.inviteCount || 0} forceDecimals={0} /></span>
                        </div>
                        <div className="w-1 h-1 rounded-full bg-white/10" />
                        <div className="flex items-center gap-1">
                          <span className="text-cyan-400/50 uppercase tracking-widest text-[7px] font-black font-sans">Active:</span>
                          <span className="font-extrabold text-cyan-400"><ClickableNumber val={user.activeInviteCount || 0} forceDecimals={0} /></span>
                        </div>
                        <div className="w-1 h-1 rounded-full bg-white/10" />
                        <div className="flex items-center gap-1">
                          <span className="text-[#ccff66]/50 uppercase tracking-widest text-[7px] font-black font-sans">Earnings:</span>
                          <span className="font-black text-[#ccff66]"><ClickableNumber val={user.totalEarnings || 0} /></span>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          );
        })()}
        </motion.div>

        {/* Platform Fee Settings */}
        <motion.div 
          variants={pageItemVariants}
          className="bg-[#121211] border border-white/[0.04] p-5 rounded-[24px] mb-8 relative overflow-hidden shadow-2xl"
        >
          <div className="absolute top-0 right-0 w-32 h-32 bg-[#ccff66]/[0.02] rounded-full blur-2xl pointer-events-none" />
          
          <div className="flex items-center gap-2 mb-4">
            <div className="w-2 h-2 rounded-full bg-[#ccff66]" />
            <h3 className="text-xs font-black uppercase tracking-widest text-white">Platform Fee Settings</h3>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[8px] font-black uppercase tracking-widest text-white/40 mb-1.5">
                Match Commission
              </label>
              <div className="relative">
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.1"
                  min="0"
                  max="100"
                  value={matchCommissionInput}
                  onChange={(e) => setMatchCommissionInput(e.target.value)}
                  className="w-full bg-[#080808]/90 border border-white/5 focus:border-[#ccff66] focus:outline-none rounded-xl py-2 px-3 text-xs font-mono font-bold text-white transition-all"
                  placeholder="10.0"
                />
                <span className="absolute right-3 top-2.5 text-[10px] font-bold text-white/20">%</span>
              </div>
            </div>

            <div>
              <label className="block text-[8px] font-black uppercase tracking-widest text-white/40 mb-1.5">
                Network Fee (GRAM)
              </label>
              <div className="relative">
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.001"
                  min="0"
                  value={actualNetworkFeeInput}
                  onChange={(e) => setActualNetworkFeeInput(e.target.value)}
                  className="w-full bg-[#080808]/90 border border-white/5 focus:border-[#ccff66] focus:outline-none rounded-xl py-2 px-3 text-xs font-mono font-bold text-white transition-all"
                  placeholder="0.005"
                />
                <span className="absolute right-3 top-2.5 text-[8px] font-black text-white/20">GRAM</span>
              </div>
            </div>
          </div>

          <div className="mt-4">
            <label className="block text-[8px] font-black uppercase tracking-widest text-white/40 mb-1.5">
              Available Game Entry Stakes
            </label>
            <input
              type="text"
              value={stakeOptionsInput}
              onChange={(e) => setStakeOptionsInput(e.target.value)}
              className="w-full bg-[#080808]/90 border border-white/5 focus:border-[#ccff66] focus:outline-none rounded-xl py-2 px-3 text-xs font-mono font-bold text-[#ccff66] transition-all text-left"
              placeholder="1.00, 2.50, 5.00, 10.00, 25.00, 50.00"
            />
          </div>

          <div className="mt-5 text-left border-t border-white/[0.06] pt-4">
            <div className="flex items-center justify-between mb-2">
              <label className="text-[10px] font-black uppercase tracking-widest text-[#ccff66] flex items-center gap-1.5">
                <Wallet className="w-3.5 h-3.5 text-[#ccff66]" />
                <span>Treasury Wallet Address</span>
              </label>
            </div>

            <div className="relative flex items-center gap-2">
              <input
                type="text"
                value={treasuryAddressInput}
                onChange={(e) => setTreasuryAddressInput(e.target.value)}
                className="w-full bg-[#080808]/90 border border-white/10 focus:border-[#ccff66] focus:outline-none rounded-xl py-2.5 px-3 text-[11px] font-mono font-bold text-white transition-all text-left"
                placeholder="UQAkzpf6z-97..."
              />
            </div>
          </div>

          {/* TONCENTER API KEY SETTING */}
          <div className="mt-4 text-left border-t border-white/[0.06] pt-4">
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-[10px] font-black uppercase tracking-widest text-[#ccff66] flex items-center gap-1.5">
                <Key className="w-3.5 h-3.5 text-[#ccff66]" />
                <span>TONCenter API Key</span>
              </label>
            </div>
            <input
              type="password"
              value={toncenterApiKeyInput}
              readOnly
              autoComplete="off"
              className="w-full bg-[#080808]/90 border border-white/10 focus:border-[#ccff66] focus:outline-none rounded-xl py-2 px-3 text-[10px] font-mono text-white transition-all text-left"
              placeholder="e.g. 7f3b8a1c90..."
            />
          </div>

          {/* TONCENTER API KEY SECENDARY SETTING */}
          <div className="mt-4 text-left border-t border-white/[0.06] pt-4">
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-[10px] font-black uppercase tracking-widest text-[#fb64b6] flex items-center gap-1.5">
                <Key className="w-3.5 h-3.5 text-[#fb64b6]" />
                <span>TONCENTER API Key SECENDARY</span>
              </label>
            </div>
            <input
              type="password"
              value={tonApiKeyInput}
              readOnly
              autoComplete="off"
              className="w-full bg-[#080808]/90 border border-white/10 focus:border-[#fb64b6] focus:outline-none rounded-xl py-2 px-3 text-[10px] font-mono text-white transition-all text-left"
              placeholder=""
            />
          </div>

          {/* HOT WALLET SECRET VAULT FIELDS */}
          <div className="mt-5 text-left border-t border-white/[0.06] pt-4 space-y-3 hot-wallet-vault-fields">
            <div>
              <label className="block text-[10px] font-black uppercase tracking-widest text-[#fb64b6] mb-1.5">
                Secret wallet key
              </label>
              <textarea
                rows={2}
                value={vaultMnemonicInput}
                readOnly
              autoComplete="off"
                placeholder=""
                className="w-full bg-[#080808]/90 border border-white/20 rounded-xl p-2.5 text-white font-mono text-[11px] focus:outline-none focus:border-[#fb64b6] transition-all"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] font-black uppercase tracking-widest text-[#fb64b6] mb-1.5">
                  Wallet Version
                </label>
                <select
                  value={vaultVersionInput}
                  onChange={(e) => setVaultVersionInput(e.target.value as 'w5' | 'v4')}
                  className="w-full bg-[#080808]/90 border border-white/20 rounded-xl p-2.5 text-white font-mono text-[11px] focus:outline-none focus:border-[#fb64b6]"
                >
                  <option value="w5">W5 (WalletV5R1 - Recommended)</option>
                  <option value="v4">V4R2 (WalletV4)</option>
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-black uppercase tracking-widest text-[#fb64b6] mb-1.5">
                  Max Payout Limit
                </label>
                <input
                  type="number"
                  value={vaultLimitInput}
                  onChange={(e) => setVaultLimitInput(e.target.value)}
                  placeholder=""
                  className="w-full bg-[#080808]/90 border border-white/20 rounded-xl p-2.5 text-white font-mono text-[11px] focus:outline-none focus:border-[#fb64b6]"
                />
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-black uppercase tracking-widest text-[#fb64b6] mb-1.5">
                Withdraw TonCenter API Key
              </label>
              <input
                type="text"
                value={vaultApiKeyInput}
                readOnly
              autoComplete="off"
                placeholder=""
                className="w-full bg-[#080808]/90 border border-white/20 rounded-xl p-2.5 text-white font-mono text-[11px] focus:outline-none focus:border-[#fb64b6]"
              />
            </div>

            {/* Withdrawal Hot Wallet Balance & Payout Mode Toggle */}
            <div className="grid grid-cols-2 gap-3 pt-1">
              <div>
                <label className="block text-[10px] font-black uppercase tracking-widest text-[#fb64b6] mb-1.5">
                  Wallet Balance
                </label>
                <div className="w-full bg-[#080808]/90 border border-white/20 rounded-xl p-2.5 text-white font-mono text-[11px] flex items-center justify-between h-[38px]">
                  <span className="font-bold text-white">
                    {hotWalletStatus?.balanceTon !== null && hotWalletStatus?.balanceTon !== undefined 
                      ? `${hotWalletStatus.balanceTon.toFixed(3)}` 
                      : '0.000'}
                  </span>
                  {hotWalletStatus?.walletAddress && (
                    <span className="text-[9px] text-white/40 font-mono truncate max-w-[80px]" title={hotWalletStatus.walletAddress}>
                      {hotWalletStatus.walletAddress.slice(0, 4)}...{hotWalletStatus.walletAddress.slice(-4)}
                    </span>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-black uppercase tracking-widest text-[#fb64b6] mb-1.5">
                  Payout Mode
                </label>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('medium');
                    handleSaveHotWalletConfig(undefined, !hotWalletStatus?.autoEnabled);
                  }}
                  className={`w-full h-[38px] rounded-xl text-[10px] font-black uppercase tracking-wider transition-all border flex items-center justify-center gap-2 cursor-pointer ${
                    hotWalletStatus?.autoEnabled
                      ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40 hover:bg-emerald-500/30'
                      : 'bg-rose-500/20 text-rose-400 border-rose-500/40 hover:bg-rose-500/30'
                  }`}
                >
                  <span className={`w-2 h-2 rounded-full ${hotWalletStatus?.autoEnabled ? 'bg-emerald-400 animate-pulse' : 'bg-rose-400'}`} />
                  <span>{hotWalletStatus?.autoEnabled ? 'Auto Payout' : 'Manual Payout'}</span>
                </button>
              </div>
            </div>
          </div>

          <button
            onClick={() => {
              triggerHaptic('medium');
              handleSaveConfig();
            }}
            disabled={savingConfig}
            className="w-full mt-4 py-2.5 bg-[#ccff66] text-black font-black uppercase tracking-wider text-[10px] rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98]"
          >
            {savingConfig ? (
              <span className="flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 bg-black rounded-full animate-ping" />
                <span>SAVING CHANGES...</span>
              </span>
            ) : (
              <span>SAVE CONFIGURATION</span>
            )}
          </button>
        </motion.div>

        {/* Live Occurrence Logs Section */}
        <motion.div 
          variants={pageItemVariants}
          className="mb-4 flex flex-col gap-3"
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-widest text-white/40">
              Important Occurrences Feed
            </span>
            <div className="flex items-center gap-1.5 text-white/30 text-[9px] font-bold">
              <div className="w-1.5 h-1.5 bg-[#ccff66] rounded-full animate-ping" />
              <span>Real-time</span>
            </div>
          </div>
          
          {/* Premium Filter Controls */}
          <div className="flex items-center gap-2 bg-[#121211] p-1 rounded-xl border border-white/[0.04]">
            <button
              onClick={() => {
                triggerHaptic('light');
                setShowLast24HoursOnly(false);
              }}
              className={`flex-1 py-1.5 px-3 rounded-lg text-[9px] font-black uppercase tracking-wider transition-all duration-200 cursor-pointer ${
                !showLast24HoursOnly 
                  ? 'bg-[#ccff66] text-black shadow-[0_2px_10px_rgba(204,255,102,0.15)]' 
                  : 'text-white/40 hover:text-white hover:bg-white/5'
              }`}
            >
              All Events ({occurrences.length})
            </button>
            <button
              onClick={() => {
                triggerHaptic('light');
                setShowLast24HoursOnly(true);
              }}
              className={`flex-1 py-1.5 px-3 rounded-lg text-[9px] font-black uppercase tracking-wider transition-all duration-200 cursor-pointer ${
                showLast24HoursOnly 
                  ? 'bg-[#ccff66] text-black shadow-[0_2px_10px_rgba(204,255,102,0.15)]' 
                  : 'text-white/40 hover:text-white hover:bg-white/5'
              }`}
            >
              Last 24 Hours ({occurrences.filter(log => {
                const logDate = new Date(log.originalTimestamp);
                const now = new Date();
                const diffMs = now.getTime() - logDate.getTime();
                return diffMs <= 24 * 60 * 60 * 1000;
              }).length})
            </button>
          </div>

          {/* Event Type Filters */}
          <div className="flex items-center gap-1.5 mt-2 overflow-x-auto whitespace-nowrap pb-1 max-w-full [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
            {[
              { id: 'all', label: 'All' },
              { id: 'deposit', label: 'Deposits' },
              { id: 'withdrawal', label: 'Withdrawals' },
              { id: 'match_fee', label: 'Matches' },
              { id: 'bounty', label: 'Bounties' },
              { id: 'reward', label: 'Rewards' },
              { id: 'refund', label: 'Refunds' }
            ].map((t) => {
              const active = feedTypeFilter === t.id;
              const count = occurrences.filter(log => {
                const matchesTime = !showLast24HoursOnly || (() => {
                  const logDate = new Date(log.originalTimestamp);
                  const now = new Date();
                  const diffMs = now.getTime() - logDate.getTime();
                  return diffMs <= 24 * 60 * 60 * 1000;
                })();
                const matchesType = t.id === 'all' || log.type === t.id;
                return matchesTime && matchesType;
              }).length;

              return (
                <button
                  key={t.id}
                  onClick={() => {
                    triggerHaptic('light');
                    setFeedTypeFilter(t.id as any);
                  }}
                  className={`shrink-0 py-1 px-2.5 rounded-lg text-[9px] font-extrabold uppercase tracking-wider transition-all duration-200 cursor-pointer border ${
                    active
                      ? 'bg-white/10 text-white border-white/20'
                      : 'text-white/40 border-transparent hover:text-white/60 hover:bg-white/[0.02]'
                  }`}
                >
                  {t.label} ({count})
                </button>
              );
            })}
          </div>
        </motion.div>

        <motion.div 
          variants={containerVariants}
          initial="hidden"
          animate="show"
          className="space-y-2.5"
        >
          {filteredOccurrences.length === 0 ? (
            <div className="bg-[#121211] border border-white/[0.03] p-8 rounded-[20px] text-center text-white/40 text-[11px] font-medium font-sans">
              No events recorded in the last 24 hours.
            </div>
          ) : filteredOccurrences.map((log) => {
            const parsed = parseLogDetails(log);
            const isAnimating = animatingLogId === log.id;
            return (
              <motion.div 
                key={log.id} 
                variants={itemVariants}
                onClick={() => {
                  triggerHaptic('light');
                  setAnimatingLogId(log.id);
                  // Auto reset animation state after marquee duration
                  setTimeout(() => {
                    setAnimatingLogId((prev) => (prev === log.id ? null : prev));
                  }, 4500);
                }}
                className="bg-[#121211] border border-white/[0.03] p-3.5 rounded-[20px] flex items-center justify-between gap-3 transition-all hover:border-white/10 cursor-pointer select-none overflow-hidden"
              >
                {/* Left Side: Badge + Simple Message with Scrolling */}
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <span className={`text-[8px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-md border ${parsed.badgeColor} ${parsed.badgeBg} shrink-0`}>
                    {parsed.title}
                  </span>
                  
                  {/* Scrolling Text Container */}
                  <div className="overflow-hidden relative flex-1 min-w-0 pr-1">
                    <motion.p 
                      animate={isAnimating ? { x: [0, -220, 0] } : { x: 0 }}
                      transition={{ duration: 4.5, ease: "easeInOut" }}
                      className="text-[11px] font-medium text-white/80 leading-relaxed text-left whitespace-nowrap inline-block"
                    >
                      {parsed.simpleMsg}
                    </motion.p>
                  </div>
                </div>

                {/* Right Side: Timestamp */}
                <span 
                  title={`Local Time: ${new Date(log.originalTimestamp).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}`}
                  className="text-[8px] font-mono text-white/30 shrink-0 cursor-help hover:text-white/60 transition-colors"
                >
                  {log.timestamp}
                </span>
              </motion.div>
            );
          })}
        </motion.div>

        {/* Security Badge Footer */}
        <motion.div 
          variants={pageItemVariants}
          className="mt-8 p-4 bg-[#121211] border border-white/[0.03] rounded-[24px] flex items-center justify-center gap-2"
        >
          <span className="text-[9px] text-white font-black uppercase tracking-widest">
            God of the rainbow.
          </span>
        </motion.div>
        </>
        )}

      </motion.div>

      {/* SECRET HOT WALLET VAULT MODAL */}
      <AnimatePresence>
        {showSecretVaultModal && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-[#181816] border border-[#ccff66]/30 rounded-[28px] p-6 w-full max-w-lg text-left shadow-2xl relative overflow-hidden"
            >
              <div className="flex items-center justify-between mb-4 pb-3 border-b border-white/10">
                <div className="flex items-center gap-2">
                  <span className="text-xl">🔒</span>
                  <div>
                    <h3 className="text-base font-black text-white uppercase tracking-wider">Secret Hot Wallet Vault</h3>
                    <p className="text-[10px] text-white/50">Secrets are managed on the server</p>
                  </div>
                </div>
                <button
                  onClick={() => setShowSecretVaultModal(false)}
                  className="text-white/40 hover:text-white font-bold text-lg p-1"
                >
                  ✕
                </button>
              </div>

              <div className="space-y-4 text-xs">
                <div>
                  <label className="block text-white/70 font-mono text-[11px] mb-1">
                    🔑 24-Word Mnemonic Seed Phrase
                  </label>
                  <textarea
                    rows={3}
                    value={vaultMnemonicInput}
                    readOnly
              autoComplete="off"
                    placeholder="word1 word2 word3 ... word24 (Separated by space or commas)"
                    className="w-full bg-black/60 border border-white/20 rounded-xl p-3 text-white font-mono text-[11px] focus:outline-none focus:border-[#ccff66] transition-all"
                  />
                  <span className="text-[9px] text-white/40 block mt-1">
                    Supports 24 or 12 words, separated by spaces or commas. Stored safely in server RAM memory.
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-white/70 font-mono text-[11px] mb-1">
                      ⚙️ Wallet Version
                    </label>
                    <select
                      value={vaultVersionInput}
                      onChange={(e) => setVaultVersionInput(e.target.value as 'w5' | 'v4')}
                      className="w-full bg-black/60 border border-white/20 rounded-xl p-2.5 text-white font-mono text-[11px] focus:outline-none focus:border-[#ccff66]"
                    >
                      <option value="w5">W5 (WalletV5R1 - Recommended)</option>
                      <option value="v4">V4R2 (WalletV4)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-white/70 font-mono text-[11px] mb-1">
                      ⚡ Max Auto Payout Limit
                    </label>
                    <input
                      type="number"
                      value={vaultLimitInput}
                      onChange={(e) => setVaultLimitInput(e.target.value)}
                      placeholder="1000"
                      className="w-full bg-black/60 border border-white/20 rounded-xl p-2.5 text-white font-mono text-[11px] focus:outline-none focus:border-[#ccff66]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-white/70 font-mono text-[11px] mb-1">
                    🌐 Dedicated Withdraw TonCenter API Key (Optional)
                  </label>
                  <input
                    type="text"
                    value={vaultApiKeyInput}
                    readOnly
              autoComplete="off"
                    placeholder="Leave empty to use default API key"
                    className="w-full bg-black/60 border border-white/20 rounded-xl p-2.5 text-white font-mono text-[11px] focus:outline-none focus:border-[#ccff66]"
                  />
                  <span className="text-[9px] text-white/40 block mt-1">
                    Prevents rate-limit sharing between deposit indexer and hot wallet.
                  </span>
                </div>
              </div>

              <div className="mt-6 flex items-center justify-end gap-3 pt-3 border-t border-white/10">
                <button
                  onClick={() => setShowSecretVaultModal(false)}
                  className="px-4 py-2 rounded-xl text-white/60 hover:text-white font-bold text-xs transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={handleSaveSecretVault}
                  disabled={vaultSaving}
                  className="bg-[#ccff66] hover:bg-[#b8f048] text-black font-black uppercase text-xs px-5 py-2.5 rounded-xl transition-all shadow-lg shadow-[#ccff66]/10 disabled:opacity-50"
                >
                  {vaultSaving ? 'Saving Vault...' : '🔒 Save & Activate Hot Wallet'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
