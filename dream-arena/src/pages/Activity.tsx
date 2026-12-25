import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { History as HistoryIcon, ArrowUpRight, ArrowDownLeft, ArrowDownRight, Clock, Sparkles, Check, X, AlertCircle } from 'lucide-react';
import { triggerHaptic } from '../lib/haptic';
import { useSupabase } from '../contexts/SupabaseContext';
import { formatDecimalNumber } from '../lib/gameLogic';

declare global {
  interface Window {
    Telegram?: any;
  }
}

interface TransactionItem {
  id: string;
  type: string;
  amount: string;
  date: string;
  status: string;
  is_win?: boolean;
}

const containerVariants = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: {
      staggerChildren: 0.05
    }
  }
};

const itemVariants = {
  hidden: { 
    opacity: 0, 
    scale: 0.98, 
    y: 12
  },
  show: { 
    opacity: 1, 
    scale: 1, 
    y: 0, 
    transition: { 
      type: "spring", 
      stiffness: 140, 
      damping: 18,
      mass: 0.6
    } 
  }
};

function formatAmount(amount: string): string {
  const match = amount.match(/^([+-]?)\s*([0-9.]+)\s*(.*)$/);
  if (match) {
    const sign = match[1];
    const numStr = match[2];
    const unit = match[3];
    const num = parseFloat(numStr);
    if (!isNaN(num)) {
      const formattedNum = formatDecimalNumber(num);
      return `${sign}${formattedNum} ${unit}`;
    }
  }
  return amount;
}

function ScrollingSubText({ subtitle, date, isParentHovered }: { subtitle: string; date: string; isParentHovered: boolean }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const [scrollOffset, setScrollOffset] = useState(0);

  useEffect(() => {
    if (containerRef.current && textRef.current) {
      const containerWidth = containerRef.current.offsetWidth;
      const textWidth = textRef.current.scrollWidth;
      if (textWidth > containerWidth) {
        setScrollOffset(textWidth - containerWidth + 16);
      } else {
        setScrollOffset(0);
      }
    }
  }, [subtitle, date]);

  return (
    <div ref={containerRef} className="w-full overflow-hidden relative">
      <motion.div
        ref={textRef}
        className="inline-flex items-center gap-1 whitespace-nowrap text-[10px] font-mono font-medium text-white/40 mt-0.5 tracking-wider"
        animate={isParentHovered && scrollOffset > 0 ? {
          x: [0, -scrollOffset, 0]
        } : { x: 0 }}
        transition={isParentHovered && scrollOffset > 0 ? {
          duration: Math.max(3, scrollOffset / 30),
          ease: "easeInOut",
          times: [0, 0.75, 1]
        } : {}}
      >
        {subtitle ? (
          <>
            <span className="text-white/60 font-black shrink-0">{subtitle}</span>
            <span className="text-white/20 shrink-0">•</span>
            <span className="shrink-0">{date}</span>
          </>
        ) : (
          <span className="shrink-0">{date}</span>
        )}
      </motion.div>
    </div>
  );
}

function formatToLocalTime(dateStr: string): string {
  if (!dateStr) return '';
  try {
    let parseStr = dateStr.replace(/\s*-\s*/, ' ');
    // All transactions are saved in server UTC timezone.
    // If it doesn't already have a timezone offset, append ' UTC' so it's parsed as UTC.
    if (!parseStr.toUpperCase().includes('UTC') && !parseStr.toUpperCase().includes('GMT') && !parseStr.toUpperCase().includes('Z')) {
      parseStr = parseStr + ' UTC';
    }
    const d = new Date(parseStr);
    if (!isNaN(d.getTime())) {
      return d.toLocaleDateString(undefined, {
        month: 'short',
        day: '2-digit',
        year: 'numeric'
      }) + ' - ' + d.toLocaleTimeString(undefined, {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
      });
    }
  } catch (e) {
    console.error("Failed to parse date for localization:", e);
  }
  return dateStr;
}

function SparkleSingleIcon({ className, style, strokeWidth = 2.2 }: { className?: string; style?: React.CSSProperties; strokeWidth?: number }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={className} style={style}>
      <path d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z" />
    </svg>
  );
}

function VictoryIcon({ className, style, strokeWidth = 2.2 }: { className?: string; style?: React.CSSProperties; strokeWidth?: number }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={className} style={style}>
      <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
      <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
      <path d="M4 22h16" />
      <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
      <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
      <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
    </svg>
  );
}

function DefeatIcon({ className, style, strokeWidth = 2.2 }: { className?: string; style?: React.CSSProperties; strokeWidth?: number }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={className} style={style}>
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      <line x1="9.5" y1="9" x2="14.5" y2="14" />
      <line x1="14.5" y1="9" x2="9.5" y2="14" />
    </svg>
  );
}

function XpIcon({ className, style, strokeWidth = 2.2 }: { className?: string; style?: React.CSSProperties; strokeWidth?: number }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={className} style={style}>
      <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" />
    </svg>
  );
}

function TransactionRow({ tx }: { tx: TransactionItem; key?: React.Key }) {
  const [isHovered, setIsHovered] = useState(false);
  const [isLight, setIsLight] = useState(() => 
    typeof document !== 'undefined' ? document.documentElement.classList.contains('light') : false
  );

  useEffect(() => {
    const checkTheme = () => {
      setIsLight(document.documentElement.classList.contains('light'));
    };
    checkTheme();
    const observer = new MutationObserver(checkTheme);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  const isPositive = (tx.amount || '').startsWith('+');
  const typeStr = tx.type || '';
  const lowerType = typeStr.toLowerCase();
  const lowerStatus = (tx.status || '').toLowerCase();

  // Exclude simulated or developer mode deposits
  if (lowerType.includes('simulated') || lowerType.includes('developer')) {
    return null;
  }

  const isXP = (tx.amount || '').toUpperCase().includes('XP') || lowerType.includes('xp');
  const isBountyOrReward = lowerType.includes('bounty') || lowerType.includes('reward') || lowerType.includes('commission') || lowerType.includes('بانتی');
  const isWithdraw = lowerType.includes('withdraw') || lowerType.includes('برداشت');
  const isDeposit = lowerType.includes('deposit') || lowerType.includes('واریز');
  const isMatch = !isXP && !isBountyOrReward && !isWithdraw && !isDeposit;

  const isPending = lowerStatus === 'pending';
  const isFailed = lowerStatus === 'rejected' || lowerStatus === 'failed';

  // Game Title from Games page
  const gameTitle = 'Math Match';

  let mainTitle = typeStr;
  let subtitle = '';
  let txThemeColor = isLight ? '#00ca71cc' : '#cf6'; // Vibrant Green
  let statusText = tx.status;

  if (isXP) {
    mainTitle = gameTitle;
    subtitle = isPositive ? 'Victory' : 'Defeat';
    statusText = isPositive ? 'Win' : 'Loss';
    txThemeColor = isPositive ? (isLight ? '#00ca71cc' : '#cf6') : (isLight ? '#fb8282' : '#ff637e');
  } else if (isMatch) {
    mainTitle = gameTitle;
    subtitle = isPositive ? 'Victory' : 'Defeat';
    statusText = isPositive ? 'Win' : 'Loss';
    txThemeColor = isPositive ? (isLight ? '#00ca71cc' : '#cf6') : (isLight ? '#fb8282' : '#ff637e');
  } else if (isBountyOrReward) {
    let shortCode = 'EQA3f8';
    if (typeStr.includes(':')) {
      const parts = typeStr.split(':');
      if (parts[1] && parts[1].trim()) {
        const addr = parts[1].trim();
        shortCode = addr.length >= 6 ? addr.substring(0, 6) : addr;
      }
    }
    mainTitle = lowerType.includes('reward') || lowerType.includes('commission') ? 'Reward' : 'Bounty';
    subtitle = shortCode;
    statusText = 'Completed';
    txThemeColor = isLight ? '#00ca71cc' : '#cf6';
  } else if (isWithdraw) {
    mainTitle = 'Withdraw';
    subtitle = '';
    if (isPending) {
      statusText = 'Pending';
      txThemeColor = isLight ? '#ffaf00bf' : '#ffd656';
    } else if (isFailed) {
      statusText = 'Failed';
      txThemeColor = isLight ? '#fb8282' : '#ff637e';
    } else {
      statusText = 'Completed';
      txThemeColor = isLight ? '#222222' : '#ffffff';
    }
  } else if (isDeposit) {
    mainTitle = 'Deposit';
    subtitle = '';
    statusText = 'Completed';
    txThemeColor = isLight ? '#222222' : '#cf6';
  } else {
    if (mainTitle.includes(':')) {
      mainTitle = mainTitle.split(':')[0].trim();
    }
  }

  const handleClick = () => {
    triggerHaptic('light');
  };

  // Icon Selection
  let IconComponent: React.ComponentType<{ className?: string; style?: React.CSSProperties; strokeWidth?: number }> = ArrowUpRight;
  if (isWithdraw) {
    if (isPending) IconComponent = Clock;
    else if (isFailed) IconComponent = AlertCircle;
    else IconComponent = ArrowDownLeft;
  } else if (isDeposit) {
    IconComponent = ArrowUpRight;
  } else if (isBountyOrReward) {
    IconComponent = SparkleSingleIcon;
  } else if (isXP) {
    IconComponent = isPositive ? ArrowUpRight : ArrowDownLeft;
  } else if (isMatch) {
    IconComponent = isPositive ? ArrowUpRight : ArrowDownLeft;
  } else {
    IconComponent = isPositive ? ArrowUpRight : ArrowDownLeft;
  }

  return (
    <motion.div
      variants={itemVariants}
      onClick={handleClick}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onTouchStart={() => {
        setIsHovered(true);
        setTimeout(() => setIsHovered(false), 2500);
      }}
      className={`relative overflow-hidden rounded-[22px] transition-all duration-300 cursor-pointer group shadow-lg ${
        isWithdraw ? 'tx-row-withdraw' : isDeposit ? 'tx-row-deposit' : ''
      }`}
    >
      <div className="bg-[#121215] rounded-[22px] p-4 flex items-center justify-between relative overflow-hidden border border-white/[0.03] hover:border-white/10 transition-colors">
        
        {/* Left Section: Icon & Info */}
        <div className="flex items-center gap-3.5 relative z-10 min-w-0 flex-1">
          <div 
            className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 transition-all duration-300 activity-tx-icon-box bg-[#1b1b1f] border border-white/5"
            style={{
              '--tx-icon-color': txThemeColor,
              borderColor: isHovered ? txThemeColor : 'transparent'
            } as React.CSSProperties}
          >
            <IconComponent className="w-5 h-5" style={{ color: txThemeColor }} strokeWidth={2.2} />
          </div>

          <div className="flex flex-col min-w-0 flex-1">
            <span className={`text-xs font-black uppercase tracking-wider truncate tx-title ${
              isLight && (isWithdraw || isDeposit) ? 'text-[#222222]' : 'text-white'
            }`}>
              {mainTitle}
            </span>
            
            <ScrollingSubText 
              subtitle={subtitle} 
              date={formatToLocalTime(tx.date)} 
              isParentHovered={isHovered} 
            />
          </div>
        </div>

        {/* Right Section: Amount & Status */}
        <div className="flex flex-col items-end relative z-10 shrink-0 ml-3">
          <span 
            className="text-[14px] font-sans font-extrabold tracking-tight whitespace-nowrap"
            style={{ color: txThemeColor }}
          >
            {formatAmount(tx.amount)}
          </span>
          
          <span 
            className="text-[8px] font-black tracking-widest uppercase mt-0.5 bg-transparent border-none p-0"
            style={{ color: txThemeColor }}
          >
            {statusText}
          </span>
        </div>

      </div>
    </motion.div>
  );
}

export default function Activity() {
  const { profile } = useSupabase();
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [dateFilter, setDateFilter] = useState<string>('');
  const [timeRange, setTimeRange] = useState<string>('all');

  useEffect(() => {
    if (window.Telegram && window.Telegram.WebApp) {
      const tg = window.Telegram.WebApp;
      tg.ready();
      tg.expand();
    }
  }, []);

  // Parse custom transactions from photoURL
  const getCustomTransactions = (): TransactionItem[] => {
    if (!profile?.photoURL) return [];
    try {
      if (profile.photoURL.startsWith('{')) {
        const parsed = JSON.parse(profile.photoURL);
        return parsed.transactions || [];
      }
    } catch (e) {
      console.error("Failed to parse custom transactions:", e);
    }
    return [];
  };

  const customTxs = getCustomTransactions();
  
  // Merge transactions, using real user transactions from photoURL metadata
  const allTxs = customTxs
    .map(tx => ({
      ...tx,
      type: tx.type ? tx.type
        .replace(/\bTON\b/gi, 'Gram')
        .replace(/Match Commission/gi, 'Reward')
        .replace(/Match Reward/gi, 'Reward')
        .replace(/commission/gi, 'Reward')
        .replace(/Commission/gi, 'Reward') : '',
      amount: tx.amount ? tx.amount.replace(/\bTON\b/gi, 'Gram') : ''
    }))
    .filter(tx => {
      const lowerT = tx.type.toLowerCase();
      // Exclude simulated and developer mode deposits completely
      if (lowerT.includes('simulated') || lowerT.includes('developer') || lowerT.includes('practice')) {
        return false;
      }
      // Pending deposits should NOT be shown in the activity list
      const isDeposit = lowerT.includes('deposit') || lowerT.includes('واریز');
      const isPending = tx.status.toLowerCase() === 'pending';
      if (isDeposit && isPending) {
        return false;
      }
      return true;
    });

  // Date Filtering Helper
  const matchDate = (txDateStr: string, filterDateStr: string) => {
    if (!filterDateStr || !txDateStr) return true;
    try {
      const txDate = new Date(txDateStr.split(' - ')[0]);
      const filterDate = new Date(filterDateStr);
      return txDate.getFullYear() === filterDate.getFullYear() &&
             txDate.getMonth() === filterDate.getMonth() &&
             txDate.getDate() === filterDate.getDate();
    } catch (e) {
      return true;
    }
  };

  // Quick Range Helper
  const isWithinDays = (txDateStr: string, days: number) => {
    if (!txDateStr) return true;
    try {
      const txDate = new Date(txDateStr.split(' - ')[0]);
      const today = new Date();
      today.setHours(0,0,0,0);
      
      const compareDate = new Date(txDate);
      compareDate.setHours(0,0,0,0);
      
      const diffTime = Math.abs(today.getTime() - compareDate.getTime());
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
      return diffDays <= days;
    } catch (e) {
      return true;
    }
  };

  // Filter logic
  const filteredTxs = allTxs.filter(tx => {
    const txTypeLower = (tx.type || '').toLowerCase();
    const isPositive = (tx.amount || '').startsWith('+');

    // 1. Filter by transaction input type
    if (typeFilter === 'deposit') {
      const isDep = txTypeLower.includes('deposit') || txTypeLower.includes('واریز');
      if (!isDep) return false;
    } else if (typeFilter === 'bounty') {
      const isBounty = txTypeLower.includes('bounty') || 
                       txTypeLower.includes('bonus') || 
                       txTypeLower.includes('reward') || 
                       txTypeLower.includes('claim') || 
                       txTypeLower.includes('prize') || 
                       txTypeLower.includes('commission') || 
                       txTypeLower.includes('invite') || 
                       txTypeLower.includes('هدیه') || 
                       txTypeLower.includes('جایزه') || 
                       txTypeLower.includes('بانتی');
      if (!isBounty) return false;
    } else if (typeFilter === 'withdraw') {
      const isWith = txTypeLower.includes('withdraw') || txTypeLower.includes('برداشت');
      if (!isWith) return false;
    } else if (typeFilter === 'game') {
      const isG = txTypeLower.includes('match') || 
                  txTypeLower.includes('game') || 
                  txTypeLower.includes('pvp') || 
                  txTypeLower.includes('بازی') || 
                  txTypeLower.includes('برد') || 
                  txTypeLower.includes('باخت') ||
                  txTypeLower.includes('duel') ||
                  txTypeLower.includes('battle') ||
                  txTypeLower.includes('victory') ||
                  txTypeLower.includes('defeat');
      const isXp = (tx.amount || '').toUpperCase().includes('XP');
      if (!isG || isXp) return false;
    } else if (typeFilter === 'xp') {
      const isXp = (tx.amount || '').toUpperCase().includes('XP');
      if (!isXp) return false;
    }

    // 2. Comprehensive Search Query Matching
    if (searchQuery) {
      const q = searchQuery.trim().toLowerCase();
      const txStatusLower = (tx.status || '').toLowerCase();
      const txAmountLower = (tx.amount || '').toLowerCase();
      const txDateLower = (tx.date || '').toLowerCase();
      const localDateLower = formatToLocalTime(tx.date).toLowerCase();

      const isLoss = txStatusLower === 'loss' || txStatusLower === 'failed' || txStatusLower === 'rejected' || txTypeLower.includes('defeat') || (!isPositive && !txTypeLower.includes('withdraw'));
      const isWin = txStatusLower === 'win' || txStatusLower === 'success' || txStatusLower === 'completed' || (isPositive && !txTypeLower.includes('deposit'));

      let keywords = `${txTypeLower} ${txStatusLower} ${txAmountLower} ${txDateLower} ${localDateLower} math duel `;
      if (isWin) keywords += ' win victory success ';
      if (isLoss) keywords += ' loss defeat failed rejected ';
      if (txTypeLower.includes('withdraw')) keywords += ' withdraw withdrawal ';
      if (txTypeLower.includes('deposit')) keywords += ' deposit ';
      if (txTypeLower.includes('bounty') || txTypeLower.includes('reward') || txTypeLower.includes('commission')) keywords += ' bounty reward commission ';

      const months = ['january', 'jan', 'february', 'feb', 'march', 'mar', 'april', 'apr', 'may', 'june', 'jun', 'july', 'jul', 'august', 'aug', 'september', 'sep', 'october', 'oct', 'november', 'nov', 'december', 'dec'];
      months.forEach(m => {
        if (txDateLower.includes(m) || localDateLower.includes(m)) keywords += ` ${m} `;
      });

      if (!keywords.includes(q)) return false;
    }

    // 3. Filter by Calendar Date Selector
    if (dateFilter) {
      if (!matchDate(tx.date, dateFilter)) return false;
    }

    // 4. Filter by Quick relative range
    if (timeRange === 'today') {
      if (!isWithinDays(tx.date, 1)) return false;
    } else if (timeRange === '7days') {
      if (!isWithinDays(tx.date, 7)) return false;
    }

    return true;
  });
 
  return (
    <motion.div 
      variants={containerVariants}
      initial="hidden"
      animate="show"
      className="w-full max-w-md mx-auto mt-[24px] mb-[24px] pb-28 text-white font-sans select-none relative"
    >
      
      <div className="relative z-10">
        
        {/* Search & Filter Header Section */}
        <motion.div 
          variants={itemVariants}
          className="mb-6 flex flex-col gap-3.5 bg-[#121215]/60 border border-white/5 p-4 rounded-[28px] backdrop-blur-xl overflow-hidden"
        >
          {/* Search Box */}
          <div className="relative">
            <input
              type="text"
              placeholder="Search transactions..."
              value={searchQuery}
              onChange={(e) => {
                triggerHaptic('light');
                setSearchQuery(e.target.value);
              }}
              className="w-full h-[46px] bg-[#16161a] border border-white/5 rounded-[18px] pl-4 pr-10 text-xs font-semibold text-white placeholder-white/30 focus:outline-none focus:border-[#222222] active:border-[#222222] transition-all text-left search-box-input"
              style={{ direction: 'ltr' }}
            />
            <span className="absolute right-4 top-1/2 -translate-y-1/2">
              <span style={{ color: '#606062' }}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#606062" strokeWidth="2.5">
                  <circle cx="11" cy="11" r="8" />
                  <path d="m21 21-4.3-4.3" />
                </svg>
              </span>
            </span>
          </div>

          {/* Type Filters */}
          <div className="flex gap-1.5 overflow-x-auto pb-1 -mx-4 px-4 scrollbar-none" style={{ scrollbarWidth: 'none' }}>
            {[
              { id: 'all', label: 'All Transactions' },
              { id: 'withdraw', label: 'Withdrawals' },
              { id: 'deposit', label: 'Deposits' },
              { id: 'bounty', label: 'Bounties & Rewards' },
              { id: 'game', label: 'Matches' },
              { id: 'xp', label: 'XP' }
            ].map(pill => (
              <button
                key={pill.id}
                onClick={() => {
                  triggerHaptic('light');
                  setTypeFilter(pill.id);
                }}
                className={`px-4 py-2.5 rounded-[16px] text-[11px] font-black tracking-wide whitespace-nowrap transition-all border shrink-0 shadow-none !shadow-none ${
                  typeFilter === pill.id
                    ? 'bg-[#ccff66] text-black border-transparent font-bold'
                    : 'bg-[#16161a] text-white/60 border-transparent hover:border-white/10 hover:text-white'
                }`}
                style={{ fontFamily: 'Inter, sans-serif' }}
              >
                {pill.label}
              </button>
            ))}
          </div>
        </motion.div>

        {/* Transaction Items list with stagger */}
        <motion.div 
          key={typeFilter + '-' + searchQuery}
          variants={containerVariants}
          initial="hidden"
          animate="show"
          className="flex flex-col gap-3"
        >
          {filteredTxs.length === 0 ? (
            <motion.div 
              variants={itemVariants}
              className="text-center py-10 px-5 sm:py-12 sm:px-6 border border-white/[0.03] bg-white/[0.015] rounded-[24px] flex flex-col items-center justify-center relative overflow-hidden backdrop-blur-sm"
            >
              <div className="absolute -right-8 -top-8 w-28 h-28 bg-gradient-to-br from-white/[0.02] to-transparent blur-2xl rounded-full pointer-events-none" />
              <div className="w-12 h-12 rounded-2xl bg-white/[0.03] border border-white/5 flex items-center justify-center mb-3.5 shadow-inner shrink-0">
                <HistoryIcon className="w-6 h-6 text-white/20" />
              </div>
              <p className="text-xs font-black text-white/60 uppercase tracking-widest">No Transactions Found</p>
              <p className="text-[10px] text-white/30 font-medium tracking-wide mt-1 max-w-[260px] text-center leading-relaxed">
                No transactions match the selected filter criteria.
              </p>
            </motion.div>
          ) : (
            filteredTxs.map((tx, idx) => (
              <TransactionRow tx={tx} key={tx.id || idx} />
            ))
          )}
        </motion.div>
 
      </div>
    </motion.div>
  );
}
