import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { TonConnectUIProvider } from '@tonconnect/ui-react';
import { Toaster } from 'sonner';
import { ChristmasDemoProvider } from './contexts/ChristmasDemoContext';
import TournamentLayout from './components/TournamentLayout';
import TournamentsPage, { RulesPage } from './pages/christmas/TournamentsPage';
import { ArenaLiveProvider } from './components/ArenaLiveContext';
import LiveGameRoute from './components/LiveGameRoute';
import HistoryPage from './pages/christmas/HistoryPage';
import WalletPage from './components/ArenaWalletPage';
import LeaderboardPage from './pages/christmas/LeaderboardPage';
import PeekabooGamePage from './pages/christmas/PeekabooGamePage';
import ReferralPage from './pages/christmas/ReferralPage';
import AdminPage from './pages/christmas/AdminPage';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error('Dream Arena Error Boundary:', error, errorInfo);
  }

  render() {
    const self = this as any;
    if (self.state?.hasError) {
      return (
        <div className="min-h-[100dvh] bg-[#FFFCF8] flex flex-col items-center justify-center p-6 text-center text-[#2B2438]">
          <div className="clay-card p-8 max-w-sm w-full space-y-4">
            <h2 className="font-display font-bold text-xl">Something went wrong</h2>
            <p className="text-sm text-[#5E5470]">
              An unexpected error occurred in the tournament app. Tap below to reload safely.
            </p>
            <button
              type="button"
              onClick={() => {
                self.setState({ hasError: false });
                window.location.reload();
              }}
              className="w-full min-h-[46px] rounded-2xl clay-btn-primary text-sm font-bold cursor-pointer"
            >
              Reload App
            </button>
          </div>
        </div>
      );
    }
    return self.props.children;
  }
}

export default function App() {
  const manifestUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${import.meta.env.BASE_URL}tonconnect-manifest.json`
      : 'https://dreamarenaa.github.io/TON-SDK/tonconnect-manifest.json';

  return (
    <ErrorBoundary>
      <TonConnectUIProvider manifestUrl={manifestUrl} analytics={{ mode: 'off' }}>
        <ChristmasDemoProvider>
          <ArenaLiveProvider>
          <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '') || '/'}>
            <Routes>
              <Route element={<TournamentLayout />}>
                <Route index element={<TournamentsPage />} />
                <Route path="tournaments" element={<Navigate to="/" replace />} />
                <Route path="tournaments/:id/leaderboard" element={<LeaderboardPage />} />
                <Route path="tournaments/:id/play" element={<LiveGameRoute />} />
                <Route path="rules/:tier" element={<RulesPage />} />
                <Route path="history" element={<HistoryPage />} />
                <Route path="wallet" element={<WalletPage />} />
                <Route path="referral" element={<ReferralPage />} />
                <Route path="admin" element={<AdminPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Route>
            </Routes>
            <Toaster
              position="top-center"
              toastOptions={{
                style: {
                  borderRadius: '18px',
                  border: '1px solid rgba(43,36,56,0.1)',
                  background: '#FFFFFF',
                  color: '#2B2438',
                  fontFamily: 'Nunito, sans-serif',
                  fontWeight: 700,
                  fontSize: '13px',
                },
              }}
            />
          </BrowserRouter>
          </ArenaLiveProvider>
        </ChristmasDemoProvider>
      </TonConnectUIProvider>
    </ErrorBoundary>
  );
}
