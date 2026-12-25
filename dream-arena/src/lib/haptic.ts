declare global {
  interface Window {
    Telegram?: any;
  }
}

export function triggerHaptic(style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft' = 'light') {
  if (window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.HapticFeedback) {
    try {
      window.Telegram.WebApp.HapticFeedback.impactOccurred(style);
    } catch (e) {
      console.error('Haptic error:', e);
    }
  }
}

export function triggerHapticNotification(type: 'error' | 'success' | 'warning') {
  if (window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.HapticFeedback) {
    try {
      window.Telegram.WebApp.HapticFeedback.notificationOccurred(type);
    } catch (e) {
      console.error('Haptic error:', e);
    }
  }
}

export function triggerHapticSelection() {
  if (window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.HapticFeedback) {
    try {
      window.Telegram.WebApp.HapticFeedback.selectionChanged();
    } catch (e) {
      console.error('Haptic error:', e);
    }
  }
}
