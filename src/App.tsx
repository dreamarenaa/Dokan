import React, { Component } from 'react';
import { TonConnectUIProvider, THEME, useTonConnectUI } from '@tonconnect/ui-react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { SupabaseProvider, useSupabase } from './contexts/SupabaseContext';
import { Toaster } from 'sonner';
import Layout from './components/Layout';
import Activity from './pages/Activity';
import Friends from './pages/Friends';
import Profile from './pages/Profile';
import Dashboard from './pages/Dashboard';
import { TREASURY_ADDRESS } from './contexts/SupabaseContext';
import Homepage from './pages/Homepage';
import Support from './pages/Support';
import SplashScreen from './components/SplashScreen';
import Games from './pages/Games';
import MathPractice from './pages/MathPractice';
import CupAndBooPractice from './pages/CupAndBooPractice';
import MathPremium from './pages/MathPremium';
import SuspendedPage from './pages/SuspendedPage';
import TournamentJoin from './pages/TournamentJoin';
import TournamentRoom from './pages/TournamentRoom';
import Partnership from './pages/Partnership';
import ChristmasIconsPreview from './pages/ChristmasIconsPreview';
import { triggerHaptic } from './lib/haptic';
import { initTelegramFullscreen } from './lib/telegramFullscreen';

// Component to dynamically sync TonConnect UI options whenever the theme changes
function TonConnectThemeSyncer() {
  const [tonConnectUI] = useTonConnectUI();

  React.useEffect(() => {
    if (!tonConnectUI) return;

    const syncTheme = () => {
      const isLight = document.documentElement.classList.contains('light');
      tonConnectUI.uiOptions = {
        uiPreferences: {
          theme: isLight ? THEME.LIGHT : THEME.DARK
        }
      };
    };

    syncTheme();

    const observer = new MutationObserver(syncTheme);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class']
    });

    return () => observer.disconnect();
  }, [tonConnectUI]);

  return null;
}

// Simplified Admin Check
const AdminRoute = ({ children }: { children: React.ReactNode }) => {
  const { address } = useSupabase();
  const isAdmin = address === "UQAkzpf6z-979xQ_ec6uQlgEucJHAxPai8rDGnU9-oK1C6T6" || address === "UQBGQwtjWI4bn0pAM3jIbkQn-gIyhJFzJ-LBcmT8pMORNAKb";
  
  if (!isAdmin) {
    return <div className="p-10 text-white text-center font-bold">Unauthorized</div>;
  }
  return <>{children}</>;
};

function AppContent() {
  const { loading, profile } = useSupabase();

  React.useEffect(() => {
    document.documentElement.classList.remove('light');
    localStorage.removeItem('theme');
  }, []);

  if (loading) {
    return <SplashScreen />;
  }

  // Preview Mode for Suspended page design testing
  const isPreviewBan = typeof window !== 'undefined' && (
    window.location.search.includes('preview_ban=true') || 
    window.location.pathname === '/suspended'
  );

  if (isPreviewBan) {
    return <SuspendedPage uid={profile?.uid} banReason={profile?.banReason} />;
  }

  if (profile?.isBanned) {
    return <SuspendedPage uid={profile.uid} banReason={profile.banReason} />;
  }

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/christmas-icons-preview" element={<ChristmasIconsPreview />} />
        <Route path="/" element={<Layout />}>
          <Route index element={<Homepage />} />
          <Route path="dashboard" element={<AdminRoute><Dashboard /></AdminRoute>} />
          <Route path="games" element={<Games />} />
          <Route path="battle" element={<Navigate to="/games" replace />} />
          <Route path="leaderboard" element={<Navigate to="/activity" replace />} />
          <Route path="activity" element={<Activity />} />
          <Route path="friends" element={<Friends />} />
          <Route path="profile" element={<Profile />} />
          <Route path="platform-stats" element={<Navigate to="/dashboard" replace />} />
          <Route path="invite" element={<Navigate to="/friends" replace />} />
          <Route path="support" element={<Support />} />
          <Route path="math-lobby" element={<Navigate to="/games" replace />} />
          <Route path="math-practice" element={<MathPractice />} />
          <Route path="cup-and-boo-practice" element={<CupAndBooPractice />} />
          <Route path="math-premium" element={<MathPremium />} />
          <Route path="tournament/join/:tier" element={<TournamentJoin />} />
          <Route path="tournament/:roomId" element={<TournamentRoom />} />
          <Route path="partnership" element={<Partnership />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false
  };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error("App Error Boundary caught an error:", error, errorInfo);
  }

  render() {
    const self = this as any;
    if (self.state && self.state.hasError) {
      return (
        <div className="fixed inset-0 bg-[#080808] flex flex-col items-center justify-center p-6 text-white text-center font-sans z-[9999]">
          <div className="w-14 h-14 rounded-full bg-red-500/10 border border-red-500/20 flex items-center justify-center mb-4 text-red-400 text-xl font-bold">
            !
          </div>
          <h2 className="text-base font-black uppercase tracking-wider mb-2">Something went wrong</h2>
          <p className="text-xs text-white/50 max-w-xs mb-6">
            An unexpected error occurred. Tap below to reload the app.
          </p>
          <button
            onClick={() => {
              triggerHaptic('light');
              self.setState({ hasError: false });
              window.location.reload();
            }}
            className="px-6 py-3 bg-white text-black font-black text-xs uppercase tracking-wider rounded-full active:scale-95 transition-all cursor-pointer"
          >
            Reload App
          </button>
        </div>
      );
    }
    return self.props.children;
  }
}

export default function App() {
  const manifestUrl = "https://dreamarenaa.github.io/TON-SDK/tonconnect-manifest.json";
  
  const [currentTheme, setCurrentTheme] = React.useState<THEME>(() => {
    if (typeof window !== 'undefined' && document.documentElement.classList.contains('light')) {
      return THEME.LIGHT;
    }
    return THEME.DARK;
  });

  React.useEffect(() => {
    return initTelegramFullscreen();
  }, []);

  React.useEffect(() => {
    const checkTheme = () => {
      const isLight = document.documentElement.classList.contains('light');
      setCurrentTheme(isLight ? THEME.LIGHT : THEME.DARK);
    };

    checkTheme();

    const classObserver = new MutationObserver(checkTheme);
    classObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class']
    });

    return () => classObserver.disconnect();
  }, []);

  React.useEffect(() => {
    const injectStyles = () => {
      const isLight = document.documentElement.classList.contains('light');
      // Find all elements on the page that have a shadowRoot (such as <tc-root> or #tc-widget-root)
      const allElements = Array.from(document.querySelectorAll('*'));
      const shadowElements = allElements.filter(el => el.shadowRoot);
      
      // Also check explicitly by id if not in the querySelectorAll
      const widgetRoot = document.getElementById('tc-widget-root');
      if (widgetRoot && !shadowElements.includes(widgetRoot)) {
        shadowElements.push(widgetRoot);
      }

      shadowElements.forEach(el => {
        if (el.shadowRoot) {
          let style = el.shadowRoot.getElementById('custom-tc-center-style') as HTMLStyleElement | null;
          if (!style) {
            style = document.createElement('style');
            style.id = 'custom-tc-center-style';
            el.shadowRoot.appendChild(style);
          }

          style.textContent = `
            /* Outermost container inside shadow DOM - apply to all screen sizes */
            :host > div,
            .tc-root,
            .tc-wrapper,
            div[class*="tc-modal-container"],
            div[class*="tc-popup-container"],
            div[class*="modal-container"],
            div[class*="tc-wrapper"] {
              display: flex !important;
              align-items: center !important;
              justify-content: center !important;
              position: fixed !important;
              top: 0 !important;
              left: 0 !important;
              right: 0 !important;
              bottom: 0 !important;
              width: 100vw !important;
              height: 100vh !important;
              padding: 16px !important;
              box-sizing: border-box !important;
              background-color: ${isLight ? 'rgba(0, 0, 0, 0.4)' : 'rgba(0, 0, 0, 0.75)'} !important;
              backdrop-filter: blur(5px) !important;
              z-index: 999999 !important;
            }
            
            /* The actual modal box inside container */
            :host > div > div,
            .tc-root > div,
            div[class*="tc-modal-container"] > div,
            div[class*="tc-popup-container"] > div,
            div[class*="modal-container"] > div {
              position: relative !important;
              bottom: auto !important;
              left: auto !important;
              right: auto !important;
              top: auto !important;
              transform: none !important;
              width: 100% !important;
              max-width: 380px !important;
              border-radius: 28px !important;
              margin: auto !important;
              box-shadow: none !important;
              border: ${isLight ? '1px solid rgba(0, 0, 0, 0.08)' : '1px solid rgba(255, 255, 255, 0.08)'} !important;
              animation: tc-zoom-in 0.3s cubic-bezier(0.34, 1.56, 0.64, 1) !important;
            }

            @keyframes tc-zoom-in {
              from {
                opacity: 0;
                transform: scale(0.9) translateY(10px);
              }
              to {
                opacity: 1;
                transform: scale(1) translateY(0);
              }
            }
          `;
        }
      });
    };

    // Run immediately and setup observer + interval to monitor the DOM
    injectStyles();
    
    const observer = new MutationObserver(injectStyles);
    observer.observe(document.body, { childList: true, subtree: true });
    
    const classObserver = new MutationObserver(injectStyles);
    classObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

    const timer = setInterval(injectStyles, 500);

    return () => {
      observer.disconnect();
      classObserver.disconnect();
      clearInterval(timer);
    };
  }, []);
  
  return (
    <ErrorBoundary>
      <TonConnectUIProvider 
        manifestUrl={manifestUrl} 
        analytics={{ mode: 'off' }}
        uiPreferences={{ theme: currentTheme }}
      >
        <TonConnectThemeSyncer />
        <Toaster position="top-center" theme="dark" toastOptions={{ className: 'top-toast-alert' }} />
        <SupabaseProvider>
          <AppContent />
        </SupabaseProvider>
      </TonConnectUIProvider>
    </ErrorBoundary>
  );
}
