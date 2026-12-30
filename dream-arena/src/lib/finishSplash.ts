// The boot overlay lives outside React Router and is removed once per document.
export function finishSplash() {
  const splash = document.getElementById('arena-boot-splash');
  if (!splash || splash.dataset.leaving === 'true') return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    splash.remove();
    return;
  }
  splash.dataset.leaving = 'true';
  splash.setAttribute('aria-hidden', 'true');
  const cleanup = () => {
    window.clearTimeout(fallback);
    splash.remove();
  };
  // Cleanup also works if a browser suppresses transitionend.
  const fallback = window.setTimeout(cleanup, 400);
  splash.addEventListener('transitionend', cleanup, { once: true });
}
