import React from 'react';

/** Preserved Dream Arena Crown-"d" brand mark adapted cleanly for pastel surfaces. */
export function DreamCrownLogo({ className = 'w-7 h-9' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 167.68 263.39"
      className={className}
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M107.11,2c-6.1,3.7-6.1,3.6-8.8,44-1.4,20.6-2.5,40-2.5,43.2s-.5,6-1.2,6.4-5.5.7-10.8.5c-16.5-.4-31.6,3.9-45.5,13C2.61,132.4-10.29,179.5,8.81,217c10.8,21.2,31,37.8,53.2,43.5,45.3,11.8,89.6-13.5,103.2-59,2-6.8,2.1-9.1,2.4-89.5.2-59.5,0-83.6-.8-86.5-1.7-5.8-5.8-11.3-10.4-14-3.9-2.2-39.3-11.5-44-11.5-1.1,0-3.5.9-5.3,2ZM87.71,134.9c1.1,1.5,4,7,6.4,12.2,9.5,20.4,10.9,22.9,12.9,24,1.9,1,2.9.4,9.3-6.5,7.3-7.9,9.2-8.8,12-5.9,1.9,1.9,1.7,6.8-1.5,34.4-2.1,17.8-4.2,23.6-9.6,27-4.8,2.9-20.7,4.3-42.3,3.5-29.5-1-31.1-2.7-34.6-37.6-2.1-20.5-2-26.7.4-28,2.9-1.5,4.3-.6,11.1,7.1,6.1,6.8,7.3,7.6,9.8,6.1.7-.5,4.8-8.5,9.2-17.8,10.2-21.8,12.7-24.5,16.9-18.5Z" />
    </svg>
  );
}

/** Delicate pastel snowfall backdrop using compositor-only transforms (lightweight for low-end phones). */
const SNOWFLAKES = [
  { left: '10%', size: 5, duration: '16s', delay: '-2s', drift: '12px', color: '#FFFFFF' },
  { left: '28%', size: 6, duration: '20s', delay: '-7s', drift: '-12px', color: '#FFC9DE' },
  { left: '50%', size: 5, duration: '15s', delay: '-4s', drift: '14px', color: '#C5E5FF' },
  { left: '72%', size: 6, duration: '19s', delay: '-9s', drift: '-14px', color: '#DCD1FF' },
  { left: '90%', size: 5, duration: '17s', delay: '-12s', drift: '-10px', color: '#FFF4DC' },
  ...Array.from({ length: 19 }, (_, i) => ({
    left: `${(i * 37 + 4) % 100}%`,
    size: 2 + (i % 4),
    duration: `${13 + (i % 9)}s`,
    delay: `-${(i * 7) % 19}s`,
    drift: `${(i % 2 ? -1 : 1) * (12 + i)}px`,
    color: ['#FFFFFF', '#BEEAFF', '#E2D6FF'][i % 3]
  })),
];

export function PastelSnowfall() {
  return (
    <div
      className="fixed inset-0 pointer-events-none overflow-hidden z-0"
      aria-hidden="true"
    >
      {SNOWFLAKES.map((flake, idx) => (
        <span
          key={idx}
          className="snow-flake absolute -top-4 rounded-full"
          style={
            {
              left: flake.left,
              width: flake.size,
              height: flake.size,
              backgroundColor: flake.color,
              ['--duration' as string]: flake.duration,
              ['--delay' as string]: flake.delay,
              ['--drift' as string]: flake.drift,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}

/** Cute pastel clay snowman illustration for empty states & festive accents. */
export function ClaySnowmanIllustration({ className = 'w-20 h-20' }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 120" className={className} fill="none" aria-hidden="true">
      <ellipse cx="60" cy="106" rx="34" ry="8" fill="#DCD1FF" fillOpacity="0.45" />
      <circle cx="60" cy="80" r="26" fill="#FFFCF8" stroke="#E9DFEE" strokeWidth="2.5" />
      <circle cx="60" cy="46" r="18" fill="#FFFCF8" stroke="#E9DFEE" strokeWidth="2.5" />
      <rect x="44" y="59" width="32" height="9" rx="4.5" fill="#FFC9DE" />
      <rect x="66" y="64" width="8" height="17" rx="4" fill="#F29FBE" />
      <circle cx="53.5" cy="43" r="2.6" fill="#2B2438" />
      <circle cx="66.5" cy="43" r="2.6" fill="#2B2438" />
      <ellipse cx="48" cy="48" rx="3.2" ry="1.8" fill="#FFC9DE" />
      <ellipse cx="72" cy="48" rx="3.2" ry="1.8" fill="#FFC9DE" />
      <path d="M60 45.5 L68.5 48.2 L60 51 Z" fill="#FFA86B" />
      <circle cx="60" cy="77" r="2.3" fill="#6B52C9" />
      <circle cx="60" cy="86" r="2.3" fill="#6B52C9" />
      <rect x="48" y="25" width="24" height="5" rx="2.5" fill="#DCD1FF" />
      <rect x="52" y="12" width="16" height="15" rx="4" fill="#C5E5FF" />
      <path d="M52 21 H68" stroke="#FFC9DE" strokeWidth="3" />
    </svg>
  );
}

/** Cute pastel clay gift box illustration for Referral & prize states. */
export function ClayGiftIllustration({ className = 'w-16 h-16' }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} fill="none" aria-hidden="true">
      <ellipse cx="50" cy="88" rx="28" ry="6" fill="#FFC9DE" fillOpacity="0.45" />
      <rect x="20" y="42" width="60" height="44" rx="12" fill="#DCD1FF" />
      <rect x="43" y="42" width="14" height="44" fill="#FFC9DE" />
      <rect x="16" y="30" width="68" height="16" rx="7" fill="#C5E5FF" />
      <rect x="43" y="30" width="14" height="16" fill="#F693BA" />
      <path
        d="M50 30 C44 14, 28 16, 33 27 C36 32, 46 30, 50 30 Z"
        fill="#FFD6BB"
        stroke="#E8A276"
        strokeWidth="2"
      />
      <path
        d="M50 30 C56 14, 72 16, 67 27 C64 32, 54 30, 50 30 Z"
        fill="#FFD6BB"
        stroke="#E8A276"
        strokeWidth="2"
      />
      <circle cx="50" cy="29" r="4.5" fill="#FFE082" />
    </svg>
  );
}

/** Cute pastel clay trophy cup illustration for completed podiums. */
export function ClayTrophyIllustration({ className = 'w-14 h-14' }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} fill="none" aria-hidden="true">
      <ellipse cx="50" cy="88" rx="24" ry="5.5" fill="#DCD1FF" fillOpacity="0.45" />
      <path
        d="M28 30 C16 30, 14 48, 28 50"
        stroke="#F4C752"
        strokeWidth="6"
        strokeLinecap="round"
      />
      <path
        d="M72 30 C84 30, 86 48, 72 50"
        stroke="#F4C752"
        strokeWidth="6"
        strokeLinecap="round"
      />
      <path
        d="M26 22 H74 V44 C74 58, 63 68, 50 68 C37 68, 26 58, 26 44 V22 Z"
        fill="#FFE28A"
        stroke="#F2BA36"
        strokeWidth="2.5"
      />
      <rect x="44" y="66" width="12" height="12" rx="3" fill="#F2BA36" />
      <rect x="33" y="76" width="34" height="10" rx="5" fill="#DCD1FF" />
      <path
        d="M50 33 L53 40 L60.5 40.8 L54.8 45.8 L56.5 53 L50 49 L43.5 53 L45.2 45.8 L39.5 40.8 L47 40 Z"
        fill="#FFFFFF"
      />
    </svg>
  );
}

/** Inline subtle miniature Christmas pine tree icon for subtle accents. */
export function MiniPineIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 28 28" className={className} fill="none" aria-hidden="true">
      <rect x="12" y="21" width="4" height="5" rx="1.5" fill="#C7926A" />
      <path d="M14 5 L22 14 H6 L14 5 Z" fill="#8CD7B5" />
      <path d="M14 10 L24 22 H4 L14 10 Z" fill="#6FC7A1" />
      <circle cx="14" cy="4.5" r="2.2" fill="#FFD966" />
      <circle cx="12" cy="14" r="1.4" fill="#FFC9DE" />
      <circle cx="17" cy="18" r="1.4" fill="#FFF4DC" />
    </svg>
  );
}
