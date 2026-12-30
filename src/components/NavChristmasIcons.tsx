import React from 'react';

interface NavIconProps {
  className?: string;
}

/**
 * Monochrome Christmas bottom-navigation icons designed to harmonize with
 * ArenaTreeIcon (solid currentColor silhouette with crisp negative-space cuts).
 */

/** Home: cozy snow-roofed Christmas cabin with doorway & chimney */
export function NavHomeIcon({ className = 'w-7 h-7' }: NavIconProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      className={className}
      fill="currentColor"
      aria-hidden="true"
    >
      {/* Chimney */}
      <path d="M16.2 4.6a1 1 0 0 1 1 1v2.6l-2.4-2V5.6a1 1 0 0 1 1-1h.4Z" />
      {/* Snowy peaked roof */}
      <path d="M12 2.4c.38 0 .76.13 1.06.4l9.02 7.82a1.35 1.35 0 0 1-.88 2.38h-1.26c-.62 0-1.1-.45-1.56-.88a1.45 1.45 0 0 0-2.06.06c-.56.56-1.24.94-2.08.94s-1.5-.38-2.06-.94a.28.28 0 0 0-.36 0c-.56.56-1.22.94-2.06.94s-1.52-.38-2.08-.94a1.45 1.45 0 0 0-2.06-.06c-.46.43-.94.88-1.56.88H2.8a1.35 1.35 0 0 1-.88-2.38L10.94 2.8c.3-.27.68-.4 1.06-.4Z" />
      {/* House body with arched door cutout */}
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M4.8 14.1c0-.32.16-.58.45-.7.57-.24 1.04-.06 1.5.36.73.66 1.68 1.05 2.75 1.05 1 0 1.88-.32 2.5-.9.62.58 1.5.9 2.5.9 1.07 0 2.02-.39 2.75-1.05.46-.42.93-.6 1.5-.36.29.12.45.38.45.7v5.5a2.4 2.4 0 0 1-2.4 2.4H7.2a2.4 2.4 0 0 1-2.4-2.4v-5.5Zm5.2 7.9v-3.5a2 2 0 1 1 4 0V22h-4Z"
      />
    </svg>
  );
}

/** Friends: two side-by-side buddies wearing Santa hats */
export function NavFriendsIcon({ className = 'w-7 h-7' }: NavIconProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      className={className}
      fill="currentColor"
      aria-hidden="true"
    >
      {/* Left friend Santa hat + pom-pom */}
      <circle cx="5.4" cy="4.2" r="1.25" />
      <path d="M5.7 5.2c1.2-1.8 4.4-2.3 6.2.1l.45 1.5H5.5c-.6 0-.96-.67-.62-1.15.27-.2.56-.34.82-.45Z" />
      <rect x="4.5" y="7.2" width="7.9" height="2" rx="1" />
      {/* Left friend face & shoulders */}
      <circle cx="8.45" cy="11.6" r="2.75" />
      <path d="M2.2 20.5c0-3.1 2.8-5.4 6.25-5.4s6.25 2.3 6.25 5.4c0 .83-.67 1.5-1.5 1.5H3.7c-.83 0-1.5-.67-1.5-1.5Z" />
      {/* Right friend Santa hat + pom-pom */}
      <circle cx="19.9" cy="6.2" r="1.05" />
      <path d="M14.3 8.1c.6-2.1 3.3-3.1 5.3-1.6l-.35 1.65H14.6a.55.55 0 0 1-.3-.05Z" />
      <rect x="13.7" y="8.4" width="6.2" height="1.65" rx=".82" />
      {/* Right friend face & shoulders */}
      <circle cx="16.8" cy="12.1" r="2.15" />
      <path d="M15.4 15.1c3.1-.35 6.4 1.6 6.4 4.85 0 .7-.56 1.25-1.25 1.25h-4.55a5.8 5.8 0 0 0-.6-6.1Z" />
    </svg>
  );
}

/** Activity: Christmas bauble ornament with clock hands cutout */
export function NavActivityIcon({ className = 'w-7 h-7' }: NavIconProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      className={className}
      fill="currentColor"
      aria-hidden="true"
    >
      {/* Ornament hanging loop */}
      <path d="M12 1.6a2.35 2.35 0 0 1 2.35 2.35V5.1h-1.4V3.95a.95.95 0 0 0-1.9 0V5.1h-1.4V3.95A2.35 2.35 0 0 1 12 1.6Z" />
      {/* Ornament crown cap */}
      <rect x="8.6" y="4.7" width="6.8" height="2.4" rx="1" />
      {/* Bauble body with crisp clock hands cutout */}
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M12 6.8a7.8 7.8 0 1 1 0 15.6 7.8 7.8 0 0 1 0-15.6Zm-.95 3.4a.95.95 0 0 1 1.9 0v4.12l2.68 1.62a.95.95 0 1 1-.98 1.62l-3.15-1.9a.95.95 0 0 1-.45-.81V10.2Z"
      />
    </svg>
  );
}

/** Profile: user bust wearing a festive Santa hat */
export function NavProfileIcon({ className = 'w-7 h-7' }: NavIconProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      className={className}
      fill="currentColor"
      aria-hidden="true"
    >
      {/* Santa hat pom-pom */}
      <circle cx="17.8" cy="6.2" r="1.65" />
      {/* Hat body curving to the right */}
      <path d="M7.3 7.6C7.6 3.5 11.7 1.7 15.1 3.4c1.3.64 2.15 1.55 2.75 2.5l-2.3.55c-.36-.62-.92-1.1-1.6-1.3-.9-.27-1.62.45-1.55 1.35l.1 1.1H7.3Z" />
      {/* Fluffy hat brim */}
      <rect x="6.5" y="7.2" width="10.9" height="2.45" rx="1.22" />
      {/* Head */}
      <circle cx="12" cy="12.5" r="3.45" />
      {/* Shoulders */}
      <path d="M4.2 21c0-3.7 3.5-6.25 7.8-6.25s7.8 2.55 7.8 6.25c0 .72-.58 1.3-1.3 1.3H5.5c-.72 0-1.3-.58-1.3-1.3Z" />
    </svg>
  );
}
