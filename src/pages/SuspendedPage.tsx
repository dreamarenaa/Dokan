import React from 'react';
import { motion } from 'motion/react';
import { ShieldOff, Lock, ExternalLink } from 'lucide-react';
import { triggerHaptic } from '../lib/haptic';

interface SuspendedPageProps {
  uid?: string;
  banReason?: string;
}

export default function SuspendedPage({ uid, banReason }: SuspendedPageProps) {
  const handleSupportClick = () => {
    triggerHaptic('medium');
  };

  return (
    <div className="suspended-page-container flex flex-col items-center justify-center min-h-screen text-center p-6 bg-[#0d0e12] relative overflow-hidden select-none">
      
      {/* Soft background ambient gradient */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[350px] h-[350px] bg-red-500/[0.03] blur-[120px] rounded-full pointer-events-none" />

      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 15 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.4, ease: "easeOut" }}
        className="flex flex-col items-center max-w-sm w-full z-10"
      >
        {/* Red themed icon container */}
        <div className="suspended-icon-box w-24 h-24 bg-red-500/[0.04] rounded-[36px] flex items-center justify-center mb-6 border border-red-500/20 relative shadow-sm">
          <ShieldOff className="w-12 h-12 text-red-500/80" />
          <div className="suspended-icon-badge absolute -bottom-1 -right-1 w-7 h-7 bg-[#0d0e12] border border-red-500/30 rounded-full flex items-center justify-center shadow-md">
            <Lock className="w-3.5 h-3.5 text-red-500" />
          </div>
        </div>

        {/* Title */}
        <h2 className="suspended-title text-3xl font-black uppercase tracking-tight mb-3 text-white leading-tight">
          Arena Suspended
        </h2>

        {/* Description */}
        <p className="suspended-desc text-white/70 text-xs sm:text-sm leading-relaxed mb-6 font-medium max-w-xs">
          Your account has been restricted due to activities violating our Fair Play Policy. All access is currently frozen.
        </p>

        {/* Specific ban reason if available */}
        {banReason && (
          <div className="suspended-reason-box w-full mb-6 p-3.5 rounded-2xl bg-red-500/10 border border-red-500/20 text-red-400 text-xs font-semibold flex items-center justify-center gap-2">
            <span className="opacity-75">Reason:</span>
            <span>{banReason}</span>
          </div>
        )}

        {/* Telegram support link */}
        <a
          href="https://t.me/dreamsupport"
          target="_blank"
          rel="noreferrer"
          onClick={handleSupportClick}
          className="suspended-support-btn inline-flex items-center justify-center gap-2 w-full py-3.5 px-6 rounded-2xl bg-white text-black font-extrabold text-xs uppercase tracking-wider hover:bg-white/90 active:scale-[0.98] transition-all shadow-md"
        >
          <span>Contact Support</span>
          <ExternalLink className="w-4 h-4" fill="none" />
        </a>

        {/* Optional UID footer */}
        {uid && (
          <p className="suspended-uid text-[10px] text-white/30 font-mono tracking-widest uppercase mt-6">
            ID: {uid.length > 16 ? `${uid.substring(0, 10)}...${uid.substring(uid.length - 6)}` : uid}
          </p>
        )}

      </motion.div>
    </div>
  );
}

