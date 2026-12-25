import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Swords } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useSupabase } from '../contexts/SupabaseContext';
import { useTonConnectUI } from '@tonconnect/ui-react';
import { triggerHaptic } from '../lib/haptic';

// Custom crisp SVGs for high-fidelity vector stars & sparkles matching the screenshots
const SparkleIcon = ({ className = "w-4 h-4 text-[#ccff66]" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
    <path d="M12,2 L14.8,9.2 L22,12 L14.8,14.8 L12,22 L9.2,14.8 L2,12 L9.2,9.2 Z" />
  </svg>
);

// High-fidelity rendering of the uploaded "d" + crown logo
const DreamLogo = () => (
  <svg viewBox="0 0 167.68 263.39" className="w-20 h-32 sm:w-24 sm:h-36 text-white fill-current" xmlns="http://www.w3.org/2000/svg">
    <path d="M107.11,2c-6.1,3.7-6.1,3.6-8.8,44-1.4,20.6-2.5,40-2.5,43.2s-.5,6-1.2,6.4-5.5.7-10.8.5c-16.5-.4-31.6,3.9-45.5,13C2.61,132.4-10.29,179.5,8.81,217c10.8,21.2,31,37.8,53.2,43.5,45.3,11.8,89.6-13.5,103.2-59,2-6.8,2.1-9.1,2.4-89.5.2-59.5,0-83.6-.8-86.5-1.7-5.8-5.8-11.3-10.4-14-3.9-2.2-39.3-11.5-44-11.5-1.1,0-3.5.9-5.3,2ZM87.71,134.9c1.1,1.5,4,7,6.4,12.2,9.5,20.4,10.9,22.9,12.9,24,1.9,1,2.9.4,9.3-6.5,7.3-7.9,9.2-8.8,12-5.9,1.9,1.9,1.7,6.8-1.5,34.4-2.1,17.8-4.2,23.6-9.6,27-4.8,2.9-20.7,4.3-42.3,3.5-29.5-1-31.1-2.7-34.6-37.6-2.1-20.5-2-26.7.4-28,2.9-1.5,4.3-.6,11.1,7.1,6.1,6.8,7.3,7.6,9.8,6.1.7-.5,4.8-8.5,9.2-17.8,10.2-21.8,12.7-24.5,16.9-18.5Z" />
  </svg>
);

export default function Homepage() {
  const { address } = useSupabase();
  const [tonConnectUI] = useTonConnectUI();

  // Easter Egg states
  const [showEasterEggCredits, setShowEasterEggCredits] = useState<boolean>(false);
  const [creditsPhase, setCreditsPhase] = useState<'scrolling' | 'dedication'>('scrolling');
  const [isHoldingLogo, setIsHoldingLogo] = useState<boolean>(false);
  const holdTimerRef = useRef<NodeJS.Timeout | null>(null);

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
    const isLight = document.documentElement.classList.toggle('light');
    localStorage.setItem('theme', isLight ? 'light' : 'dark');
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
          onPointerDown={handleHoldStart}
          onPointerUp={handleHoldEnd}
          onPointerLeave={handleHoldEnd}
          onPointerCancel={handleHoldEnd}
          onDoubleClick={handleLogoDoubleClick}
          className={`filter drop-shadow-[0_4px_12px_rgba(255,255,255,0.05)] cursor-pointer select-none transition-transform relative ${
            isHoldingLogo ? 'scale-105' : 'active:scale-95'
          }`}
        >
          <DreamLogo />
          {isHoldingLogo && (
            <motion.div 
              initial={{ scale: 0.8, opacity: 0 }}
              animate={{ scale: 1.2, opacity: 0.4 }}
              transition={{ repeat: Infinity, duration: 1, repeatType: "reverse" }}
              className="absolute inset-0 rounded-full bg-[#ccff66]/20 blur-xl pointer-events-none"
            />
          )}
        </motion.div>

        {/* Title Block without gold star */}
        <div className="space-y-1 text-center relative w-full">
          <motion.h1 
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
            className="text-[34px] sm:text-[38px] font-black tracking-tight leading-none uppercase italic text-white flex items-center justify-center"
          >
            DREAM ARENA
          </motion.h1>
          
          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.2 }}
            className="text-[12px] font-black text-white tracking-[0.05em] uppercase text-center mt-1"
          >
            EARN MONEY EVERY DAY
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
            <motion.div
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.95 }}
              transition={{ type: "spring", stiffness: 350, damping: 22 }}
              className="w-full"
            >
              <Link 
                to="/games" 
                onClick={() => triggerHaptic('medium')}
                className="w-full py-4.5 bg-white text-black font-black text-xs uppercase tracking-[0.2em] rounded-full flex items-center justify-center gap-2 shadow-[0_6px_25px_rgba(255,255,255,0.08)] hover:bg-neutral-100 transition-colors duration-200 cursor-pointer border border-black"
              >
                <Swords className="w-4 h-4 fill-current text-black" />
                ENTER THE ARENA
              </Link>
            </motion.div>
          ) : (
            <button 
              onClick={() => {
                triggerHaptic('medium');
                handleConnect();
              }}
              className="w-full py-5 bg-white text-black font-black text-xs uppercase tracking-[0.2em] rounded-full flex items-center justify-center gap-2 shadow-[0_6px_25px_rgba(255,255,255,0.08)] hover:bg-white/90 active:scale-95 transition-all cursor-pointer border border-black relative"
            >
              {/* Sparkle icon embedded inside the button matching mockup crop */}
              <SparkleIcon className="w-3.5 h-3.5 text-black/40 absolute left-6 animate-pulse" />
              Connect TON Wallet
            </button>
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
              <div className="w-[300px] h-[300px] rounded-full bg-[#ccff66]/[0.025] blur-[120px] ambient-cinema-glow" />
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
                        <span className="text-xs text-[#ccff66]">✦</span>
                        <div className="h-[1px] w-16 bg-gradient-to-l from-transparent to-white/30" />
                      </div>
                      
                      {/* Dedicated typographic container */}
                      <div className="text-center px-4 py-2">
                        <p className="text-[13px] sm:text-[15px] font-sans font-extrabold tracking-[0.3em] text-white leading-relaxed uppercase select-none drop-shadow-[0_4px_20px_rgba(255,255,255,0.4)]">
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
