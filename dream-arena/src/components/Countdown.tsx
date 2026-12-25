import React, { useEffect, useState } from 'react';

export function Countdown({ targetDate }: { targetDate: number }) {
  const [timeLeft, setTimeLeft] = useState({ days: '00', hours: '00', mins: '00', secs: '00' });

  useEffect(() => {
    const updateTimer = () => {
      const now = Date.now();
      const diff = targetDate - now;

      if (diff <= 0) {
        setTimeLeft({ days: '00', hours: '00', mins: '00', secs: '00' });
        return false;
      }

      const d = Math.floor(diff / (1000 * 60 * 60 * 24));
      const h = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
      const m = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
      const s = Math.floor((diff % (1000 * 60)) / 1000);

      setTimeLeft({
        days: d.toString().padStart(2, '0'),
        hours: h.toString().padStart(2, '0'),
        mins: m.toString().padStart(2, '0'),
        secs: s.toString().padStart(2, '0')
      });
      return true;
    };

    updateTimer();
    const timer = setInterval(() => {
      if (!updateTimer()) clearInterval(timer);
    }, 1000);

    return () => clearInterval(timer);
  }, [targetDate]);

  return (
    <div className="flex items-center justify-center gap-6 mt-4">
      <div className="flex flex-col">
        <span className="text-2xl sm:text-3xl font-black text-white mono-data leading-none">{timeLeft.days}d</span>
      </div>
      <div className="w-3 h-3 bg-[#ccff66] rounded-full" />
      <div className="flex flex-col">
        <span className="text-2xl sm:text-3xl font-black text-white mono-data leading-none">{timeLeft.hours}h</span>
      </div>
      <div className="w-3 h-3 bg-[#ccff66] rounded-full" />
      <div className="flex flex-col">
        <span className="text-2xl sm:text-3xl font-black text-white mono-data leading-none">{timeLeft.mins}m</span>
      </div>
      <div className="w-3 h-3 bg-[#ccff66] rounded-full" />
      <div className="flex flex-col">
        <span className="text-2xl sm:text-3xl font-black text-white mono-data leading-none">{timeLeft.secs}s</span>
      </div>
    </div>
  );
}
