export interface SnowTapState {
  count: number;
  lastTapAt: number;
}

export interface SnowTapResult {
  nextState: SnowTapState;
  triggered: boolean;
}

export const SNOW_TOGGLE_TAP_TARGET = 4;
export const SNOW_TOGGLE_WINDOW_MS = 2000;
export const SNOW_STORAGE_KEY = 'dream_snow_enabled';

/**
 * Pure state machine for the 4-tap logo gesture that toggles snowfall mode.
 * Returns `triggered: true` and resets the counter on the 4th tap within the window.
 */
export function registerLogoTap(
  state: SnowTapState,
  nowMs: number,
  target = SNOW_TOGGLE_TAP_TARGET,
  windowMs = SNOW_TOGGLE_WINDOW_MS
): SnowTapResult {
  const withinWindow = state.count > 0 && nowMs - state.lastTapAt <= windowMs;
  const count = withinWindow ? state.count + 1 : 1;

  if (count >= target) {
    return {
      nextState: { count: 0, lastTapAt: 0 },
      triggered: true,
    };
  }

  return {
    nextState: { count, lastTapAt: nowMs },
    triggered: false,
  };
}

/**
 * Resolves the next snow enabled flag deterministically from a current boolean.
 */
export function computeNextSnowEnabled(currentlyEnabled: boolean, explicit?: boolean): boolean {
  return typeof explicit === 'boolean' ? explicit : !currentlyEnabled;
}
