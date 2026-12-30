import React from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Home, Zap, Trophy, History, LogIn, User, Users, Menu, X, HelpCircle, Headphones } from 'lucide-react';
import { TonConnectButton, useTonAddress, useTonConnectUI } from '@tonconnect/ui-react';
import { motion, AnimatePresence } from 'motion/react';
import { useSupabase } from '../contexts/SupabaseContext';
import { triggerHapticSelection } from '../lib/haptic';
import Snowfall from './Snowfall';
import SnowRimOverlay from './SnowRimOverlay';
import ArenaTreeIcon from './ArenaTreeIcon';
import {
  NavHomeIcon,
  NavFriendsIcon,
  NavActivityIcon,
  NavProfileIcon,
} from './NavChristmasIcons';
import { SNOW_STORAGE_KEY, computeNextSnowEnabled } from '../lib/snowToggle';
import ConnectWalletButton from './ConnectWalletButton';

const navItems = [
  { path: '/', icon: NavHomeIcon, label: 'Homepage' },
  { path: '/friends', icon: NavFriendsIcon, label: 'Friends' },
  { path: '/games', icon: ArenaTreeIcon, label: 'Games' },
  { path: '/activity', icon: NavActivityIcon, label: 'Activity' },
  { path: '/profile', icon: NavProfileIcon, label: 'Profile' },
];

export default function Layout() {
  const location = useLocation();
  const navigate = useNavigate();
  const isGames = location.pathname === '/games';
  const { address } = useSupabase();
  const [tonConnectUI] = useTonConnectUI();
  const scrollContainerRef = React.useRef<HTMLDivElement>(null);

  const [snowEnabled, setSnowEnabled] = React.useState<boolean>(() => {
    return localStorage.getItem(SNOW_STORAGE_KEY) !== 'false';
  });

  React.useEffect(() => {
    const handleToggle = (ev: Event) => {
      const customEv = ev as CustomEvent<{ enabled?: boolean }>;
      if (typeof customEv.detail?.enabled === 'boolean') {
        const next = customEv.detail.enabled;
        localStorage.setItem(SNOW_STORAGE_KEY, String(next));
        setSnowEnabled(next);
      } else {
        setSnowEnabled((prev) => {
          const next = computeNextSnowEnabled(prev);
          localStorage.setItem(SNOW_STORAGE_KEY, String(next));
          return next;
        });
      }
    };
    window.addEventListener('toggle-snow', handleToggle);
    return () => window.removeEventListener('toggle-snow', handleToggle);
  }, []);

  React.useEffect(() => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
  }, [location.pathname]);

  const showConnectionGuard = location.pathname !== '/' && !address;

  const isPractice =
    location.pathname === '/math-practice' || location.pathname === '/cup-and-boo-practice';
  const isDuel = location.pathname === '/math-duel' || location.pathname === '/math-premium';
  const isGameActive = isPractice || isDuel;

  if (showConnectionGuard) {
    return (
      <div className="flex h-[var(--app-vh,100dvh)] bg-[#080808] text-white overflow-hidden font-sans relative">
        <SnowRimOverlay enabled={snowEnabled} />
        <Snowfall enabled={snowEnabled} />
        <main className="flex-1 flex flex-col min-w-0 relative justify-center items-center p-6 pt-[calc(var(--app-safe-top,0px)+12px)] pb-[calc(var(--app-safe-bottom,0px)+80px)]">
          {/* Centered glowing card design */}
          <motion.div 
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.5, ease: "easeOut" }}
            className="w-full max-w-sm rounded-[32px] p-[1.5px] bg-gradient-to-b from-[#ef8a8a]/25 via-white/5 to-transparent relative z-10 overflow-hidden"
          >
            <div className="bg-[#121215] rounded-[31.5px] p-8 pb-10 flex flex-col items-center text-center relative overflow-hidden border border-white/[0.06]">
              {/* Subtle ambient pastel glow */}
              <div className="absolute -top-24 w-56 h-56 bg-gradient-to-b from-[#ef8a8a]/10 to-transparent blur-3xl rounded-full" />
              
              {/* Festive Arena Tree Icon */}
              <div
                data-snow-rim="box"
                className="w-16 h-16 rounded-2xl bg-[#ef8a8a]/10 border border-[#ef8a8a]/25 flex items-center justify-center mb-6 relative z-10"
              >
                <ArenaTreeIcon className="w-9 h-11 text-white" />
              </div>

              {/* Title Line 1 */}
              <h1 className="text-[26px] font-black tracking-wider leading-none text-white text-center uppercase relative z-10">
                ARENA ACCESS
              </h1>
              {/* Title Line 2 */}
              <h1 className="text-[12px] font-black tracking-[0.3em] leading-none text-[#ef8a8a] text-center uppercase mt-3 mb-6 relative z-10">
                RESTRICTED AREA
              </h1>
              
              {/* Description lines */}
              <p className="text-xs text-white/50 font-medium leading-relaxed max-w-[260px] mb-8 relative z-10">
                Connect your secure TON or GRAM wallet to unlock the competitive gaming lobby and start tracking your match earnings.
              </p>

              {/* Unified White Starry Connect Wallet Button */}
              <ConnectWalletButton
                onClick={() => tonConnectUI.openModal()}
                className="max-w-[260px]"
              />
            </div>
          </motion.div>

          {/* Bottom Navigation */}
          <nav 
            style={{ borderTop: '1px solid rgb(255 255 255 / 6%)' }}
            className="fixed bottom-0 left-0 right-0 bg-[#080808]/95 backdrop-blur-xl px-4 pt-4 pb-[calc(var(--app-safe-bottom,0px)+16px)] flex items-center justify-around z-50"
          >
            {navItems.map((item) => {
              const isActive = location.pathname === item.path || (item.path === '/profile' && (location.pathname === '/profile' || location.pathname === '/support' || location.pathname === '/platform-stats' || location.pathname === '/dashboard'));
              return (
                <button
                  key={item.path}
                  type="button"
                  aria-label={item.label}
                  onClick={() => {
                    triggerHapticSelection();
                    navigate(item.path);
                  }}
                  className={`
                    flex flex-col items-center transition-all duration-300 relative p-2 bg-transparent border-0 cursor-pointer
                    ${isActive ? 'text-white scale-125' : 'text-white'}
                  `}
                >
                  <item.icon className={item.path === '/games' ? 'w-7 h-8 text-white' : 'w-7 h-7 text-white'} />
                </button>
              );
            })}
          </nav>
        </main>
      </div>
    );
  }

  if (isGameActive) {
    return (
      <div className="flex h-[var(--app-vh,100dvh)] bg-[#080808] text-white overflow-hidden font-sans">
        <main className="flex-1 flex flex-col min-w-0 relative overflow-y-auto pt-[calc(var(--app-safe-top,0px)+6px)] pb-[calc(var(--app-safe-bottom,0px)+8px)]">
          <Outlet />
        </main>
      </div>
    );
  }

  const isHome = location.pathname === '/';

  return (
    <div className="flex h-[var(--app-vh,100dvh)] bg-[#080808] text-white overflow-hidden font-sans relative">
      <SnowRimOverlay enabled={snowEnabled} />
      <Snowfall enabled={snowEnabled} />
      {/* Main Content Area */}
      <main className="flex-1 flex flex-col min-w-0 relative overflow-hidden">
        {/* Scrollable Content */}
        <div ref={scrollContainerRef} className={`flex-1 flex flex-col ${isHome ? 'overflow-hidden' : 'overflow-y-auto'} custom-scrollbar relative pb-[calc(var(--app-safe-bottom,0px)+96px)]`}>
          <div className={`${isHome ? 'flex-1 flex flex-col items-center justify-center p-0 pt-[var(--app-safe-top,0px)] w-full' : 'w-full max-w-6xl mx-auto pt-[calc(var(--app-safe-top,0px)+18px)] p-4 sm:p-6 lg:p-8 pb-10'}`}>
            <Outlet />
          </div>
        </div>

        {/* Bottom Navigation */}
        <nav 
          style={{ borderTop: '1px solid rgb(255 255 255 / 6%)' }}
          className="fixed bottom-0 left-0 right-0 bg-[#080808]/90 backdrop-blur-xl px-4 pt-4 pb-[calc(var(--app-safe-bottom,0px)+16px)] flex items-center justify-around z-50"
        >
          {navItems.map((item) => {
            const isActive = location.pathname === item.path || (item.path === '/profile' && (location.pathname === '/profile' || location.pathname === '/support' || location.pathname === '/platform-stats' || location.pathname === '/dashboard'));
            return (
              <button
                key={item.path}
                type="button"
                aria-label={item.label}
                onClick={() => {
                  triggerHapticSelection();
                  navigate(item.path);
                }}
                className={`
                  flex flex-col items-center transition-all duration-300 relative p-2 bg-transparent border-0 cursor-pointer
                  ${isActive ? 'text-white scale-125' : 'text-white'}
                `}
              >
                <item.icon className={item.path === '/games' ? 'w-7 h-8 text-white' : 'w-7 h-7 text-white'} />
              </button>
            );
          })}
        </nav>
      </main>
    </div>
  );
}
