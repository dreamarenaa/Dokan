import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Calculator, 
  Keyboard, 
  Brain, 
  Coins, 
  Lock, 
  Sparkles, 
  Flame, 
  ChevronRight,
  Trophy,
  Users,
  Target
} from 'lucide-react';
import { triggerHaptic } from '../lib/haptic';
import { useSupabase, getTelegramAuthHeaders } from '../contexts/SupabaseContext';

declare global {
  interface Window {
    Telegram?: any;
  }
}

interface GameItem {
  id: string;
  title: string;
  description: string;
  icon: React.ElementType;
  status: 'active' | 'coming_soon' | 'beta';
  statusLabel: string;
  rewardPool: string;
  minEntry: string;
  playersActive?: string;
  path?: string;
  color: string;
  accentClass: string;
}

// Helper to obfuscate text secure against Inspect Element tampering
const obfuscateText = (text: string) => {
  return text.split('').map(char => {
    if (char === ' ' || char === '.' || char === ',' || char === '-' || char === '\'') return char;
    return '•';
  }).join('');
};

export default function Games() {
  const navigate = useNavigate();
  const { address } = useSupabase();
  const [activeTab, setActiveTab] = useState<'online' | 'offline' | 'tournament'>('online');
  const [minEntryValue, setMinEntryValue] = useState<string>('1 Gram');
  const [onlineCount, setOnlineCount] = useState<number>(24);

  useEffect(() => {
    if (window.Telegram && window.Telegram.WebApp) {
      const tg = window.Telegram.WebApp;
      tg.ready();
      tg.expand();
      tg.BackButton.hide();
    }
  }, []);

  // Fetch live online count for Premium Mode
  useEffect(() => {
    let active = true;
    const fetchOnlineCount = async () => {
      try {
        const res = await fetch('/api/online-count');
        if (res.ok) {
          const data = await res.json();
          if (data.ok && typeof data.onlineCount === 'number' && active) {
            setOnlineCount(data.onlineCount);
          }
        }
      } catch (e) {}
    };
    fetchOnlineCount();
    const interval = setInterval(fetchOnlineCount, 12000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, []);

  // Fetch dynamic system config to read the first entry stake
  useEffect(() => {
    let active = true;
    const fetchConfig = async () => {
      try {
        const response = await fetch('/api/config', {
          headers: getTelegramAuthHeaders()
        });
        if (response.ok) {
          const data = await response.json();
          if (data.ok && data.systemConfig && active) {
            if (Array.isArray(data.systemConfig.stakeOptions) && data.systemConfig.stakeOptions.length > 0) {
              const firstStake = data.systemConfig.stakeOptions[0];
              // Convert to number and format nicely
              const formattedStake = typeof firstStake === 'number' 
                ? `${firstStake} Gram` 
                : `${parseFloat(firstStake) || 1} Gram`;
              setMinEntryValue(formattedStake);
            }
          }
        }
      } catch (e) {
        if (active) {
          console.warn("Could not fetch config on Games page, using defaults.");
        }
      }
    };
    fetchConfig();
    return () => { active = false; };
  }, [address]);

  // Lock scrolling specifically on the Tournament tab per user request
  useEffect(() => {
    const scrollContainer = document.querySelector('.overflow-y-auto');
    if (scrollContainer) {
      if (activeTab === 'tournament') {
        (scrollContainer as HTMLElement).style.overflowY = 'hidden';
      } else {
        (scrollContainer as HTMLElement).style.overflowY = 'auto';
      }
    }
    return () => {
      if (scrollContainer) {
        (scrollContainer as HTMLElement).style.overflowY = 'auto';
      }
    };
  }, [activeTab]);

  const handlePlayGame = (game: GameItem) => {
    if (game.status === 'active' && game.path) {
      triggerHaptic('heavy');
      navigate(game.path);
    } else {
      triggerHaptic('light');
    }
  };

  const handleTabChange = (tab: 'online' | 'offline' | 'tournament') => {
    triggerHaptic('medium');
    setActiveTab(tab);
  };

  // 1v1 Online Duels list (All rewards are now Up to 450 Gram per user instructions)
  const onlineGames: GameItem[] = [
    {
      id: 'math-duel',
      title: 'Math Match',
      description: 'Battle real opponents 1v1 in rapid-fire arithmetic duels. Speed and precision win the prize pool.',
      icon: Calculator,
      status: 'active',
      statusLabel: 'Live Now',
      rewardPool: 'Up to 450 Gram',
      minEntry: minEntryValue,
      path: '/math-premium',
      color: '#ccff66',
      accentClass: 'border-[#ccff66]/20 hover:border-[#ccff66]/40 bg-gradient-to-b from-[#ccff66]/[0.02] via-[#ccff66]/0 to-[#ccff66]/[0.01]'
    },
    {
      id: 'word-strike',
      title: 'Word Strike',
      description: 'Symmetric lexical speed battle. Construct high-value words quickly to freeze your enemy\'s keys.',
      icon: Keyboard,
      status: 'coming_soon',
      statusLabel: 'SOON',
      rewardPool: 'Up to 450 Gram',
      minEntry: minEntryValue,
      color: '#38bdf8',
      accentClass: 'border-white/5 bg-white/[0.01] opacity-60'
    },
    {
      id: 'memory-matrix',
      title: 'Memory Matrix',
      description: 'Replicate grid patterns in high-speed sequences. A true test of cognitive speed and focus.',
      icon: Brain,
      status: 'coming_soon',
      statusLabel: 'SOON',
      rewardPool: 'Up to 450 Gram',
      minEntry: minEntryValue,
      color: '#c084fc',
      accentClass: 'border-white/5 bg-white/[0.01] opacity-60'
    },
    {
      id: 'coin-flip',
      title: 'Double Flip',
      description: 'Symmetric multiplayer luck duels. Pick your side, test your luck, and double your stake instantly.',
      icon: Coins,
      status: 'coming_soon',
      statusLabel: 'SOON',
      rewardPool: 'Up to 450 Gram',
      minEntry: minEntryValue,
      color: '#fbbf24',
      accentClass: 'border-white/5 bg-white/[0.01] opacity-60'
    }
  ];

  // Solo Offline / Training list (All rewards are Practice Mode)
  const offlineGames: GameItem[] = [
    {
      id: 'math-practice',
      title: 'Math Match',
      description: 'Solve mathematical equations against the clock to hone your calculation speed, accuracy, and tactical skills.',
      icon: Calculator,
      status: 'active',
      statusLabel: 'Available',
      rewardPool: 'Practice Mode',
      minEntry: 'FREE',
      path: '/math-practice',
      color: '#ccff66',
      accentClass: 'border-[#ccff66]/20 hover:border-[#ccff66]/40 bg-gradient-to-b from-[#ccff66]/[0.02] via-[#ccff66]/0 to-[#ccff66]/[0.01]'
    },
    {
      id: 'word-practice',
      title: 'Word Strike',
      description: 'Symmetric lexical speed battle. Construct high-value words quickly to freeze your enemy\'s keys.',
      icon: Keyboard,
      status: 'coming_soon',
      statusLabel: 'SOON',
      rewardPool: 'Practice Mode',
      minEntry: 'FREE',
      color: '#38bdf8',
      accentClass: 'border-white/5 bg-white/[0.01] opacity-60'
    },
    {
      id: 'memory-practice',
      title: 'Memory Matrix',
      description: 'Replicate grid patterns in high-speed sequences. A true test of cognitive speed and focus.',
      icon: Brain,
      status: 'coming_soon',
      statusLabel: 'SOON',
      rewardPool: 'Practice Mode',
      minEntry: 'FREE',
      color: '#c084fc',
      accentClass: 'border-white/5 bg-white/[0.01] opacity-60'
    }
  ];

  return (
    <div className="w-full max-w-md mx-auto min-h-[calc(100vh-140px)] flex flex-col justify-start items-center px-4 pt-2 pb-6 text-white font-sans select-none bg-[#080808]">
      
      {/* Premium Centric Skill-Based Header (Flat, elegant, borderless, shadowless) */}
      <motion.div 
        initial={{ opacity: 0, y: -15 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: "easeOut" }}
        className="w-full text-center mb-4 mt-2 relative p-1.5"
      >
        <div className="flex flex-col items-center justify-center relative z-10">
          <span className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-[#ccff66]/10 text-[#ccff66] font-black text-[9px] tracking-[0.18em] uppercase mb-2">
            <Sparkles className="w-2.5 h-2.5 text-[#ccff66] animate-pulse" />
            100% Skill Based
          </span>
          
          <h1 className="text-lg font-black uppercase tracking-tight text-white leading-tight">
            Symmetric PvP Arena
          </h1>
          
          <p className="text-[9px] text-white/45 uppercase tracking-wider font-bold mt-1 max-w-[280px]">
            No Luck &bull; No Manipulation &bull; Pure Speed & Accuracy
          </p>
        </div>
      </motion.div>

      {/* Segmented Mode Tab Switcher */}
      <div className="w-full bg-[#111113] p-1 rounded-2xl border border-white/5 flex items-center justify-between mb-4 gap-0.5">
        <button
          onClick={() => handleTabChange('online')}
          className={`flex-1 py-2 rounded-xl text-[10px] font-black tracking-widest uppercase flex items-center justify-center gap-1 transition-all cursor-pointer ${
            activeTab === 'online' 
              ? 'bg-[#ccff66] text-black shadow-md font-bold' 
              : 'text-white/40 hover:text-white/70'
          }`}
        >
          <Users className="w-3.5 h-3.5 flex-shrink-0" />
          <span>Online</span>
        </button>

        <button
          onClick={() => handleTabChange('tournament')}
          className={`flex-1 py-2 px-1 rounded-xl text-[10px] font-black tracking-widest uppercase flex items-center justify-center gap-1 transition-all cursor-pointer ${
            activeTab === 'tournament' 
              ? 'bg-[#ff6db5]/10 border border-[#ff6db5]/20 text-[#ff6db5]' 
              : 'text-white/30 hover:text-white/50'
          }`}
        >
          <Trophy className="w-3.5 h-3.5 flex-shrink-0" />
          <span className="truncate">Tourney</span>
        </button>
        
        <button
          onClick={() => handleTabChange('offline')}
          className={`flex-1 py-2 rounded-xl text-[10px] font-black tracking-widest uppercase flex items-center justify-center gap-1 transition-all cursor-pointer ${
            activeTab === 'offline' 
              ? 'bg-[#ccff66] text-black shadow-md font-bold' 
              : 'text-white/40 hover:text-white/70'
          }`}
        >
          <Target className="w-3.5 h-3.5 flex-shrink-0" />
          <span>Offline</span>
        </button>
      </div>

      {/* Render Lists based on Active Tab */}
      <div className="w-full relative min-h-[300px]">
        <AnimatePresence mode="wait">
          {activeTab === 'online' && (
            <motion.div
              key="online-tab"
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 10 }}
              transition={{ duration: 0.2 }}
              className="w-full flex flex-col gap-3"
            >
              {onlineGames.map((game, idx) => {
                const IconComponent = game.icon;
                const isActive = game.status === 'active';
                const isSoon = game.status === 'coming_soon';

                return (
                  <motion.div
                    key={game.id}
                    initial={{ opacity: 0, y: 15 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: idx * 0.05, duration: 0.35, ease: "easeOut" }}
                    whileHover={isActive ? { scale: 1.01 } : {}}
                    whileTap={isActive ? { scale: 0.98 } : {}}
                    onClick={() => handlePlayGame(game)}
                    className={`relative overflow-hidden rounded-[22px] border p-4 transition-all duration-300 ${isActive ? 'cursor-pointer group' : 'cursor-not-allowed'} ${game.accentClass}`}
                  >
                    {isActive && (
                      <div 
                        className="absolute -right-16 -top-16 w-40 h-40 rounded-full blur-3xl pointer-events-none opacity-20 group-hover:opacity-30 transition-opacity duration-500" 
                        style={{ backgroundColor: game.color }}
                      />
                    )}

                    <div className="flex items-center justify-between mb-2 relative z-10">
                      <div 
                        className="w-9 h-9 rounded-xl flex items-center justify-center border transition-colors duration-300"
                        style={{ 
                          backgroundColor: isActive ? 'rgba(0, 0, 0, 0.4)' : 'rgba(255, 255, 255, 0.02)',
                          borderColor: isActive ? 'rgba(204, 255, 102, 0.15)' : 'rgba(255, 255, 255, 0.05)',
                        }}
                      >
                        <IconComponent 
                          className="w-4.5 h-4.5" 
                          style={{ color: isActive ? game.color : 'rgba(255, 255, 255, 0.25)' }} 
                        />
                      </div>

                      <div className="flex items-center gap-2">
                        {isActive ? (
                          <>
                            <span className="flex h-1.5 w-1.5 relative">
                              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#ccff66] opacity-75"></span>
                              <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-[#ccff66]"></span>
                            </span>
                            <span className="text-[9px] font-black uppercase tracking-wider text-[#ccff66]">
                              {game.id === 'math-duel' ? `${onlineCount} ${game.statusLabel}` : game.statusLabel}
                            </span>
                          </>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/[0.03] border border-white/5 text-[8px] font-bold uppercase tracking-wider text-white/30">
                            <Lock className="w-2.5 h-2.5 text-white/20" />
                            {game.statusLabel}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="relative z-10 text-left mb-3">
                      {isSoon ? (
                        <>
                          <h3 className="text-[10.5px] font-black transition-all blur-[3.5px] select-none text-white/30 flex items-center gap-1.5">
                            {obfuscateText(game.title)}
                          </h3>
                          <p className="text-[10.5px] font-black transition-all blur-[3.5px] select-none text-white/30 mt-1">
                            {obfuscateText(game.description)}
                          </p>
                        </>
                      ) : (
                        <>
                          <h3 className="text-sm font-black uppercase tracking-tight text-white/95 group-hover:text-white transition-colors flex items-center gap-1.5">
                            {game.title}
                            {isActive && <Flame className="w-3.5 h-3.5 text-[#ccff66] animate-pulse" />}
                          </h3>
                          <p className="text-[10.5px] text-white/50 font-medium leading-relaxed mt-1">
                            {game.description}
                          </p>
                        </>
                      )}
                    </div>

                    <div className="border-t border-white/[0.03] pt-2.5 flex items-center justify-between text-left relative z-10">
                      <div className="flex gap-4">
                        <div>
                          <div className="text-[8px] font-black uppercase tracking-wider text-white/30">Reward Pool</div>
                          <div className={`text-[10.5px] font-black transition-all ${isSoon ? 'blur-[3.5px] select-none text-white/30' : 'text-white/80'}`}>
                            {isSoon ? obfuscateText(game.rewardPool) : game.rewardPool}
                          </div>
                        </div>
                        <div>
                          <div className="text-[8px] font-black uppercase tracking-wider text-white/30">Min Entry</div>
                          <div className={`text-[10.5px] font-black transition-all ${isSoon ? 'blur-[3.5px] select-none text-white/30' : 'text-white/80'}`}>
                            {isSoon ? obfuscateText(game.minEntry) : game.minEntry}
                          </div>
                        </div>
                      </div>

                      {isActive ? (
                        <div className="flex items-center gap-1 bg-[#ccff66]/10 px-2.5 py-1 rounded-full text-[10px] font-black text-[#ccff66] tracking-wider uppercase group-hover:bg-[#ccff66] group-hover:text-black transition-all duration-300">
                          <span>PLAY</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </div>
                      ) : (
                        <div className="text-[9px] font-black text-white/20 uppercase tracking-widest">
                          LOCKED
                        </div>
                      )}
                    </div>
                  </motion.div>
                );
              })}

              {/* and another games Divider */}
              <div className="relative flex items-center justify-center w-full my-1.5">
                <div className="grow h-0.5 rounded-full high-roller-line-left" />
                <div className="flex items-center justify-center gap-1.5 px-3 shrink-0">
                  <span
                    className="text-[9px] font-black uppercase tracking-widest font-mono high-roller-title"
                    style={{ fontSize: '7px' }}
                  >
                    and another games
                  </span>
                </div>
                <div className="grow h-0.5 rounded-full high-roller-line-right" />
              </div>
            </motion.div>
          )}

          {activeTab === 'offline' && (
            <motion.div
              key="offline-tab"
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 10 }}
              transition={{ duration: 0.2 }}
              className="w-full flex flex-col gap-3"
            >
              {offlineGames.map((game, idx) => {
                const IconComponent = game.icon;
                const isActive = game.status === 'active';
                const isSoon = game.status === 'coming_soon';

                return (
                  <motion.div
                    key={game.id}
                    initial={{ opacity: 0, y: 15 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: idx * 0.05, duration: 0.35, ease: "easeOut" }}
                    whileHover={isActive ? { scale: 1.01 } : {}}
                    whileTap={isActive ? { scale: 0.98 } : {}}
                    onClick={() => handlePlayGame(game)}
                    className={`relative overflow-hidden rounded-[22px] border p-4 transition-all duration-300 ${isActive ? 'cursor-pointer group' : 'cursor-not-allowed'} ${game.accentClass}`}
                  >
                    {isActive && (
                      <div 
                        className="absolute -right-16 -top-16 w-40 h-40 rounded-full blur-3xl pointer-events-none opacity-20 group-hover:opacity-30 transition-opacity duration-500" 
                        style={{ backgroundColor: game.color }}
                      />
                    )}

                    <div className="flex items-center justify-between mb-2 relative z-10">
                      <div 
                        className="w-9 h-9 rounded-xl flex items-center justify-center border transition-colors duration-300"
                        style={{ 
                          backgroundColor: isActive ? 'rgba(0, 0, 0, 0.4)' : 'rgba(255, 255, 255, 0.02)',
                          borderColor: isActive ? 'rgba(204, 255, 102, 0.15)' : 'rgba(255, 255, 255, 0.05)',
                        }}
                      >
                        <IconComponent 
                          className="w-4.5 h-4.5" 
                          style={{ color: isActive ? game.color : 'rgba(255, 255, 255, 0.25)' }} 
                        />
                      </div>

                      <div className="flex items-center gap-2">
                        {isActive ? (
                          <>
                            <span className="flex h-1.5 w-1.5 relative">
                              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#ccff66] opacity-75"></span>
                              <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-[#ccff66]"></span>
                            </span>
                            <span className="text-[9px] font-black uppercase tracking-wider text-[#ccff66]">
                              {game.statusLabel}
                            </span>
                          </>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/[0.03] border border-white/5 text-[8px] font-bold uppercase tracking-wider text-white/30">
                            <Lock className="w-2.5 h-2.5 text-white/20" />
                            {game.statusLabel}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="relative z-10 text-left mb-3">
                      {isSoon ? (
                        <>
                          <h3 className="text-[10.5px] font-black transition-all blur-[3.5px] select-none text-white/30 flex items-center gap-1.5">
                            {obfuscateText(game.title)}
                          </h3>
                          <p className="text-[10.5px] font-black transition-all blur-[3.5px] select-none text-white/30 mt-1">
                            {obfuscateText(game.description)}
                          </p>
                        </>
                      ) : (
                        <>
                          <h3 className="text-sm font-black uppercase tracking-tight text-white/95 group-hover:text-white transition-colors flex items-center gap-1.5">
                            {game.title}
                            {isActive && <Flame className="w-3.5 h-3.5 text-[#ccff66] animate-pulse" />}
                          </h3>
                          <p className="text-[10.5px] text-white/50 font-medium leading-relaxed mt-1">
                            {game.description}
                          </p>
                        </>
                      )}
                    </div>

                    <div className="border-t border-white/[0.03] pt-2.5 flex items-center justify-between text-left relative z-10">
                      <div className="flex gap-4">
                        <div>
                          <div className="text-[8px] font-black uppercase tracking-wider text-white/30">Reward Pool</div>
                          {/* Reward pool is explicitly NEVER blurred in offline tab per user request */}
                          <div className="text-[10.5px] font-black text-white/80">
                            {game.rewardPool}
                          </div>
                        </div>
                        <div>
                          <div className="text-[8px] font-black uppercase tracking-wider text-white/30">Min Entry</div>
                          <div 
                            className={`text-[10.5px] font-black ${game.minEntry === 'FREE' ? '' : isSoon ? 'text-white/40' : 'text-white/80'}`}
                            style={game.minEntry === 'FREE' ? { color: 'color-mix(in oklab, var(--color-white) 80%, transparent)' } : undefined}
                          >
                            {game.minEntry}
                          </div>
                        </div>
                      </div>

                      {isActive ? (
                        <div className="flex items-center gap-1 bg-[#ccff66]/10 px-2.5 py-1 rounded-full text-[10px] font-black text-[#ccff66] tracking-wider uppercase group-hover:bg-[#ccff66] group-hover:text-black transition-all duration-300">
                          <span>PLAY</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </div>
                      ) : (
                        <div className="text-[9px] font-black text-white/20 uppercase tracking-widest">
                          LOCKED
                        </div>
                      )}
                    </div>
                  </motion.div>
                );
              })}

              {/* and another games Divider */}
              <div className="relative flex items-center justify-center w-full my-1.5">
                <div className="grow h-0.5 rounded-full high-roller-line-left" />
                <div className="flex items-center justify-center gap-1.5 px-3 shrink-0">
                  <span
                    className="text-[9px] font-black uppercase tracking-widest font-mono high-roller-title"
                    style={{ fontSize: '7px' }}
                  >
                    and another games
                  </span>
                </div>
                <div className="grow h-0.5 rounded-full high-roller-line-right" />
              </div>
            </motion.div>
          )}

          {activeTab === 'tournament' && (
            <motion.div
              key="tournament-tab"
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25 }}
              className="w-full flex flex-col items-center justify-center py-10 px-4 rounded-[22px] border border-[#ff6db5]/10 bg-gradient-to-b from-[#ff6db5]/[0.02] to-transparent text-center tournament-card"
            >
              <div className="w-14 h-14 rounded-2xl bg-[#ff6db5]/10 border border-[#ff6db5]/20 flex items-center justify-center text-[#ff6db5] mb-4 animate-pulse">
                <Trophy className="w-7 h-7" />
              </div>
              
              <h3 className="text-base font-black uppercase tracking-widest text-[#ff6db5]/90 tournament-arena-title">
                Tournament Arena
              </h3>
              
              <div className="mt-1.5 flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-[#ff6db5]/10 border border-[#ff6db5]/25 text-[8px] font-black uppercase tracking-widest text-[#ff6db5]/90">
                Available soon
              </div>

              <p className="text-[10.5px] text-white/40 max-w-[280px] mt-3 leading-relaxed font-medium">
                Complete daily qualifications and compete in live scheduled tournaments for massive multi-player Gram jackpots.
              </p>

              <div className="w-full grid grid-cols-2 gap-3 mt-6 max-w-[300px]">
                <div className="bg-white/[0.01] border border-white/5 rounded-xl p-3">
                  <div className="text-[8px] font-black uppercase tracking-wider text-white/30 mb-0.5">EST. GRAND PRIZE</div>
                  <div className="text-[11px] font-black text-white/80 select-none tracking-widest blur-[3px]">{obfuscateText('5,000 Gram')}</div>
                </div>
                <div className="bg-white/[0.01] border border-white/5 rounded-xl p-3">
                  <div className="text-[8px] font-black uppercase tracking-wider text-white/30 mb-0.5">COMPETITORS</div>
                  <div className="text-[11px] font-black text-white/80 select-none tracking-widest blur-[3px]">{obfuscateText('128 PLAYERS')}</div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

    </div>
  );
}
