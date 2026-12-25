import React from 'react';
import { motion } from 'motion/react';
import { Zap } from 'lucide-react';

export default function SplashScreen() {
  return (
    <div className="fixed inset-0 bg-[#080808] flex flex-col items-center justify-center z-[9999] splash-screen-container">
      <div className="flex gap-3 justify-center">
        {[0, 1, 2].map((i) => (
          <motion.div
            key={i}
            animate={{ scale: [1, 1.5, 1], opacity: [0.3, 1, 0.3] }}
            transition={{ duration: 1.2, repeat: Infinity, delay: i * 0.2 }}
            className="w-4 h-4 bg-[#ffffff] rounded-full splash-loading-dot"
          />
        ))}
      </div>
    </div>
  );
}
