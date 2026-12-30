export interface SnowSurfaceRect {
  el: HTMLElement;
  left: number;
  right: number;
  top: number;
  width: number;
  height: number;
  isCompactTabBar: boolean;
  isFixedLayer: boolean;
}

export interface SnowImpactEvent {
  el: HTMLElement;
  xNorm: number;
  strength: number;
}

export interface SnowShedParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  opacity: number;
  life: number;
  maxLife: number;
}

export interface ShakeSample {
  x: number;
  y: number;
  active: boolean;
}

export const SHAKE_DURATION_MS = 320;
export const SHAKE_AMPLITUDE_PX = 1.6;
export const TAP_COOLDOWN_MS = 180;
export const SHED_RATIO_PER_TAP = 0.16;
export const MIN_RESIDUE_AFTER_SHED = 0.12;
export const MAX_COMPACT_TAB_DEPTH_SCALE = 0.42;

type ImpactListener = (event: SnowImpactEvent) => void;
type ShedListener = (particles: SnowShedParticle[]) => void;

let activeSurfaces: SnowSurfaceRect[] = [];
let lastTapAt = 0;
let shakeStartAt = -1;
const impactListeners = new Set<ImpactListener>();
const shedListeners = new Set<ShedListener>();

export function setActiveSnowSurfaces(surfaces: SnowSurfaceRect[]) {
  activeSurfaces = surfaces;
}

export function getActiveSnowSurfaces(): readonly SnowSurfaceRect[] {
  return activeSurfaces;
}

export function subscribeSnowImpact(listener: ImpactListener): () => void {
  impactListeners.add(listener);
  return () => impactListeners.delete(listener);
}

export function emitSnowImpact(event: SnowImpactEvent) {
  for (const listener of impactListeners) {
    listener(event);
  }
}

export function subscribeSnowShed(listener: ShedListener): () => void {
  shedListeners.add(listener);
  return () => shedListeners.delete(listener);
}

export function emitSnowShed(particles: SnowShedParticle[]) {
  if (!particles.length) return;
  for (const listener of shedListeners) {
    listener(particles);
  }
}

export function triggerSnowTapShake(nowMs: number): boolean {
  if (nowMs - lastTapAt < TAP_COOLDOWN_MS) return false;
  lastTapAt = nowMs;
  shakeStartAt = nowMs;
  return true;
}

export function sampleSnowShakeOffset(nowMs: number): ShakeSample {
  if (shakeStartAt < 0) return { x: 0, y: 0, active: false };
  const elapsed = nowMs - shakeStartAt;
  if (elapsed < 0 || elapsed >= SHAKE_DURATION_MS) {
    shakeStartAt = -1;
    return { x: 0, y: 0, active: false };
  }
  const t = elapsed / SHAKE_DURATION_MS;
  const decay = (1 - t) * (1 - t);
  const x = Math.sin(t * Math.PI * 5) * SHAKE_AMPLITUDE_PX * decay;
  const y = Math.abs(Math.sin(t * Math.PI * 3)) * 1.1 * decay;
  return { x, y, active: true };
}

export function findCollidedSurface(
  surfaces: readonly Pick<SnowSurfaceRect, 'left' | 'right' | 'top' | 'width' | 'height' | 'el' | 'isCompactTabBar' | 'isFixedLayer'>[],
  x: number,
  prevY: number,
  nextY: number,
  maxClipBottom: number
): SnowSurfaceRect | null {
  let best: SnowSurfaceRect | null = null;
  for (let i = 0; i < surfaces.length; i++) {
    const s = surfaces[i];
    if (s.top <= 4 || s.top > maxClipBottom + 6) continue;
    if (x < s.left + 4 || x > s.right - 4) continue;
    if (prevY <= s.top + 2 && nextY >= s.top - 1) {
      if (!best || s.top < best.top) {
        best = s;
      }
    }
  }
  return best;
}

export function accumulateSnowLevel(current: number, delta: number): number {
  if (!Number.isFinite(current)) return 0;
  return Math.max(0, Math.min(1, current + Math.max(0, delta)));
}

export function shedSnowLevel(current: number, ratio = SHED_RATIO_PER_TAP): { next: number; shedAmount: number } {
  const safe = Math.max(0, Math.min(1, Number.isFinite(current) ? current : 0));
  if (safe <= MIN_RESIDUE_AFTER_SHED) {
    return { next: safe, shedAmount: 0 };
  }
  const drop = Math.min(safe - MIN_RESIDUE_AFTER_SHED, safe * Math.max(0, Math.min(0.6, ratio)));
  return { next: safe - drop, shedAmount: drop };
}

export function buildShedParticlesForSurface(
  surface: Pick<SnowSurfaceRect, 'left' | 'right' | 'top' | 'width' | 'isCompactTabBar'>,
  shedAmount: number,
  randomFn: () => number = Math.random
): SnowShedParticle[] {
  if (shedAmount <= 0 || surface.width < 20) return [];
  const baseCount = surface.isCompactTabBar ? 2 : 3;
  const count = Math.min(8, Math.max(1, Math.round(baseCount + shedAmount * 14)));
  const particles: SnowShedParticle[] = [];

  for (let i = 0; i < count; i++) {
    const x = surface.left + 8 + randomFn() * Math.max(1, surface.width - 16);
    const y = surface.top + randomFn() * 3;
    particles.push({
      x,
      y,
      vx: (randomFn() - 0.5) * 34,
      vy: 14 + randomFn() * 38,
      radius: surface.isCompactTabBar ? 1.1 + randomFn() * 1.1 : 1.3 + randomFn() * 1.6,
      opacity: 0.55 + randomFn() * 0.35,
      life: 0,
      maxLife: 0.75 + randomFn() * 0.65,
    });
  }

  return particles;
}

export function getSnowDepthScale(
  isFlatBar: boolean,
  isCompactTabBar: boolean,
  elementHeight = 120
): number {
  if (isCompactTabBar) return MAX_COMPACT_TAB_DEPTH_SCALE;
  if (elementHeight < 42) return 0.34;
  if (elementHeight < 86) return 0.56;
  return isFlatBar ? 1.0 : 1.0;
}

export function refillSnowLevel(
  current: number,
  dtSeconds: number,
  targetMax = 0.78,
  ratePerSecond = 0.032
): number {
  if (!Number.isFinite(current) || current >= targetMax || dtSeconds <= 0) return current;
  return Math.min(targetMax, current + ratePerSecond * dtSeconds);
}

export function detectCompactTabBar(info: {
  height: number;
  width: number;
  buttonCount: number;
  hasTabBtnClass: boolean;
}): boolean {
  if (info.height <= 0 || info.height > 76) return false;
  if (info.width < 120) return false;
  return info.hasTabBtnClass || info.buttonCount >= 2;
}

export const SNOW_LEVELS_STORAGE_KEY = 'dream_arena_snow_levels_v1';
export const MAX_PERSISTED_SNOW_KEYS = 250;

export function serializeSnowLevels(levels: Record<string, number>): string {
  const sanitized: Record<string, number> = {};
  const entries = Object.entries(levels);
  const startIndex = Math.max(0, entries.length - MAX_PERSISTED_SNOW_KEYS);
  for (let i = startIndex; i < entries.length; i++) {
    const [key, value] = entries[i];
    if (!key || typeof value !== 'number' || !Number.isFinite(value)) continue;
    const clamped = Math.max(0, Math.min(1, value));
    sanitized[key] = Math.round(clamped * 1000) / 1000;
  }
  return JSON.stringify(sanitized);
}

export function deserializeSnowLevels(raw: string | null): Record<string, number> {
  if (!raw || typeof raw !== 'string') return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const result: Record<string, number> = {};
    const entries = Object.entries(parsed as Record<string, unknown>);
    const startIndex = Math.max(0, entries.length - MAX_PERSISTED_SNOW_KEYS);
    for (let i = startIndex; i < entries.length; i++) {
      const [key, value] = entries[i];
      if (!key || typeof value !== 'number' || !Number.isFinite(value)) continue;
      result[key] = Math.max(0, Math.min(1, value));
    }
    return result;
  } catch {
    return {};
  }
}

