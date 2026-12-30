import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Link } from 'react-router-dom';
import { useSupabase } from '../contexts/SupabaseContext';
import { useTonConnectUI } from '@tonconnect/ui-react';
import { triggerHaptic } from '../lib/haptic';
import { toast } from 'sonner';
import { DreamLogo } from '../components/DreamLogo';
import ArenaTreeIcon from '../components/ArenaTreeIcon';
import {
  SNOW_STORAGE_KEY,
  SnowTapState,
  computeNextSnowEnabled,
  registerLogoTap,
} from '../lib/snowToggle';
import { CHRISTMAS_STOCKING_ICON_PATH, DREAM_TREE_ICON_PATH } from '../lib/christmasIcons';
import ConnectWalletButton from '../components/ConnectWalletButton';

// Custom crisp SVGs for high-fidelity vector stars & sparkles matching the screenshots
const SparkleIcon = ({ className = "w-4 h-4 text-[#ef8a8a]" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
    <path d="M12,2 L14.8,9.2 L22,12 L14.8,14.8 L12,22 L9.2,14.8 L2,12 L9.2,9.2 Z" />
  </svg>
);

export default function Homepage() {
  const { address } = useSupabase();
  const [tonConnectUI] = useTonConnectUI();

  // Easter Egg states
  const [showEasterEggCredits, setShowEasterEggCredits] = useState<boolean>(false);
  const [creditsPhase, setCreditsPhase] = useState<'scrolling' | 'dedication'>('scrolling');
  const [isHoldingLogo, setIsHoldingLogo] = useState<boolean>(false);
  const [snowEnabled, setSnowEnabled] = useState<boolean>(() =>
    localStorage.getItem(SNOW_STORAGE_KEY) !== 'false'
  );
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tapStateRef = useRef<SnowTapState>({ count: 0, lastTapAt: 0 });

  useEffect(() => {
    const onSnowToggle = (ev: Event) => {
      const customEv = ev as CustomEvent<{ enabled?: boolean }>;
      if (typeof customEv.detail?.enabled === 'boolean') {
        setSnowEnabled(customEv.detail.enabled);
      } else {
        setSnowEnabled(localStorage.getItem(SNOW_STORAGE_KEY) !== 'false');
      }
    };
    window.addEventListener('toggle-snow', onSnowToggle);
    return () => window.removeEventListener('toggle-snow', onSnowToggle);
  }, []);

  const handleLogoTap = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    const { nextState, triggered } = registerLogoTap(tapStateRef.current, Date.now());
    tapStateRef.current = nextState;

    if (triggered) {
      handleHoldEnd();
      const currentlyEnabled = localStorage.getItem(SNOW_STORAGE_KEY) !== 'false';
      const nextEnabled = computeNextSnowEnabled(currentlyEnabled);
      localStorage.setItem(SNOW_STORAGE_KEY, String(nextEnabled));
      window.dispatchEvent(new CustomEvent('toggle-snow', { detail: { enabled: nextEnabled } }));
      triggerHaptic('heavy');
      toast.success(nextEnabled ? 'Snowfall mode enabled!' : 'Snowfall mode disabled.');
      return;
    }

    handleHoldStart();
  };

  const CREDITS_DATA = [
    { type: "special_thanks", name: "GOD" },
    { type: "special_thanks", name: "WALT DISNEY" },
    { type: "special_thanks", name: "PIXAR" },
    { type: "special_thanks", name: "DREAMWORKS" },
    { type: "special_thanks", name: "ELECTRONIC ARTS" },
    { type: "special_thanks", name: "ROCKSTAR GAMES" },
    { type: "special_thanks", name: "KONAMI" },
    { type: "special_thanks", name: "APPLE INC." },
    { type: "special_thanks", name: "MICROSOFT CORP." },
    { type: "special_thanks", name: "GOOGLE LLC" },
    { type: "special_thanks_plural", name: "OTHER COMPANIES & HUMANS" },
    { type: "dedication", name: "For making the world a more beautiful place." }
  ];

  // Start 7-second press and hold timer on logo
  const handleHoldStart = () => {
    // In light mode, do not show or trigger credits at all ("و توی لایت مود اصلا نمایش نمیدیم")
    const isLightMode = document.documentElement.classList.contains('light');
    if (isLightMode) return;

    triggerHaptic('light');
    setIsHoldingLogo(true);

    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
    }

    // 7 seconds (7000ms) hold required
    holdTimerRef.current = setTimeout(() => {
      triggerHaptic('heavy');
      setShowEasterEggCredits(true);
      setIsHoldingLogo(false);
    }, 7000);
  };

  // Cancel hold timer when pointer/finger is released
  const handleHoldEnd = () => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    setIsHoldingLogo(false);
  };

  const handleLogoDoubleClick = () => {
    handleHoldEnd();
    triggerHaptic('heavy');
  };

  useEffect(() => {
    const isLightMode = document.documentElement.classList.contains('light');
    if (isLightMode && showEasterEggCredits) {
      setShowEasterEggCredits(false);
      return;
    }

    if (showEasterEggCredits) {
      setCreditsPhase('scrolling');
      
      // Phase 1 (Scrolling): transition to stationary dedication after 13 seconds
      const phaseTimer = setTimeout(() => {
        setCreditsPhase('dedication');
      }, 13000);

      // Phase 2 (Dedication): Auto close and return to homepage exactly 4.5 seconds later (total 17.5 seconds)
      const closeTimer = setTimeout(() => {
        setShowEasterEggCredits(false);
      }, 17500);

      return () => {
        clearTimeout(phaseTimer);
        clearTimeout(closeTimer);
      };
    }
  }, [showEasterEggCredits]);

  const handleConnect = () => {
    tonConnectUI.openModal();
  };

  const isLightMode = typeof document !== 'undefined' && document.documentElement.classList.contains('light');

  return (
    <div className="flex flex-col justify-between items-center w-full max-w-md mx-auto h-full overflow-hidden px-6 pt-4 sm:pt-8 pb-2 sm:pb-4 relative text-white select-none">
      
      {/* Main Core Centered Branding Column */}
      <div className="flex-1 flex flex-col items-center justify-center text-center w-full max-w-xs space-y-4 sm:space-y-6 z-10">
        
        {/* Uploaded Crown-D Logo with 7-second hold detection */}
        <motion.div 
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: isHoldingLogo ? 1.08 : 1 }}
          transition={{ duration: 0.3 }}
          onPointerDown={handleLogoTap}
          onPointerUp={handleHoldEnd}
          onPointerLeave={handleHoldEnd}
          onPointerCancel={handleHoldEnd}
          onDoubleClick={handleLogoDoubleClick}
          className={`cursor-pointer select-none transition-transform relative ${
            isHoldingLogo ? 'scale-105' : 'active:scale-95'
          }`}
        >
          <div className="inline-flex items-end justify-center gap-2">
            <div className="relative inline-block w-28 h-40 sm:w-32 sm:h-44">
              <DreamLogo className="w-full h-full" />
              {snowEnabled && (
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 560.68 792"
                  preserveAspectRatio="xMidYMid meet"
                  className="absolute inset-0 w-full h-full pointer-events-none select-none"
                  aria-hidden="true"
                >
                  {/* Sculpted snow cap resting on top of the "d" Santa hat crown */}
                  <path
                    fill="#ffffff"
                    d="M276,84 C296,42 338,14 396,8 C448,3 494,24 522,64 C532,78 538,94 541,110 C526,96 510,82 488,75 C466,68 450,78 430,66 C410,54 392,46 368,54 C346,61 334,74 316,74 C300,74 288,80 276,84 Z"
                  />
                  {/* Subtle icy lower lip for crisp separation on the red hat */}
                  <path
                    fill="#dcecf8"
                    opacity="0.85"
                    d="M280,82 C292,78 304,72 318,73 C336,74 348,60 368,54 C392,46 410,54 430,66 C450,78 466,68 488,75 C508,82 524,95 538,108 C539,113 540,117 539,120 C524,104 506,90 486,84 C466,77 449,86 428,74 C409,63 391,56 370,63 C350,69 336,83 317,82 C303,81 290,85 280,82 Z"
                  />
                  {/* Soft snow dusting on the pom-pom */}
                  <path
                    fill="#ffffff"
                    d="M518,164 C525,154 542,152 552,162 C557,167 559,173 558,179 C551,172 542,168 532,168 C526,168 522,166 518,164 Z"
                  />
                </svg>
              )}
            </div>
            <img
              src={DREAM_TREE_ICON_PATH}
              alt=""
              className="w-16 h-16 sm:w-20 sm:h-20 object-contain shrink-0 select-none mb-2"
              draggable={false}
            />
          </div>
          {isHoldingLogo && (
            <motion.div 
              initial={{ scale: 0.8, opacity: 0 }}
              animate={{ scale: 1.2, opacity: 0.35 }}
              transition={{ repeat: Infinity, duration: 1, repeatType: "reverse" }}
              className="absolute inset-0 rounded-full bg-[#ef8a8a]/20 blur-xl pointer-events-none"
            />
          )}
        </motion.div>

        {/* Title Block without gold star */}
        <div className="space-y-1 text-center relative w-full">
          <motion.h1 
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
            className="text-[34px] sm:text-[38px] font-black tracking-tight leading-none uppercase text-white flex items-center justify-center"
          >
            DREAM ARENA
          </motion.h1>
          
          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.2 }}
            className="text-[12px] font-black text-white tracking-[0.05em] uppercase text-center mt-1 inline-flex items-center justify-center gap-1.5"
          >
            <span>MERRY CHRISTMAS</span>
            <img
              src={CHRISTMAS_STOCKING_ICON_PATH}
              alt=""
              className="w-5 h-5 object-contain shrink-0 select-none"
              draggable={false}
            />
          </motion.p>
        </div>
      </div>

      {/* Interactive Action Button placed elegantly at the lower section */}
      <div className="w-full max-w-xs z-10 pb-4">
        <motion.div 
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.3 }}
          className="w-full"
        >
          {address ? (
            <div className="w-full">
              <Link 
                to="/games" 
                onClick={() => triggerHaptic('light')}
                data-snow-rim="pill"
                className="w-full py-4.5 bg-[#0d0d0d] text-white font-black text-xs uppercase tracking-[0.2em] rounded-full flex items-center justify-center gap-2.5 hover:bg-[#171717] transition-colors duration-200 cursor-pointer border border-white/10"
              >
                <ArenaTreeIcon className="w-5 h-5 text-white shrink-0" />
                ENTER THE ARENA
              </Link>
            </div>
          ) : (
            <ConnectWalletButton onClick={handleConnect} />
          )}
        </motion.div>
      </div>

      {/* EASTER EGG CINEMATIC CREDITS OVERLAY - DISABLED IN LIGHT MODE */}
      <AnimatePresence>
        {showEasterEggCredits && !isLightMode && (
          <motion.div
            key="easter-egg-credits"
            initial={{ opacity: 0, scale: 0.98, filter: "blur(10px)" }}
            animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
            exit={{ opacity: 0, scale: 1.05, filter: "blur(15px)" }}
            transition={{ 
              duration: 0.8, 
              ease: [0.22, 1, 0.36, 1] 
            }}
            onClick={() => {
              triggerHaptic('medium');
              setShowEasterEggCredits(false);
            }}
            className="fixed inset-0 bg-[#080808] z-[100] flex flex-col items-center justify-center overflow-hidden cursor-pointer"
          >
            {/* Header and Footer of credits matched to main body color (#080808) */}
            <div className="fixed top-0 left-0 w-full h-10 bg-[#080808] border-b border-white/[0.04] z-20 pointer-events-none" />
            <div className="fixed bottom-0 left-0 w-full h-10 bg-[#080808] border-t border-white/[0.04] z-20 pointer-events-none" />

            {/* Cinematic background gradient light */}
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(24,24,28,0.75)_0%,rgba(8,8,8,1)_100%)] pointer-events-none" />
            
            {/* Central breathing cinematic lens glow */}
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none select-none">
              <div className="w-[300px] h-[300px] rounded-full bg-[#ef8a8a]/[0.025] blur-[120px] ambient-cinema-glow" />
            </div>

            {/* Soft background ambient sparks layout */}
            <div 
              className="absolute inset-0 opacity-[0.03] pointer-events-none" 
              style={{ 
                backgroundImage: `radial-gradient(circle at 1px 1px, white 1px, transparent 0)`,
                backgroundSize: '24px 24px'
              }} 
            />

            {/* Embedded styles for beautiful cinematic credits scroll and ambient breathe */}
            <style dangerouslySetInnerHTML={{ __html: `
              @keyframes movieCreditsScroll {
                0% { transform: translateY(85vh); }
                100% { transform: translateY(-72%); }
              }
              @keyframes pulseCinemaGlow {
                0%, 100% { opacity: 0.15; transform: scale(1); }
                50% { opacity: 0.35; transform: scale(1.15); }
              }
              .movie-credits-scroller {
                animation: movieCreditsScroll 13s linear forwards;
              }
              .ambient-cinema-glow {
                animation: pulseCinemaGlow 6s ease-in-out infinite;
              }
            ` }} />

            {/* Phased Credits Sequence */}
            <div className="absolute inset-0 overflow-hidden flex flex-col items-center justify-center pointer-events-none select-none">
              <AnimatePresence mode="wait">
                {creditsPhase === 'scrolling' && (
                  <motion.div
                    key="scrolling-credits"
                    initial={{ opacity: 1 }}
                    exit={{ opacity: 0, filter: "blur(12px)", scale: 0.95 }}
                    transition={{ duration: 0.8, ease: "easeOut" }}
                    className="absolute inset-0 overflow-hidden flex flex-col items-center justify-start pointer-events-none select-none"
                  >
                    <div className="movie-credits-scroller w-full max-w-lg px-6 flex flex-col items-center gap-12 pb-40">
                      {/* Top spacer */}
                      <div className="h-28" />

                      {/* Centered Movie Credits Layout */}
                      <div className="flex flex-col items-center gap-9 w-full text-center">
                        {CREDITS_DATA.filter(item => item.type !== "dedication").map((item, index) => (
                          <div key={index} className="flex flex-col items-center gap-1">
                            <span className="text-[9px] uppercase font-mono tracking-[0.35em] text-white/35">
                              special thanks to
                            </span>
                            <span className="text-lg sm:text-xl font-normal tracking-[0.16em] text-white/95 uppercase font-sans">
                              {item.name}
                            </span>
                          </div>
                        ))}
                      </div>

                      <div className="h-40" />
                    </div>
                  </motion.div>
                )}

                {creditsPhase === 'dedication' && (
                  <motion.div
                    key="dedication-card"
                    initial={{ opacity: 0, scale: 0.95, filter: "blur(10px)" }}
                    animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
                    exit={{ opacity: 0, scale: 1.05, filter: "blur(15px)" }}
                    transition={{ duration: 1.2, ease: [0.16, 1, 0.3, 1] }}
                    className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center select-none pointer-events-none"
                  >
                    <div className="flex flex-col items-center gap-6 max-w-xs sm:max-w-md">
                      {/* Elegant thin line divider with an accent diamond */}
                      <div className="flex items-center justify-center gap-4 w-full">
                        <div className="h-[1px] w-16 bg-gradient-to-r from-transparent to-white/30" />
                        <span className="text-xs text-[#ef8a8a]">✦</span>
                        <div className="h-[1px] w-16 bg-gradient-to-l from-transparent to-white/30" />
                      </div>
                      
                      {/* Dedicated typographic container */}
                      <div className="text-center px-4 py-2">
                        <p className="text-[13px] sm:text-[15px] font-sans font-extrabold tracking-[0.3em] text-white leading-relaxed uppercase select-none">
                          For making the world a more beautiful place.
                        </p>
                      </div>
                      
                      <div className="flex items-center justify-center gap-4 w-full">
                        <div className="h-[1px] w-12 bg-gradient-to-r from-transparent to-white/20" />
                        <span className="text-[10px] text-white/40">✦</span>
                        <div className="h-[1px] w-12 bg-gradient-to-l from-transparent to-white/20" />
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

    </div>
  );
}
