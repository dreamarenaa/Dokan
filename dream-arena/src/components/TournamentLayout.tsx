import React from 'react';
import { ArenaAppearance } from './ArenaAppearance';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, History, Trophy, Wallet, Wifi, WifiOff } from 'lucide-react';
import { DreamCrownLogo, PastelSnowfall } from './ChristmasDecor';
import { useChristmasDemo } from '../contexts/ChristmasDemoContext';

const PRIMARY_TABS = [
  { to: '/', label: 'Tournaments', icon: Trophy },
  { to: '/history', label: 'History', icon: History },
  { to: '/wallet', label: 'Wallet', icon: Wallet },
] as const;

export default function TournamentLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const isRules = location.pathname.startsWith("/rules/");
  const { isOfflineSimulated, setOfflineSimulated } = useChristmasDemo();

  const isGameScreen = location.pathname.endsWith('/play');

  const isTabActive = (path: string) => {
    if (path === '/') {
      return location.pathname === '/' || location.pathname.startsWith('/tournaments');
    }
    if (path === '/wallet') {
      return (
        location.pathname === '/wallet' ||
        location.pathname === '/referral' ||
        location.pathname === '/admin'
      );
    }
    return location.pathname === path;
  };

  return (
    <div className="min-h-[100dvh] flex flex-col relative text-[#2B2438]">
      <PastelSnowfall />

      {/* Compact Sticky Top Bar — Single row, clean typography */}
      <header className="arena-header sticky top-0 z-30 backdrop-blur-md bg-[#FFFCF8]/85 border-b border-[#2B2438]/[0.07] pt-safe">
        <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          {isRules && <button type="button" aria-label="Back" onClick={()=>navigate("/")} className="p-2 rounded-xl"><ArrowLeft size={20}/></button>}
          <NavLink
            to="/"
            className="flex items-center gap-2.5 shrink-0 whitespace-nowrap group"
            aria-label="Dream Arena Tournaments Home"
          >
            <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#FFC9DE] via-[#DCD1FF] to-[#C5E5FF] flex items-center justify-center text-[#2B2438] shadow-sm">
              <DreamCrownLogo className="w-4 h-5" />
            </span>
            <span className="font-display font-bold text-lg tracking-tight text-[#2B2438]">
              Dream Arena
            </span>
          </NavLink>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <span className="hidden sm:inline text-xs font-semibold text-[#5E5470] whitespace-nowrap">
              Christmas Arena
            </span>
            <ArenaAppearance />
            <button
              type="button"
              onClick={() => setOfflineSimulated(!isOfflineSimulated)}
              className={`min-h-[36px] px-3 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                isOfflineSimulated
                  ? 'bg-[#FFD6BB]/65 border-[#E29A6A]/45 text-[#8A3B12]'
                  : 'bg-[#C5F1DD]/65 border-[#4BA880]/30 text-[#196346]'
              }`}
              title="Toggle simulated offline state to test offline-first game submission"
            >
              {isOfflineSimulated ? (
                <WifiOff className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Wifi className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{isOfflineSimulated ? 'Offline Demo' : 'Online Demo'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Responsive Content Canvas */}
      <main
        className={`relative z-10 flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 ${
          isGameScreen ? 'py-4 pb-8' : 'py-5 sm:py-7 pb-24 sm:pb-28'
        }`}
      >
        <Outlet />
      </main>

      {/* Strictly 3-Tab Fixed Bottom Navigation Bar (hidden only during active PEEKABOO gameplay) */}
      {!isGameScreen && !isRules && (
        <nav
          data-arena-nav="true"
          aria-label="Primary navigation"
          className="fixed bottom-0 left-0 right-0 z-40 bg-[#FFFCF8]/92 backdrop-blur-md border-t border-[#2B2438]/[0.08] pb-safe"
        >
          <div className="w-full max-w-md mx-auto grid grid-cols-3 h-[64px] items-center px-3 gap-1">
            {PRIMARY_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = isTabActive(tab.to);
              return (
                <NavLink
                  key={tab.to}
                  to={tab.to}
                  className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-2xl transition-all duration-150 ${
                    active
                      ? 'bg-[#FFC9DE]/45 text-[#9E2A5C]'
                      : 'text-[#5E5470] hover:bg-[#DCD1FF]/25 hover:text-[#2B2438]'
                  }`}
                >
                  <Icon
                    className={`w-5 h-5 ${active ? 'stroke-[2.5]' : 'stroke-[1.9]'}`}
                    aria-hidden="true"
                  />
                  <span className="text-[11px] font-bold leading-none whitespace-nowrap">
                    {tab.label}
                  </span>
                </NavLink>
              );
            })}
          </div>
        </nav>
      )}
    </div>
  );
}
