import React from 'react';
import { motion } from 'motion/react';

interface LoadingDotsProps {
  size?: 'sm' | 'md';
  label?: string;
}

export function LoadingDots({ size = 'md', label }: LoadingDotsProps) {
  const dotSize = size === 'sm' ? 'w-2 h-2' : 'w-2.5 h-2.5';
  const gap = size === 'sm' ? 'gap-2' : 'gap-2.5';

  return (
    <div className="flex flex-col items-center justify-center gap-3" role="status" aria-live="polite">
      <div className={`flex ${gap} items-center justify-center`}>
        {[0, 1, 2].map((i) => (
          <motion.div
            key={i}
            initial={{ opacity: 0.25, scale: 0.85, y: 0 }}
            animate={{
              opacity: [0.25, 0.95, 0.25],
              scale: [0.85, 1.15, 0.85],
              y: [0, -5, 0],
            }}
            transition={{
              duration: 1.4,
              repeat: Infinity,
              ease: 'easeInOut',
              delay: i * 0.16,
            }}
            className={`${dotSize} bg-[#ffffff] rounded-full splash-loading-dot`}
          />
        ))}
      </div>
      {label ? (
        <span className="text-[10px] font-black uppercase tracking-[0.2em] text-white/40">
          {label}
        </span>
      ) : null}
    </div>
  );
}

export default function SplashScreen() {
  return (
    <div className="fixed inset-0 bg-[#080808] flex flex-col items-center justify-center z-[9999] splash-screen-container">
      <motion.div
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.45, ease: 'easeOut' }}
        className="relative flex items-center justify-center"
      >
        <LoadingDots size="md" />
      </motion.div>
    </div>
  );
}
