export interface SafeAreaInset {
  top?: number;
  bottom?: number;
  left?: number;
  right?: number;
}

export function computeSafeInsetsPx(
  safeArea?: SafeAreaInset | null,
  contentSafeArea?: SafeAreaInset | null
): { top: number; bottom: number; left: number; right: number } {
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : 0);
  return {
    top: num(safeArea?.top) + num(contentSafeArea?.top),
    bottom: num(safeArea?.bottom) + num(contentSafeArea?.bottom),
    left: Math.max(num(safeArea?.left), num(contentSafeArea?.left)),
    right: Math.max(num(safeArea?.right), num(contentSafeArea?.right)),
  };
}

const DARK_CHROME_COLOR = '#080808';

function applyCssVars(tg: any) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const safe = computeSafeInsetsPx(tg?.safeAreaInset, tg?.contentSafeAreaInset);

  if (safe.top > 0) {
    root.style.setProperty('--app-safe-top', `${safe.top}px`);
  } else {
    root.style.setProperty('--app-safe-top', 'env(safe-area-inset-top, 0px)');
  }

  if (safe.bottom > 0) {
    root.style.setProperty('--app-safe-bottom', `${safe.bottom}px`);
  } else {
    root.style.setProperty('--app-safe-bottom', 'env(safe-area-inset-bottom, 0px)');
  }

  const stableH =
    typeof tg?.viewportStableHeight === 'number' && tg.viewportStableHeight > 200
      ? Math.round(tg.viewportStableHeight)
      : 0;
  if (stableH > 0) {
    root.style.setProperty('--app-vh', `${stableH}px`);
  } else {
    root.style.setProperty('--app-vh', '100dvh');
  }

  if (tg?.isFullscreen === true) {
    root.setAttribute('data-tg-fullscreen', 'true');
  } else {
    root.setAttribute('data-tg-fullscreen', 'false');
  }
}

export function initTelegramFullscreen(): () => void {
  if (typeof window === 'undefined') return () => {};
  const tg = (window as any)?.Telegram?.WebApp;
  if (!tg) return () => {};

  try {
    tg.ready?.();
  } catch {}

  try {
    tg.expand?.();
  } catch {}

  try {
    tg.setHeaderColor?.(DARK_CHROME_COLOR);
  } catch {}

  try {
    tg.setBackgroundColor?.(DARK_CHROME_COLOR);
  } catch {}

  try {
    if (typeof tg.setBottomBarColor === 'function') {
      tg.setBottomBarColor(DARK_CHROME_COLOR);
    }
  } catch {}

  try {
    if (typeof tg.disableVerticalSwipes === 'function') {
      tg.disableVerticalSwipes();
    }
  } catch {}

  try {
    const canRequestFullscreen =
      typeof tg.requestFullscreen === 'function' &&
      (typeof tg.isVersionAtLeast !== 'function' || tg.isVersionAtLeast('8.0'));
    if (canRequestFullscreen && !tg.isFullscreen) {
      tg.requestFullscreen();
    }
  } catch {}

  const handleUpdate = () => applyCssVars(tg);
  handleUpdate();

  const events = [
    'fullscreenChanged',
    'fullscreenFailed',
    'viewportChanged',
    'safeAreaChanged',
    'contentSafeAreaChanged',
  ] as const;

  for (const evt of events) {
    try {
      tg.onEvent?.(evt, handleUpdate);
    } catch {}
  }

  window.addEventListener('resize', handleUpdate, { passive: true });

  return () => {
    window.removeEventListener('resize', handleUpdate);
    for (const evt of events) {
      try {
        tg.offEvent?.(evt, handleUpdate);
      } catch {}
    }
  };
}
