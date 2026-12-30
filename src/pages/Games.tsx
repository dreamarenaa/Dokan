import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Calculator, 
  Keyboard, 
  Brain, 
  Lock, 
  Sparkles, 
  ChevronRight,
  Trophy,
  Users,
  Target,
  Gamepad2
} from 'lucide-react';
import { triggerHaptic } from '../lib/haptic';
import { useSupabase } from '../contexts/SupabaseContext';
import { TOURNAMENT_TIER_LIST, centsToGramString, type TournamentTierConfig } from '../lib/tournamentEngine';
import { getTournamentTierIconPath, getChristmasIconPath, CUP_BOO_CHRISTMAS_ICON_PATH } from '../lib/christmasIcons';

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

const obfuscateText = (text: string) => {
  return text.split('').map(char => {
    if (char === ' ' || char === '.' || char === ',' || char === '-' || char === '\'') return char;
    return '•';
  }).join('');
};

export default function Games() {
  const navigate = useNavigate();
  const { address } = useSupabase();
  const [activeTab, setActiveTab] = useState<'online' | 'offline' | 'tournament'>('tournament');
  const [onlineCount, setOnlineCount] = useState<number>(24);
  const [selectedTournamentTier, setSelectedTournamentTier] = useState<string | null>('6.00');
  const [tiers, setTiers] = useState<TournamentTierConfig[]>(() => [...TOURNAMENT_TIER_LIST]);

  useEffect(() => {
    if (window.Telegram && window.Telegram.WebApp) {
      const tg = window.Telegram.WebApp;
      tg.ready();
      tg.expand();
      tg.BackButton.hide();
    }
  }, []);

  useEffect(() => {
    let active = true;
    const fetchLiveTiers = async () => {
      try {
        const res = await fetch('/api/tournaments/tiers');
        if (!res.ok) return;
        const data = await res.json();
        if (data?.ok && Array.isArray(data.tiers) && data.tiers.length > 0 && active) {
          setTiers(data.tiers);
        }
      } catch (_e) {}
    };
    fetchLiveTiers();
    return () => {
      active = false;
    };
  }, []);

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

  useEffect(() => {
    const scrollContainer = document.querySelector('.overflow-y-auto');
    if (scrollContainer) {
      (scrollContainer as HTMLElement).style.overflowY = 'auto';
    }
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

  const handleJoinTournament = (tier: TournamentTierConfig) => {
    if (tier.enabled === false) {
      triggerHaptic('light');
      return;
    }
    triggerHaptic('heavy');
    navigate(`/tournament/join/${tier.slug}`);
  };

  const offlineGames: GameItem[] = [
    {
      id: 'cup-and-boo-practice',
      title: 'Cup & Boo',
      description: 'Unlimited Free Play mode. Track the ball across shuffling cups with smooth pastel stages, pause anytime, and practice offline.',
      icon: Gamepad2,
      status: 'active',
      statusLabel: 'Available',
      rewardPool: 'Free Play',
      minEntry: 'FREE',
      path: '/cup-and-boo-practice',
      color: '#0ea5e9',
      accentClass: 'border-[#0ea5e9]/20 hover:border-[#0ea5e9]/40 bg-gradient-to-b from-[#0ea5e9]/[0.04] via-[#0ea5e9]/0 to-[#0ea5e9]/[0.01]'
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

  const filteredTournaments = selectedTournamentTier
    ? tiers.filter(t => t.slug === selectedTournamentTier)
    : tiers;

  return (
    <div className="w-full max-w-md mx-auto min-h-[calc(100vh-140px)] flex flex-col justify-start items-center px-4 pt-2 pb-6 text-white font-sans select-none bg-[#080808]">
      
      {/* Premium Centric Skill-Based Header */}
      <div className="w-full text-center mb-4 mt-2 relative p-1.5">
        <div className="flex flex-col items-center justify-center relative z-10">
          <span
            data-snow-rim="badge"
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#ef8a8a]/12 border border-[#ef8a8a]/25 text-[#ef8a8a] font-black text-[9px] tracking-[0.18em] uppercase mb-2"
          >
            <Sparkles className="w-2.5 h-2.5 text-[#ef8a8a]" />
            100% Skill Based
          </span>
          
          <h1 className="text-lg font-black uppercase tracking-tight text-white leading-tight">
            Symmetric PvP Arena
          </h1>
          
          <p className="text-[9px] text-white/45 uppercase tracking-wider font-bold mt-1 max-w-[280px]">
            No Luck &bull; No Manipulation &bull; Pure Speed & Accuracy
          </p>
        </div>
      </div>

      {/* Mode Switcher — bordered tab bar container matching Tournament tier tabs */}
      <div
        data-snow-rim="tab-bar"
        className="w-full mode-tab-bar-shell grid grid-cols-3 gap-1 mb-4"
      >
        <button
          onClick={() => handleTabChange('online')}
          className={`py-2 px-2 rounded-xl border text-[10px] font-black tracking-wider uppercase flex items-center justify-center gap-1 transition-all cursor-pointer truncate ${
            activeTab === 'online'
              ? 'mode-tab-active mode-tab-online'
              : 'mode-tab-inactive'
          }`}
        >
          <Target className="w-3.5 h-3.5 flex-shrink-0" />
          <span className="truncate">Online</span>
        </button>

        <button
          onClick={() => handleTabChange('tournament')}
          className={`py-2 px-2 rounded-xl border text-[10px] font-black tracking-wider uppercase flex items-center justify-center gap-1 transition-all cursor-pointer truncate ${
            activeTab === 'tournament'
              ? 'mode-tab-active mode-tab-tournament'
              : 'mode-tab-inactive'
          }`}
        >
          <Target className="w-3.5 h-3.5 flex-shrink-0" />
          <span className="truncate">Tourney</span>
        </button>
        
        <button
          onClick={() => handleTabChange('offline')}
          className={`py-2 px-2 rounded-xl border text-[10px] font-black tracking-wider uppercase flex items-center justify-center gap-1 transition-all cursor-pointer truncate ${
            activeTab === 'offline'
              ? 'mode-tab-active mode-tab-offline'
              : 'mode-tab-inactive'
          }`}
        >
          <Target className="w-3.5 h-3.5 flex-shrink-0" />
          <span className="truncate">Offline</span>
        </button>
      </div>

      {/* Render Lists based on Active Tab */}
      <div className="w-full relative min-h-[300px]">
        <AnimatePresence mode="wait">
          {activeTab === 'online' && (
            <motion.div
              key="online-tab"
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25 }}
              data-snow-rim="card"
              className="w-full flex flex-col items-center justify-center py-8 px-5 rounded-[24px] border border-[#0ea5e9]/20 bg-gradient-to-b from-[#0ea5e9]/[0.05] via-[#0ea5e9]/[0.01] to-transparent text-center tournament-card relative overflow-hidden"
            >
              <div className="w-14 h-14 rounded-2xl bg-[#0ea5e9]/10 border border-[#0ea5e9]/30 flex items-center justify-center text-[#0ea5e9] mb-3 animate-pulse">
                <Users className="w-7 h-7" />
              </div>
              
              <h3 className="text-base font-black uppercase tracking-widest text-[#0ea5e9] tournament-arena-title">
                Online Arena
              </h3>
              
              <div className="mt-1.5 flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-[#0ea5e9]/10 border border-[#0ea5e9]/25 text-[8px] font-black uppercase tracking-widest text-[#0ea5e9]">
                Available soon
              </div>

              <p className="text-[10.5px] text-white/50 max-w-[280px] mt-2.5 leading-relaxed font-medium">
                Live 1v1 online duels are being prepared for this arena. Meanwhile, join our active 100-player tournaments to compete for real GRAM prizes.
              </p>

              {/* Unified Mode and Match card container */}
              <div className="w-full bg-[#121215]/80 border border-[#0ea5e9]/15 rounded-2xl p-4 mt-5 grid grid-cols-2 gap-3 max-w-[320px]">
                <div className="bg-black/30 border border-white/5 rounded-xl p-3 text-center">
                  <div className="text-[8px] font-black uppercase tracking-wider text-white/40 mb-1">MODE</div>
                  <div className="text-[11px] font-black text-[#0ea5e9] select-none tracking-widest blur-[3px]">{obfuscateText('1V1 DUELS')}</div>
                </div>
                <div className="bg-black/30 border border-white/5 rounded-xl p-3 text-center">
                  <div className="text-[8px] font-black uppercase tracking-wider text-white/40 mb-1">MATCHES</div>
                  <div className="text-[11px] font-black text-[#0ea5e9] select-none tracking-widest blur-[3px]">{obfuscateText('REAL TIME')}</div>
                </div>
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
                    data-snow-rim={isActive ? 'card' : undefined}
                    onClick={() => handlePlayGame(game)}
                    className={`relative overflow-hidden rounded-[22px] border p-4 transition-all duration-300 ${isActive ? 'cursor-pointer group' : 'cursor-not-allowed'} ${game.accentClass}`}
                  >
                    <div className="flex items-center justify-between mb-2 relative z-10">
                      {game.id === 'cup-and-boo-practice' ? (
                        <img
                          src={CUP_BOO_CHRISTMAS_ICON_PATH}
                          alt="Cup & Boo"
                          className="w-10 h-10 object-contain shrink-0 select-none"
                          draggable={false}
                        />
                      ) : game.id === 'word-practice' ? (
                        <img
                          src={getChristmasIconPath('16-snowflake-cookie.svg')}
                          alt={game.title}
                          className="w-10 h-10 object-contain shrink-0 select-none opacity-75"
                          draggable={false}
                        />
                      ) : game.id === 'memory-practice' ? (
                        <img
                          src={getChristmasIconPath('24-snow-globe.svg')}
                          alt={game.title}
                          className="w-10 h-10 object-contain shrink-0 select-none opacity-75"
                          draggable={false}
                        />
                      ) : (
                        <div 
                          className="w-10 h-10 rounded-xl flex items-center justify-center border transition-colors duration-300"
                          style={{ 
                            backgroundColor: isActive ? 'rgba(0, 0, 0, 0.4)' : 'rgba(255, 255, 255, 0.02)',
                            borderColor: isActive ? 'rgba(14, 165, 233, 0.25)' : 'rgba(255, 255, 255, 0.05)',
                          }}
                        >
                          <IconComponent 
                            className="w-5 h-5" 
                            style={{ color: isActive ? game.color : 'rgba(255, 255, 255, 0.25)' }} 
                          />
                        </div>
                      )}

                      <div className="flex items-center gap-2">
                        {isActive ? (
                          <>
                            <span className="flex h-1.5 w-1.5 relative">
                              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#0ea5e9] opacity-75"></span>
                              <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-[#0ea5e9]"></span>
                            </span>
                            <span className="text-[9px] font-black uppercase tracking-wider text-[#0ea5e9]">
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
                        <div className="flex items-center gap-1 bg-[#0ea5e9]/15 border border-[#0ea5e9]/25 px-2.5 py-1 rounded-full text-[10px] font-black text-[#0ea5e9] tracking-wider uppercase group-hover:bg-[#0ea5e9] group-hover:text-black transition-all duration-300">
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
            </motion.div>
          )}

          {activeTab === 'tournament' && (
            <div
              key="tournament-tab"
              className="w-full flex flex-col gap-3 pb-24"
            >
              {/* Three Tournament Selector Tabs wrapped in bordered tab bar shell */}
              <div
                data-snow-ignore="true"
                className="w-full mode-tab-bar-shell grid grid-cols-3 gap-1 mb-1"
              >
                {tiers.map((tier) => {
                  const isSelected = selectedTournamentTier === tier.slug;
                  return (
                    <button
                      key={tier.slug}
                      onClick={() => {
                        triggerHaptic('light');
                        setSelectedTournamentTier(isSelected ? null : tier.slug);
                      }}
                      className={`tier-tab-btn py-2 px-2 rounded-xl border text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer truncate ${
                        isSelected ? 'tier-tab-active' : 'tier-tab-inactive'
                      }`}
                      style={
                        {
                          '--tier-neon': '#0ea5e9',
                          '--tier-light-text': '#0284c7',
                        } as React.CSSProperties
                      }
                    >
                      {tier.shortLabel || tier.title}
                    </button>
                  );
                })}
              </div>

              {filteredTournaments.map((tier) => {
                const isAvailable = tier.enabled !== false;
                return (
                  <div
                    key={tier.id}
                    data-snow-rim="card"
                    onClick={() => handleJoinTournament(tier)}
                    className={`tier-game-card relative overflow-hidden rounded-[22px] border p-4 transition-colors duration-200 ${
                      isAvailable ? 'cursor-pointer group' : 'cursor-not-allowed opacity-60'
                    }`}
                    style={
                      {
                        '--tier-neon': '#0ea5e9',
                        '--tier-light-text': '#0284c7',
                      } as React.CSSProperties
                    }
                  >
                    <div className="flex items-center justify-between mb-2 relative z-10">
                      <img
                        src={getTournamentTierIconPath(tier.id)}
                        alt=""
                        className="w-10 h-10 object-contain shrink-0 select-none"
                        draggable={false}
                      />

                      <div className="flex items-center gap-2">
                        {isAvailable ? (
                          <>
                            <span className="flex h-1.5 w-1.5 relative">
                              <span
                                className="animate-ping absolute inline-flex h-full w-full rounded-full opacity-75"
                                style={{ backgroundColor: '#0ea5e9' }}
                              />
                              <span
                                className="relative inline-flex rounded-full h-1.5 w-1.5"
                                style={{ backgroundColor: '#0ea5e9' }}
                              />
                            </span>
                            <span className="tier-status-text text-[9px] font-black uppercase tracking-wider">
                              {onlineCount} Live &bull; {tier.maxPlayers}-Player Room
                            </span>
                          </>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/[0.03] border border-white/5 text-[8px] font-bold uppercase tracking-wider text-white/30">
                            <Lock className="w-2.5 h-2.5 text-white/20" />
                            Paused
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="relative z-10 text-left mb-3">
                      <h3 className="text-sm font-black uppercase tracking-tight text-white/95 group-hover:text-white transition-colors flex items-center gap-1.5">
                        {tier.title}
                      </h3>
                      <p className="text-[10.5px] text-white/50 font-medium leading-relaxed mt-1">
                        {tier.description}
                      </p>
                    </div>

                    <div className="border-t border-white/[0.03] pt-2.5 flex items-center justify-between text-left relative z-10">
                      <div className="flex gap-4">
                        <div>
                          <div className="text-[8px] font-black uppercase tracking-wider text-white/30">Prize Pool</div>
                          <div className="text-[10.5px] font-black text-white/80">
                            {centsToGramString(tier.prizePoolCents)} GRAM
                          </div>
                        </div>
                        <div>
                          <div className="text-[8px] font-black uppercase tracking-wider text-white/30">Entry Fee</div>
                          <div className="text-[10.5px] font-black text-white/80">
                            {centsToGramString(tier.entryCents)} GRAM
                          </div>
                        </div>
                        <div>
                          <div className="text-[8px] font-black uppercase tracking-wider text-white/30">Fee Split</div>
                          <div className="text-[10.5px] font-bold text-white/60">
                            {centsToGramString(tier.baseStakeCents)} + {centsToGramString(tier.platformFeeCents)}
                          </div>
                        </div>
                      </div>

                      {isAvailable ? (
                        <div className="tier-action-pill flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black tracking-wider uppercase transition-all duration-300 border">
                          <span>JOIN</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </div>
                      ) : (
                        <div className="text-[9px] font-black text-white/20 uppercase tracking-widest">
                          LOCKED
                        </div>
                      )}
                    </div>

                    {/* Prize Pool Breakdown directly underneath */}
                    <div className="mt-3 pt-2.5 border-t border-white/[0.03] relative z-10">
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-[8px] font-black uppercase tracking-widest text-white/35">
                          Prize Breakdown (Top 10 / {tier.maxPlayers})
                        </span>
                        <span className="text-[8px] font-bold text-white/35">
                          Referral: {centsToGramString(tier.referralRewardCents)} GRAM
                        </span>
                      </div>
                      <div className="grid grid-cols-4 gap-1.5">
                        {tier.prizeSlots.map((slot) => (
                          <div
                            key={slot.label}
                            className="tier-prize-slot bg-black/35 border border-white/[0.05] rounded-xl px-2 py-1.5 text-center"
                          >
                            <div className="text-[7.5px] font-black uppercase tracking-wider text-white/40 truncate">
                              {slot.label}
                            </div>
                            <div className="text-[10px] font-black text-white/90 mt-0.5 whitespace-nowrap">
                              {centsToGramString(slot.amountCents)}
                              {slot.rankEnd > slot.rankStart ? ' ea' : ''}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </AnimatePresence>
      </div>

    </div>
  );
}
