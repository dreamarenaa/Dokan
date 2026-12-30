import React from 'react';
import { triggerHaptic } from '../lib/haptic';

interface ConnectWalletButtonProps {
  onClick: () => void;
  className?: string;
}

const SparkleIcon = ({ className = 'w-3.5 h-3.5' }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M12,2 L14.8,9.2 L22,12 L14.8,14.8 L12,22 L9.2,14.8 L2,12 L9.2,9.2 Z" />
  </svg>
);

export default function ConnectWalletButton({
  onClick,
  className = '',
}: ConnectWalletButtonProps) {
  return (
    <button
      type="button"
      onClick={() => {
        triggerHaptic('light');
        onClick();
      }}
      className={`w-full py-5 bg-white text-black font-black text-xs uppercase tracking-[0.2em] rounded-full flex items-center justify-center gap-2 hover:brightness-95 active:scale-95 transition-all cursor-pointer border border-black/5 relative z-10 ${className}`}
    >
      <SparkleIcon className="w-3.5 h-3.5 opacity-50 absolute left-6 animate-pulse" />
      <span>Connect Wallet</span>
    </button>
  );
}
