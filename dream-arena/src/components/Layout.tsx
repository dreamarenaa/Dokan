import React from 'react';
import { Outlet, NavLink, useLocation } from 'react-router-dom';
import { Home, Zap, Trophy, History, LogIn, User, Swords, Users, Menu, X, HelpCircle, Headphones } from 'lucide-react';
import { TonConnectButton, useTonAddress, useTonConnectUI } from '@tonconnect/ui-react';
import { motion, AnimatePresence } from 'motion/react';
import { useSupabase } from '../contexts/SupabaseContext';
import { triggerHapticSelection } from '../lib/haptic';

const navItems = [
  { path: '/', icon: Home, label: 'Homepage' },
  { path: '/friends', icon: Users, label: 'Friends' },
  { path: '/games', icon: Swords, label: 'Games' },
  { path: '/activity', icon: History, label: 'Activity' },
  { path: '/profile', icon: User, label: 'Profile' },
];

export default function Layout() {
  const location = useLocation();
  const isGames = location.pathname === '/games';
  const { address } = useSupabase();
  const [tonConnectUI] = useTonConnectUI();
  const scrollContainerRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
  }, [location.pathname]);

  const showConnectionGuard = location.pathname !== '/' && !address;

  const isPractice = location.pathname === '/math-practice';
  const isDuel = location.pathname === '/math-duel' || location.pathname === '/math-premium';
  const isGameActive = isPractice || isDuel;

  if (showConnectionGuard) {
    return (
      <div className="flex h-[100dvh] bg-[#080808] text-white overflow-hidden font-sans">
        <main className="flex-1 flex flex-col min-w-0 relative justify-center items-center p-6 pt-0 pb-[80px]">
          {/* Centered glowing card design */}
          <motion.div 
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.5, ease: "easeOut" }}
            className="w-full max-w-sm rounded-[32px] p-[1.5px] bg-gradient-to-b from-[#ccff66]/20 via-white/5 to-transparent relative z-10 overflow-hidden"
          >
            <div className="bg-[#121215] rounded-[31.5px] p-8 pb-10 flex flex-col items-center text-center relative overflow-hidden border border-white/[0.02]">
              {/* Radial gradient background accent */}
              <div className="absolute -top-24 w-56 h-56 bg-gradient-to-b from-[#ccff66]/10 to-transparent blur-3xl rounded-full" />
              
              {/* Premium Swords Icon */}
              <div className="w-16 h-16 rounded-2xl bg-[#ccff66]/5 border border-[#ccff66]/15 flex items-center justify-center mb-6 shadow-inner relative z-10">
                <Swords className="w-8 h-8 text-[#ccff66] animate-pulse" strokeWidth={2} />
              </div>

              {/* Title Line 1 */}
              <h1 className="text-[26px] font-black tracking-wider leading-none text-white text-center uppercase relative z-10">
                ARENA ACCESS
              </h1>
              {/* Title Line 2 */}
              <h1 className="text-[12px] font-black tracking-[0.3em] leading-none text-[#ccff66] text-center uppercase mt-3 mb-6 relative z-10">
                RESTRICTED AREA
              </h1>
              
              {/* Description lines */}
              <p className="text-xs text-white/50 font-medium leading-relaxed max-w-[260px] mb-8 relative z-10">
                Connect your secure TON or Gram wallet to unlock the competitive gaming lobby and start tracking your match earnings.
              </p>

              {/* Custom Pill Connect Button */}
              <button
                onClick={() => {
                  triggerHapticSelection();
                  tonConnectUI.openModal();
                }}
                className="w-full max-w-[240px] bg-[#ccff66] text-black font-black text-[11px] uppercase tracking-[0.25em] py-4.5 rounded-full hover:brightness-110 active:scale-95 transition-all shadow-[0_8px_30px_rgba(204,255,102,0.15)] cursor-pointer relative z-10"
              >
                Connect Wallet
              </button>
            </div>
          </motion.div>

          {/* Bottom Navigation */}
          <nav 
            style={{ borderTop: '1px solid rgb(255 255 255 / 6%)' }}
            className="fixed bottom-0 left-0 right-0 bg-[#080808]/95 backdrop-blur-xl px-4 pt-4 pb-[calc(env(safe-area-inset-bottom)+16px)] flex items-center justify-around z-50"
          >
            {navItems.map((item) => {
              const isActive = location.pathname === item.path || (item.path === '/profile' && (location.pathname === '/profile' || location.pathname === '/support' || location.pathname === '/platform-stats' || location.pathname === '/dashboard'));
              return (
                <NavLink
                  key={item.path}
                  to={item.path}
                  onClick={() => triggerHapticSelection()}
                  className={`
                    flex flex-col items-center transition-all duration-300 relative p-2
                    ${isActive ? 'text-white scale-125' : 'text-white'}
                  `}
                >
                  <item.icon className="w-7 h-7 text-white" />
                  {isActive && (
                    <motion.div 
                      layoutId="activeNavMobile"
                      className="absolute -top-4 w-10 h-1 bg-white rounded-full"
                    />
                  )}
                </NavLink>
              );
            })}
          </nav>
        </main>
      </div>
    );
  }

  if (isGameActive) {
    return (
      <div className="flex h-[100dvh] bg-[#080808] text-white overflow-hidden font-sans">
        <main className="flex-1 flex flex-col min-w-0 relative overflow-hidden">
          <Outlet />
        </main>
      </div>
    );
  }

  const isHome = location.pathname === '/';

  return (
    <div className="flex h-[100dvh] bg-[#080808] text-white overflow-hidden font-sans">
      {/* Main Content Area */}
      <main className="flex-1 flex flex-col min-w-0 relative overflow-hidden">
        {/* Scrollable Content */}
        <div ref={scrollContainerRef} className={`flex-1 flex flex-col ${isHome ? 'overflow-hidden' : 'overflow-y-auto'} custom-scrollbar relative pb-[calc(env(safe-area-inset-bottom)+96px)]`}>
          <div className={`${isHome ? 'flex-1 flex flex-col items-center justify-center p-0 w-full' : 'w-full max-w-6xl mx-auto pt-[calc(env(safe-area-inset-top)+18px)] p-4 sm:p-6 lg:p-8 pb-10'}`}>
            <Outlet />
          </div>
        </div>

        {/* Bottom Navigation (Always Visible Now) */}
        <nav 
          style={{ borderTop: '1px solid rgb(255 255 255 / 6%)' }}
          className="fixed bottom-0 left-0 right-0 bg-[#080808]/90 backdrop-blur-xl px-4 pt-4 pb-[calc(env(safe-area-inset-bottom)+16px)] flex items-center justify-around z-50"
        >
          {navItems.map((item) => {
            const isActive = location.pathname === item.path || (item.path === '/profile' && (location.pathname === '/profile' || location.pathname === '/support' || location.pathname === '/platform-stats' || location.pathname === '/dashboard'));
            return (
              <NavLink
                key={item.path}
                to={item.path}
                onClick={() => triggerHapticSelection()}
                className={`
                  flex flex-col items-center transition-all duration-300 relative p-2
                  ${isActive ? 'text-white scale-125' : 'text-white'}
                `}
              >
                <item.icon className="w-7 h-7 text-white" />
                {isActive && (
                  <motion.div 
                    layoutId="activeNavMobile"
                    className="absolute -top-4 w-10 h-1 bg-white rounded-full"
                  />
                )}
              </NavLink>
            );
          })}
        </nav>
      </main>
    </div>
  );
}
