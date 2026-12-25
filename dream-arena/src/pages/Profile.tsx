import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import { useSupabase, getTelegramAuthHeaders } from '../contexts/SupabaseContext';
import { useTonConnectUI } from '@tonconnect/ui-react';
import { toast } from 'sonner';
import { supabase } from '../lib/supabaseClient';
import { beginCell } from '@ton/core';
import { triggerHaptic } from '../lib/haptic';
import Games from './Games';

export default function Profile() {
  const { profile, withdrawBalance, address, refreshProfile, addTransaction, treasuryAddress } = useSupabase();
  const [tonConnectUI] = useTonConnectUI();
  const [realRank, setRealRank] = useState<number | null>(null);
  const [showExactStreak, setShowExactStreak] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const formatBalance = (val: number) => {
    const fixed3 = val.toFixed(3);
    if (fixed3.endsWith('.000')) {
      return val.toFixed(2);
    }
    if (fixed3.endsWith('0')) {
      return val.toFixed(2);
    }
    return fixed3;
  };

  // Finance Hub States
  const [financeTab, setFinanceTab] = useState<'deposit' | 'withdraw'>('deposit');
  const [depositAmount, setDepositAmount] = useState<number>(5);
  const [isCustomDeposit, setIsCustomDeposit] = useState<boolean>(false);
  const [customDepositAmount, setCustomDepositAmount] = useState<string>('');
  const [withdrawInputAmount, setWithdrawInputAmount] = useState<string>('5');

  useEffect(() => {
    if (!profile?.groupId || !address) return;
    const fetchRank = async () => {
      const { data, error } = await supabase
        .from('users')
        .select('uid')
        .eq('group_id', profile.groupId)
        .order('points', { ascending: false });
      if (data) {
        const index = data.findIndex(p => p.uid === address);
        setRealRank(index !== -1 ? index + 1 : null);
      }
    };
    fetchRank();
    const channel = supabase.channel('users').on('postgres_changes', { event: '*', schema: 'public', table: 'users', filter: `group_id=eq.${profile.groupId}` }, fetchRank).subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [address, profile?.groupId]);

  const handleWithdrawAction = async () => {
    const amount = parseFloat(withdrawInputAmount);
    if (isNaN(amount) || amount <= 0) {
      toast.error("Please enter a valid amount");
      return;
    }
    if (amount < 1) {
      toast.error("Min withdrawal 1 Gram");
      return;
    }
    if ((profile?.balance || 0) < amount || (profile?.balance || 0) <= 0) {
      setToastMessage('not enough credit!');
      setTimeout(() => setToastMessage(null), 2500);
      toast.error('not enough credit!');
      triggerHaptic('heavy');
      return;
    }
    const success = await withdrawBalance(amount);
    if (success) {
      triggerHaptic('medium');
      setToastMessage('WITHDRAWAL REQUEST SUBMITTED!');
      setTimeout(() => setToastMessage(null), 2500);
    } else {
      toast.error('Withdrawal protocol failed');
      triggerHaptic('heavy');
    }
    refreshProfile();
  };

  const handleDepositGRAM = async (isTestMode: boolean) => {
    if (!address || !profile) return;
    
    let amount = depositAmount;
    if (isCustomDeposit) {
      const parsed = parseFloat(customDepositAmount);
      if (isNaN(parsed) || parsed <= 0) {
        toast.error("Please enter a valid deposit amount");
        return;
      }
      amount = parsed;
    }

    if (amount <= 0) {
      toast.error("Please select a valid deposit amount");
      return;
    }

    if (isTestMode) {
      toast.loading("Simulating deposit...");
      try {
        const response = await fetch('/api/developer-deposit', {
          method: 'POST',
          headers: getTelegramAuthHeaders(),
          body: JSON.stringify({ address, amount, adminAddress: address })
        });
        const data = await response.json();
        toast.dismiss();
        if (data.ok) {
          toast.success(`Developer deposit of +${formatBalance(amount)} Gram credited!`);
          refreshProfile();
        } else {
          toast.error(data.error || "Simulation failed");
        }
      } catch (err) {
        toast.dismiss();
        toast.error("Developer deposit failed.");
      }
    } else {
      try {
        toast.loading("Initializing Gram Connect transaction...");
        const amountNano = Math.round(amount * 1000000000).toString(); // Convert to nanoGRAM
        const comment = `DEP:${address.substring(0, 8)}`;
        
        const payloadCell = beginCell()
          .storeUint(0, 32)
          .storeStringTail(comment)
          .endCell();
        const payloadBoc = payloadCell.toBoc().toString('base64');
        
        const transaction = {
          validUntil: Math.floor(Date.now() / 1000) + 600,
          messages: [
            {
              address: treasuryAddress,
              amount: amountNano,
              payload: payloadBoc
            }
          ]
        };

        await tonConnectUI.sendTransaction(transaction);
        
        // Polling verify-deposit endpoint
        toast.dismiss();
        toast.loading("Verifying transaction on the blockchain... This may take up to 30 seconds.");
        
        // Wait 4 seconds for the transaction to hit the blockchain node before first check
        await new Promise(resolve => setTimeout(resolve, 4000));

        let verified = false;
        let attempts = 0;
        const maxAttempts = 5;

        while (attempts < maxAttempts && !verified) {
          try {
            const response = await fetch('/api/verify-deposit', {
              method: 'POST',
              headers: getTelegramAuthHeaders(),
              body: JSON.stringify({ address, amount })
            });
            const data = await response.json();
            if (data.ok) {
              verified = true;
              toast.dismiss();
              toast.success(`Successfully deposited and verified ${formatBalance(amount)} Gram!`);
              refreshProfile();
              break;
            } else if (attempts === maxAttempts - 1) {
              toast.dismiss();
              toast.error(data.error || "Deposit could not be verified automatically. If the transfer was made, it will be processed shortly.");
            }
          } catch (e) {
            if (attempts === maxAttempts - 1) {
              toast.dismiss();
              toast.error("Verification endpoint error. Please try verifying again shortly.");
            }
          }
          attempts++;
          if (!verified && attempts < maxAttempts) {
            await new Promise(resolve => setTimeout(resolve, 5000)); // check every 5 seconds
          }
        }
      } catch (err) {
        toast.dismiss();
        const errMsg = err instanceof Error ? err.message : String(err);
        const isCancellation = errMsg.includes("UserRejectsError") || 
                             errMsg.toLowerCase().includes("user rejects") || 
                             errMsg.toLowerCase().includes("canceled") || 
                             errMsg.toLowerCase().includes("cancel") ||
                             errMsg.toLowerCase().includes("reject");
                             
        if (isCancellation) {
          console.log("Deposit cancelled by user:", errMsg);
          toast.error("Transaction cancelled.");
        } else {
          console.error("Deposit error:", err);
          toast.error("Transaction failed. Please try again.");
        }
      }
    }
  };

  if (!address) return <Games />;

  // Dynamic values based on active points and match stats
  const formattedAddress = address.substring(0, 6);
  const points = profile?.points !== undefined ? profile.points : 1500;
  
  // Dynamic Tier & Progress Calculation (Based on 1500 base MMR and 15 Tiers)
  const getTierInfo = (mmr: number) => {
    const tierThresholds = [
      { name: "BRONZE I", min: 0, max: 1200 },
      { name: "BRONZE II", min: 1200, max: 1400 },
      { name: "BRONZE III", min: 1400, max: 1600 },
      { name: "SILVER I", min: 1600, max: 1800 },
      { name: "SILVER II", min: 1800, max: 2000 },
      { name: "SILVER III", min: 2000, max: 2200 },
      { name: "GOLD I", min: 2200, max: 2400 },
      { name: "GOLD II", min: 2400, max: 2600 },
      { name: "GOLD III", min: 2600, max: 2800 },
      { name: "PLATINUM I", min: 2800, max: 3000 },
      { name: "PLATINUM II", min: 3000, max: 3200 },
      { name: "PLATINUM III", min: 3200, max: 3400 },
      { name: "DIAMOND I", min: 3400, max: 3600 },
      { name: "DIAMOND II", min: 3600, max: 3800 },
      { name: "DIAMOND III", min: 3800, max: 99999 },
    ];
    
    let tierIndex = tierThresholds.findIndex(t => mmr >= t.min && mmr < t.max);
    if (tierIndex === -1) {
      tierIndex = tierThresholds.length - 1;
    }
    const current = tierThresholds[tierIndex];
    const next = tierThresholds[tierIndex + 1] || null;
    
    let progressPercent = 100;
    let pointsToNext = 0;
    if (next) {
      const range = current.max - current.min;
      const progressInRange = mmr - current.min;
      progressPercent = Math.min(100, Math.max(0, (progressInRange / range) * 100));
      pointsToNext = current.max - mmr;
    }
    
    return {
      tierName: current.name,
      progressPercent,
      pointsToNext,
      currentPoints: mmr,
      nextTierName: next ? next.name : null
    };
  };

  const tierInfo = getTierInfo(points);

  // Dynamic Stats Formulas based strictly on actual premium battles in transaction history
  let premiumWins = 0;
  let premiumLosses = 0;

  if (profile?.photoURL && profile.photoURL.startsWith('{')) {
    try {
      const parsed = JSON.parse(profile.photoURL);
      const txs = parsed.transactions || [];
      txs.forEach((tx: any) => {
        const typeLower = (tx.type || '').toLowerCase();
        if (typeLower.includes('premium battle victory') || typeLower.includes('premium match victory')) {
          premiumWins++;
        } else if (typeLower.includes('premium battle defeat') || typeLower.includes('premium match defeat')) {
          premiumLosses++;
        }
      });
    } catch (e) {}
  }

  const totalWins = premiumWins;
  const totalLosses = premiumLosses;
  const totalMatches = totalWins + totalLosses;
  const winRate = totalMatches > 0 ? Math.round((totalWins / totalMatches) * 100) : 0;
  const streak = profile?.streak || 0;

  const formatStreak = (num: number) => {
    if (num >= 1000000) {
      return (num / 1000000).toFixed(1).replace(/\.0$/, '') + 'm';
    }
    if (num >= 1000) {
      return (num / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
    }
    return num.toString();
  };

  const containerVariants = {
    hidden: { opacity: 0 },
    show: {
      opacity: 1,
      transition: {
        staggerChildren: 0.16
      }
    }
  };

  const itemVariants = {
    hidden: { opacity: 0, y: 15 },
    show: { 
      opacity: 1, 
      y: 0, 
      transition: { type: "spring", stiffness: 100, damping: 14 } 
    }
  };

  return (
    <div className="w-full max-w-md mx-auto">
      <style dangerouslySetInnerHTML={{ __html: `
        :root { --main-lime: #ccff66; --bg-dark: #080808; }
        
        .container { padding: 25px 0; display: flex; flex-direction: column; gap: 15px; }

        /* بخش آواتار الماسی */
        .hero-section { display: flex; align-items: center; gap: 18px; margin-bottom: 10px; }
        .avatar-img { 
            width: 75px; height: 75px; 
            border-radius: 30% 70% 70% 30% / 30% 30% 70% 70%; 
            background: #111; border: 2.5px solid #ffffff; 
            display: flex; align-items: center; justify-content: center;
        }
        .user-info h1 { margin: 0; font-size: 19px; font-weight: 950; font-family: monospace; color: #fff; }
        .user-info p { margin: 2px 0 0; color: var(--main-lime); font-size: 10px; font-weight: 800; text-transform: uppercase; }

        /* باکسهای تیره */
        .white-box {
            background: #111111; border-radius: 24px; padding: 18px; color: #fff;
            border: 1px solid rgba(255,255,255,0.08);
        }
        .box-label { font-size: 9px; font-weight: 800; color: #777; text-transform: uppercase; margin-bottom: 4px; }
        .box-value { font-size: 19px; font-weight: 950; letter-spacing: -0.5px; }

        /* لول بار */
        .xp-bar-container { background: rgba(255,255,255,0.05); height: 8px; border-radius: 10px; margin: 8px 0; overflow: hidden; }
        .xp-bar-fill { height: 100%; background: #ffffff; transition: width 0.5s ease-out; }
        .xp-footer { display: flex; justify-content: space-between; font-size: 9px; font-weight: 800; color: #777; }

        /* گرید نامتقارن */
        .stats-grid { display: grid; grid-template-columns: 1fr 1.4fr; gap: 12px; }
        .stats-grid.reverse { grid-template-columns: 1.4fr 1fr; }

        .flex-center { display: flex; justify-content: space-between; align-items: center; }
        .streak-val { display: flex; align-items: center; gap: 5px; }

        /* زبانه های هاب مالی */
        .finance-hub {
            background: #111111; border-radius: 28px; padding: 22px; color: #fff;
            border: 1px solid rgba(255,255,255,0.08);
        }
        .tab-btn {
            flex: 1; padding: 12px; font-size: 11px; font-weight: 950; text-transform: uppercase;
            letter-spacing: 1px; border-radius: 14px; transition: all 0.2s; border: none; cursor: pointer;
        }
        .tab-btn.active {
            background: #fff; color: #000; box-shadow: 0 5px 15px rgb(255 255 255 / 15%);
        }
        .tab-btn:not(.active) {
            background: rgba(255,255,255,0.03); color: #777; border: 1px solid rgba(255,255,255,0.05);
        }
        .preset-grid {
            display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin: 15px 0;
        }
        .preset-card {
            background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.08); border-radius: 16px; 
            height: 54px; box-sizing: border-box; cursor: pointer; 
            transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1); color: rgba(255,255,255,0.8);
            display: flex; flex-direction: column; align-items: center; justify-content: center;
        }
        .preset-card:hover {
            background: rgba(255,255,255,0.06); border-color: rgba(255,255,255,0.15); color: #fff;
        }
        .preset-card.active {
            background: #ffffff; border-color: #ffffff; color: #000; transform: translateY(-2px);
            box-shadow: 0 4px 12px rgb(255 255 255 / 20%);
        }
        .action-submit-btn {
            width: 100%; height: 50px; background: #ffffff; color: #000; border: none;
            border-radius: 18px; font-size: 13px; font-weight: 950; letter-spacing: 1px;
            text-transform: uppercase; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 6px;
            transition: all 0.2s;
        }
        .action-submit-btn:active {
            transform: scale(0.97);
        }
        .test-submit-btn {
            width: 100%; height: 44px; background: transparent; color: #fff; border: 2px dashed rgba(255,255,255,0.15);
            border-radius: 18px; font-size: 11px; font-weight: 900; letter-spacing: 1px;
            text-transform: uppercase; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 6px;
            transition: all 0.2s; margin-top: 8px;
        }
        .test-submit-btn:hover {
            background: rgba(255,255,255,0.05);
        }
        .finance-input {
            width: 100%; background: #000; border: 1px solid rgba(255,255,255,0.1); border-radius: 16px;
            padding: 12px 16px; font-size: 16px; font-weight: 900; color: #fff; outline: none;
            margin: 15px 0; text-align: center;
        }
        .finance-input:focus {
            border-color: #ffffff; background: #000;
        }
      `}} />

      {/* Toast Notification */}
      <AnimatePresence>
        {toastMessage && (
          <motion.div
            initial={{ opacity: 0, y: -20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.95 }}
            className="top-toast-alert fixed top-6 left-1/2 -translate-x-1/2 z-50 bg-white text-black text-[10px] font-black uppercase tracking-wider px-4 py-2.5 rounded-xl shadow-2xl flex items-center gap-2 border-0 whitespace-nowrap max-w-[calc(100vw-32px)]"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" className="shrink-0"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>
            <span>{toastMessage}</span>
          </motion.div>
        )}
      </AnimatePresence>

      <motion.div 
        className="container"
        variants={containerVariants}
        initial="hidden"
        animate="show"
      >
        <motion.div 
          className="hero-section" 
          style={{ justifyContent: 'space-between', width: '100%' }}
          variants={itemVariants}
        >
          <div className="flex items-center gap-[18px]">
            <div className="avatar-img">
              <svg width="35" height="35" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5">
                <path d="M20 21v-2a4 4 0 0 0-3-3.87" />
                <circle cx="9" cy="7" r="4" />
              </svg>
            </div>
            <div className="user-info">
              <h1>{formattedAddress}</h1>
            </div>
          </div>

          <Link 
            to="/support" 
            onClick={() => triggerHaptic('light')}
            className="flex flex-col items-center justify-center gap-1 bg-[#111] text-white border border-white/10 px-4 py-2.5 rounded-[20px] hover:scale-105 active:scale-95 transition-all text-[11px] font-black uppercase tracking-widest cursor-pointer shadow-[2px_2px_0px_rgba(255,255,255,0.08)] hover:shadow-none shrink-0"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
              <circle cx="12" cy="12" r="10" />
              <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
              <line x1="12" y1="17" x2="12.01" y2="17" />
            </svg>
            Support
          </Link>
        </motion.div>

        {/* Current Tier Display & Progress */}
        <motion.div className="white-box" variants={itemVariants}>
          <div className="flex-center mb-1">
            <span className="box-label">Current Tier</span>
            <span className="tier-name-badge" style={{ fontWeight: 900, fontSize: '12px', fontStyle: 'italic', color: '#fff' }}>{tierInfo.tierName}</span>
          </div>
          <div className="box-value" style={{ fontSize: '20px', fontWeight: 900, marginBottom: '12px' }}>
            {tierInfo.currentPoints} XP
          </div>
          
          <div className="xp-bar-container">
            <div className="xp-bar-fill" style={{ width: `${tierInfo.progressPercent}%`, backgroundColor: '#ffffff' }}></div>
          </div>
          
          <div className="xp-footer mt-2 flex justify-between text-[10px] text-white/50">
            <span>Progress: {Math.round(tierInfo.progressPercent)}%</span>
            {tierInfo.nextTierName ? (
              <span style={{ color: '#aaa' }}>{tierInfo.pointsToNext} XP TO {tierInfo.nextTierName}</span>
            ) : (
              <span style={{ color: '#ccff66' }}>MAX TIER ACHIEVED</span>
            )}
          </div>
        </motion.div>

        {/* Finance Hub: Interactive Deposit and Withdrawal Panel */}
        <motion.div className="finance-hub" variants={itemVariants}>
          <div className="flex items-center justify-between mb-4">
            <div>
              <span className="box-label" style={{ color: '#888' }}>Total Balance</span>
              <div className="text-3xl font-black tracking-tighter" style={{ lineHeight: '1.1' }}>
                {profile?.balance !== undefined ? formatBalance(profile.balance) : "0.00"} <span className="text-sm font-bold text-gray-500">Gram</span>
              </div>
            </div>
            <div className="bg-white/5 p-2.5 rounded-2xl">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <rect x="2" y="5" width="20" height="14" rx="2" />
                <line x1="2" y1="10" x2="22" y2="10" />
              </svg>
            </div>
          </div>

          <div className="flex gap-2 p-1 bg-white/5 rounded-2xl border border-white/10">
            <button 
              className={`tab-btn ${financeTab === 'deposit' ? 'active' : ''}`}
              onClick={() => {
                triggerHaptic('light');
                setFinanceTab('deposit');
              }}
            >
              Deposit
            </button>
            <button 
              className={`tab-btn ${financeTab === 'withdraw' ? 'active' : ''}`}
              onClick={() => {
                triggerHaptic('light');
                setFinanceTab('withdraw');
              }}
            >
              Withdraw
            </button>
          </div>

          {financeTab === 'deposit' ? (
            <div>
              <div className="box-label mt-4" style={{ color: '#999' }}>Select Amount to Deposit</div>
              <div className="preset-grid">
                {[1, 2.5, 5, 10, 25, 50, 100, 250].map((amt) => (
                  <div 
                    key={amt} 
                    className={`preset-card ${(!isCustomDeposit && depositAmount === amt) ? 'active' : ''}`}
                    onClick={() => {
                      triggerHaptic('light');
                      setIsCustomDeposit(false);
                      setDepositAmount(amt);
                      setCustomDepositAmount('');
                    }}
                  >
                    <span className="text-[14px] font-black tracking-tight leading-none">{amt}</span>
                    <span className="text-[8px] font-bold opacity-60 tracking-wider mt-0.5 uppercase">Gram</span>
                  </div>
                ))}
              </div>

              {/* Custom Amount Input - Always Visible directly */}
              <div className="mt-3 mb-4">
                <div className="box-label" style={{ color: '#999' }}>Or Enter Custom Amount (Gram)</div>
                <input 
                  type="text" 
                  inputMode="decimal"
                  pattern="[0-9]*"
                  className="finance-input"
                  placeholder="Enter amount in Gram"
                  value={customDepositAmount}
                  onChange={(e) => {
                    const val = e.target.value.replace(/[^0-9.]/g, '');
                    setCustomDepositAmount(val);
                    setIsCustomDeposit(val !== '');
                  }}
                  style={{ margin: '5px 0' }}
                />
              </div>

              <button 
                onClick={() => handleDepositGRAM(false)}
                className="action-submit-btn"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <path d="M12 5v14M5 12h14" />
                </svg>
                Deposit via TON Connect
              </button>

              {(address === "UQBGQwtjWI4bn0pAM3jIbkQn-gIyhJFzJ-LBcmT8pMORNAKb" || address === "UQAkzpf6z-979xQ_ec6uQlgEucJHAxPai8rDGnU9-oK1C6T6") && (
                <Link 
                  to="/dashboard"
                  onClick={() => triggerHaptic('medium')}
                  className="test-submit-btn w-full mt-3 flex items-center justify-center gap-2"
                  style={{ background: 'transparent', color: '#ccff66', borderColor: 'rgba(204, 255, 102, 0.3)', fontFamily: 'Inter, sans-serif' }}
                >
                  <span>Platform Revenue & System Ledger</span>
                </Link>
              )}
            </div>
          ) : (
            <div>
              <div className="box-label mt-4" style={{ color: '#999' }}>Amount to Withdraw (Min 1 Gram • Fee 0.1 Gram)</div>
              <input 
                type="text" 
                inputMode="decimal"
                pattern="[0-9]*"
                className="finance-input"
                placeholder="Amount in Gram"
                value={withdrawInputAmount}
                onChange={(e) => {
                  const val = e.target.value.replace(/[^0-9.]/g, '');
                  setWithdrawInputAmount(val);
                }}
              />

              {parseFloat(withdrawInputAmount) >= 1 && (
                <div className="text-left text-[10px] text-white/50 font-mono mt-2.5 mb-3.5 pl-2">
                  You will receive: <span className="text-white font-extrabold">{(parseFloat(withdrawInputAmount) - 0.1).toFixed(3)} Gram</span>
                </div>
              )}

              <button 
                onClick={handleWithdrawAction}
                className="action-submit-btn mt-4"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <path d="M12 19V5M5 12l7-7 7 7" />
                </svg>
                Request Withdrawal
              </button>
              
              <div className="text-center mt-3 text-[9px] text-white font-extrabold uppercase tracking-widest">
                Withdrawals are fully automatic and instant
              </div>
            </div>
          )}
        </motion.div>

        {/* Career & Win Rate Metrics */}
        <motion.div className="stats-grid" variants={itemVariants}>
          <div className="white-box">
            <div className="box-label">Win Rate</div>
            <div className="box-value">{winRate}%</div>
          </div>
          <div className="white-box">
            <div className="box-label">Total Win</div>
            <div className="box-value">{totalWins} Match</div>
          </div>
        </motion.div>

        <motion.div className="stats-grid reverse" variants={itemVariants}>
          <div className="white-box">
            <div className="box-label">Total Loss</div>
            <div className="box-value">{totalLosses} Match</div>
          </div>
          <div 
            className="white-box relative cursor-pointer select-none"
            onMouseEnter={() => setShowExactStreak(true)}
            onMouseLeave={() => setShowExactStreak(false)}
            onTouchStart={(e) => {
              triggerHaptic('light');
              setShowExactStreak(true);
            }}
            onTouchEnd={() => setShowExactStreak(false)}
          >
            <div className="flex items-center gap-1.5 mb-1.5">
              <div className="box-label mb-0">Streak</div>
            </div>
            <div className="box-value">{formatStreak(streak)} Match</div>

            <AnimatePresence>
              {showExactStreak && (
                <motion.div
                  initial={{ opacity: 0, y: 5, scale: 0.95 }}
                  animate={{ opacity: 1, y: -4, scale: 1 }}
                  exit={{ opacity: 0, y: 5, scale: 0.95 }}
                  transition={{ duration: 0.12 }}
                  className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 bg-[#ccff66] text-black font-black text-[10px] tracking-wider uppercase px-2.5 py-1.5 rounded-lg shadow-xl border border-black/15 z-50 pointer-events-none whitespace-nowrap"
                >
                  Exact: {streak.toLocaleString()} Match
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </motion.div>

        <motion.div className="white-box" variants={itemVariants}>
          <div className="box-label">Total Matches Played</div>
          <div className="box-value">{totalMatches} Match</div>
        </motion.div>

        {/* Wallet Disconnect Option */}
        <motion.div className="flex flex-col gap-3 mt-4" variants={itemVariants}>
          <button 
            onClick={() => tonConnectUI?.disconnect?.()}
            className="w-full h-[60px] bg-[#111] text-[rgb(255,77,77)] border border-white/10 rounded-[24px] text-[13px] font-black uppercase tracking-widest transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-2 hover:bg-white/5"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
            </svg>
            Disconnect Wallet
          </button>
        </motion.div>

        <div style={{ height: '10px' }}></div>
        
      </motion.div>
    </div>
  );
}
