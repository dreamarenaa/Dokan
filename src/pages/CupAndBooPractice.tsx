import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import CupAndBooGame from '../components/CupAndBooGame';

declare global {
  interface Window {
    Telegram?: any;
  }
}

export default function CupAndBooPractice() {
  const navigate = useNavigate();

  useEffect(() => {
    const tg = window.Telegram?.WebApp;
    if (tg) {
      tg.ready();
      tg.expand();
      if (tg.BackButton) {
        tg.BackButton.show();
        const onBack = () => navigate('/games');
        tg.BackButton.onClick(onBack);
        return () => {
          tg.BackButton.offClick(onBack);
          tg.BackButton.hide();
        };
      }
    }
  }, [navigate]);

  return (
    <div className="w-full max-w-md mx-auto flex-1 min-h-full px-3 py-3 flex flex-col justify-center">
      <CupAndBooGame mode="offline" onBack={() => navigate('/games')} />
    </div>
  );
}
