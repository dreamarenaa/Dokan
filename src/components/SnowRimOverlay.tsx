import React, { useEffect, useRef } from 'react';
import {
  SNOW_RIM_INITIAL_ELAPSED,
  SNOW_RIM_TOTAL_SECONDS,
  SnowRimPoint,
  buildTopBorderPoints,
  computeSnowRimPaths,
  isEligibleTopBorderElement,
  parseCssColorAlpha,
} from '../lib/snowRimGeometry';
import {
  SHED_RATIO_PER_TAP,
  SNOW_LEVELS_STORAGE_KEY,
  SnowSurfaceRect,
  accumulateSnowLevel,
  buildShedParticlesForSurface,
  deserializeSnowLevels,
  detectCompactTabBar,
  emitSnowShed,
  getSnowDepthScale,
  refillSnowLevel,
  sampleSnowShakeOffset,
  serializeSnowLevels,
  setActiveSnowSurfaces,
  shedSnowLevel,
  subscribeSnowImpact,
  triggerSnowTapShake,
} from '../lib/snowPhysics';

interface SnowRimOverlayProps {
  enabled?: boolean;
}

interface TrackedTarget {
  el: HTMLElement;
  rL: number;
  rR: number;
  isFixedLayer: boolean;
  isFlatBar: boolean;
  isCompactTabBar: boolean;
  isCompactExplicit: boolean;
  seed: number;
  storageKey: string;
}

interface CachedGeometry {
  key: string;
  points: SnowRimPoint[];
}

interface AttachedRim {
  svg: SVGSVGElement;
  snow: SVGPathElement;
  shine: SVGPathElement;
  host: HTMLElement;
  attachedDirectly: boolean;
  lastPathKey: string;
  lastPosKey: string;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
const BASELINE_CARD_LEVEL = Math.min(0.65, SNOW_RIM_INITIAL_ELAPSED / SNOW_RIM_TOTAL_SECONDS);
const BASELINE_COMPACT_LEVEL = 0.42;
const TARGET_MAX_CARD_LEVEL = 0.78;
const TARGET_MAX_COMPACT_LEVEL = 0.56;
const REFILL_RATE_PER_SECOND = 0.042;
const MAX_SHED_PARTICLES_PER_TAP = 56;

let nextElementSeed = 1;
const elementSeedMap = new WeakMap<Element, number>();
const elementSnowLevelMap = new WeakMap<Element, number>();
const elementStorageKeyMap = new WeakMap<Element, string>();
const modifiedHostPositions = new WeakMap<HTMLElement, string>();

let persistedSnowLevels: Record<string, number> | null = null;
let snowPersistTimer: number | null = null;
let hasPendingSnowPersist = false;

function getPersistedSnowLevels(): Record<string, number> {
  if (persistedSnowLevels !== null) return persistedSnowLevels;
  try {
    const raw =
      typeof window !== 'undefined' && window.localStorage
        ? window.localStorage.getItem(SNOW_LEVELS_STORAGE_KEY)
        : null;
    persistedSnowLevels = deserializeSnowLevels(raw);
  } catch {
    persistedSnowLevels = {};
  }
  return persistedSnowLevels;
}

function flushSnowLevelsToStorage() {
  if (snowPersistTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(snowPersistTimer);
    snowPersistTimer = null;
  }
  if (!hasPendingSnowPersist || persistedSnowLevels === null) return;
  hasPendingSnowPersist = false;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(
        SNOW_LEVELS_STORAGE_KEY,
        serializeSnowLevels(persistedSnowLevels)
      );
    }
  } catch {
    // Ignore quota or storage restriction errors
  }
}

function scheduleSnowLevelsPersist() {
  hasPendingSnowPersist = true;
  if (typeof window === 'undefined' || snowPersistTimer !== null) return;
  snowPersistTimer = window.setTimeout(() => {
    snowPersistTimer = null;
    flushSnowLevelsToStorage();
  }, 400);
}

function hashStringToSeed(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return ((hash >>> 0) % 99991) + 1;
}

function getElementSeed(el: Element, storageKey?: string): number {
  if (storageKey) {
    const stable = hashStringToSeed(storageKey);
    elementSeedMap.set(el, stable);
    return stable;
  }
  let seed = elementSeedMap.get(el);
  if (!seed) {
    seed = nextElementSeed++;
    elementSeedMap.set(el, seed);
  }
  return seed;
}

function getElementSnowLevel(el: Element, isCompact: boolean, storageKey?: string): number {
  const key = storageKey ?? elementStorageKeyMap.get(el);
  let level = elementSnowLevelMap.get(el);
  if (level === undefined) {
    const store = getPersistedSnowLevels();
    if (key && typeof store[key] === 'number' && Number.isFinite(store[key])) {
      level = store[key];
    } else {
      level = isCompact ? BASELINE_COMPACT_LEVEL : BASELINE_CARD_LEVEL;
    }
    elementSnowLevelMap.set(el, level);
  }
  return level;
}

function setElementSnowLevel(el: Element, next: number, storageKey?: string) {
  const clamped = Math.max(0, Math.min(1, next));
  elementSnowLevelMap.set(el, clamped);
  const key = storageKey ?? elementStorageKeyMap.get(el);
  if (key) {
    const store = getPersistedSnowLevels();
    const prev = store[key];
    if (prev === undefined || Math.abs(prev - clamped) >= 0.004) {
      store[key] = clamped;
      scheduleSnowLevelsPersist();
    }
  }
}

function parseRadius(value: string): number {
  const n = parseFloat(value);
  return Number.isFinite(n) ? Math.max(0, n) : 0;
}

function isFixedOrStickySelfOrAncestor(el: HTMLElement, root: HTMLElement): boolean {
  let cur: HTMLElement | null = el;
  while (cur && cur !== root) {
    const pos = window.getComputedStyle(cur).position;
    if (pos === 'fixed' || pos === 'sticky') {
      return true;
    }
    cur = cur.parentElement;
  }
  return false;
}

function shouldSkipSubtree(el: HTMLElement): boolean {
  if (el.hasAttribute('data-snow-ignore')) return true;
  if (el.classList.contains('snow-rim-attached')) return true;
  const cls = typeof el.className === 'string' ? el.className : '';
  if (cls.includes('snow-rim-overlay') || cls.includes('animate-snowfall')) return true;
  if (el.id === 'tc-widget-root' || el.tagName === 'TC-ROOT') return true;
  return false;
}

function ensurePositionedHost(host: HTMLElement) {
  const pos = window.getComputedStyle(host).position;
  if (pos === 'static' && !modifiedHostPositions.has(host)) {
    modifiedHostPositions.set(host, host.style.position);
    host.style.position = 'relative';
  }
}

function findNearestScrollableHost(el: HTMLElement, root: HTMLElement): HTMLElement {
  let cur: HTMLElement | null = el.parentElement;
  while (cur && cur !== root && cur !== document.body) {
    const st = window.getComputedStyle(cur);
    const oy = st.overflowY;
    const ox = st.overflowX;
    if (oy === 'auto' || oy === 'scroll' || ox === 'auto' || ox === 'scroll') {
      return cur;
    }
    cur = cur.parentElement;
  }
  const mainEl = root.querySelector('main');
  if (mainEl instanceof HTMLElement && mainEl.contains(el)) {
    return mainEl;
  }
  return el.parentElement || root;
}

function resolveAttachHost(el: HTMLElement, root: HTMLElement): {
  host: HTMLElement;
  attachedDirectly: boolean;
} {
  const style = window.getComputedStyle(el);
  const tag = el.tagName.toUpperCase();
  const clipsChildren =
    style.overflowX === 'hidden' ||
    style.overflowX === 'clip' ||
    style.overflowY === 'hidden' ||
    style.overflowY === 'clip';

  // Non-clipped elements (and fixed bottom nav bars) hold their snow SVG directly as a child.
  if (!clipsChildren || tag === 'NAV') {
    ensurePositionedHost(el);
    return { host: el, attachedDirectly: true };
  }

  // Clipped elements (e.g. overflow-hidden cards) attach snow to the nearest scrollable ancestor
  // so it rides in the exact same native GPU scroll layer without clipping or elastic lag.
  const scrollHost = findNearestScrollableHost(el, root);
  ensurePositionedHost(scrollHost);
  return { host: scrollHost, attachedDirectly: false };
}

function createAttachedRim(
  seed: number,
  host: HTMLElement,
  attachedDirectly: boolean,
  isFixedLayer: boolean
): AttachedRim {
  const gradId = `snow-ice-rim-${seed}`;
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'snow-rim-attached');
  svg.setAttribute('data-snow-ignore', 'true');
  svg.setAttribute('aria-hidden', 'true');
  svg.style.position = 'absolute';
  svg.style.pointerEvents = 'none';
  svg.style.overflow = 'visible';
  svg.style.zIndex = isFixedLayer ? '60' : '25';
  svg.style.top = '-1px';
  svg.style.left = '-1px';
  svg.style.willChange = 'transform';

  const defs = document.createElementNS(SVG_NS, 'defs');
  const grad = document.createElementNS(SVG_NS, 'linearGradient');
  grad.setAttribute('id', gradId);
  grad.setAttribute('x1', '0');
  grad.setAttribute('y1', '0');
  grad.setAttribute('x2', '0');
  grad.setAttribute('y2', '1');

  const stops: Array<[string, string]> = [
    ['0%', '#ffffff'],
    ['48%', '#f6fbff'],
    ['82%', '#dcebf7'],
    ['100%', '#b9d1e6'],
  ];
  for (const [offset, color] of stops) {
    const stop = document.createElementNS(SVG_NS, 'stop');
    stop.setAttribute('offset', offset);
    stop.setAttribute('stop-color', color);
    grad.appendChild(stop);
  }
  defs.appendChild(grad);
  svg.appendChild(defs);

  const snow = document.createElementNS(SVG_NS, 'path');
  snow.setAttribute('fill', `url(#${gradId})`);

  const shine = document.createElementNS(SVG_NS, 'path');
  shine.setAttribute('fill', 'none');
  shine.setAttribute('stroke', '#ffffff');
  shine.setAttribute('stroke-width', '0.95');
  shine.setAttribute('stroke-linecap', 'round');

  svg.appendChild(snow);
  svg.appendChild(shine);
  host.appendChild(svg);

  return {
    svg,
    snow,
    shine,
    host,
    attachedDirectly,
    lastPathKey: '',
    lastPosKey: '',
  };
}

function isHiddenOrDisabled(style: CSSStyleDeclaration): boolean {
  return (
    style.display === 'none' ||
    style.visibility === 'hidden' ||
    parseFloat(style.opacity || '1') < 0.15
  );
}

function scanTopBorderElements(root: HTMLElement): {
  targets: TrackedTarget[];
  contentBottomClip: number;
} {
  const vh = window.innerHeight;
  const vw = window.innerWidth;
  const targets: TrackedTarget[] = [];
  const seen = new Set<HTMLElement>();
  const keyCounters = new Map<string, number>();
  const pathname =
    typeof window !== 'undefined' && window.location
      ? window.location.pathname || '/'
      : '/';
  let contentBottomClip = vh;

  const navEl = root.querySelector('nav');
  if (navEl instanceof HTMLElement) {
    const navRect = navEl.getBoundingClientRect();
    if (navRect.height > 20 && navRect.top < vh && navRect.top > vh * 0.5) {
      contentBottomClip = Math.min(contentBottomClip, navRect.top);
    }
  }

  const pushTarget = (
    el: HTMLElement,
    explicitMode: string | null,
    isBarTag: boolean
  ) => {
    if (seen.has(el) || !el.isConnected) return;
    if (el.classList.contains('tier-tab-btn')) return;
    if (shouldSkipSubtree(el)) return;
    if (el.closest('[data-snow-ignore], #tc-widget-root, tc-root')) return;

    const rect = el.getBoundingClientRect();
    const minW = explicitMode ? 44 : 88;
    const minH = explicitMode ? 22 : 34;
    if (rect.width < minW || rect.height < minH) return;

    // Keep off-screen DOM elements attached too so native scrolling reveals snow immediately!
    const style = window.getComputedStyle(el);
    if (isHiddenOrDisabled(style)) return;

    const borderTopWidth = parseFloat(style.borderTopWidth) || 0;
    if (!explicitMode && borderTopWidth < 0.5) return;

    const isFixed = isFixedOrStickySelfOrAncestor(el, root);
    const isFixedFullWidthBar = isFixed && rect.width >= vw * 0.7;

    if (!explicitMode) {
      const borderTopStyle = style.borderTopStyle;
      const borderTopAlpha = parseCssColorAlpha(style.borderTopColor);
      const hasSideOrBottomBorder =
        ((parseFloat(style.borderLeftWidth) || 0) >= 0.5 &&
          style.borderLeftStyle !== 'none' &&
          parseCssColorAlpha(style.borderLeftColor) > 0.01) ||
        ((parseFloat(style.borderRightWidth) || 0) >= 0.5 &&
          style.borderRightStyle !== 'none' &&
          parseCssColorAlpha(style.borderRightColor) > 0.01) ||
        ((parseFloat(style.borderBottomWidth) || 0) >= 0.5 &&
          style.borderBottomStyle !== 'none' &&
          parseCssColorAlpha(style.borderBottomColor) > 0.01);

      const eligible = isEligibleTopBorderElement({
        width: rect.width,
        height: rect.height,
        borderTopWidth,
        borderTopStyle,
        borderTopAlpha,
        hasSideOrBottomBorder,
        isBarTag,
        isFixedFullWidthBar,
        tagName: el.tagName.toUpperCase(),
        opacity: parseFloat(style.opacity || '1'),
        visibility: style.visibility,
        display: style.display,
      });

      if (!eligible) return;
    }

    const rL = parseRadius(style.borderTopLeftRadius);
    const rR = parseRadius(style.borderTopRightRadius);
    const isFlatBar = (isBarTag || isFixedFullWidthBar) && rL < 2 && rR < 2;

    const isCompactExplicit =
      explicitMode === 'badge' ||
      explicitMode === 'pill' ||
      explicitMode === 'tab' ||
      explicitMode === 'button' ||
      explicitMode === 'tab-bar';

    const hasTabBtnClass = el.querySelector('.tab-btn') !== null;
    const buttonCount =
      rect.height <= 76 ? el.querySelectorAll(':scope > button').length : 0;
    const isCompactTabBar =
      explicitMode === 'tab-bar' ||
      detectCompactTabBar({
        height: rect.height,
        width: rect.width,
        buttonCount,
        hasTabBtnClass,
      });

    const tagUpper = el.tagName.toUpperCase();
    const keyScope = isFixed && tagUpper === 'NAV' ? 'global' : pathname;
    const bucketKey = `${keyScope}|${tagUpper}|${explicitMode || (isBarTag ? 'bar' : 'auto')}`;
    const bucketIdx = keyCounters.get(bucketKey) ?? 0;
    keyCounters.set(bucketKey, bucketIdx + 1);
    const storageKey = `${bucketKey}|${bucketIdx}`;
    elementStorageKeyMap.set(el, storageKey);

    seen.add(el);
    targets.push({
      el,
      rL,
      rR,
      isFixedLayer: isFixed,
      isFlatBar,
      isCompactTabBar,
      isCompactExplicit,
      seed: getElementSeed(el, storageKey),
      storageKey,
    });
  };

  // 1. Explicit curated targets (badges, pills, back buttons, tabs, Disconnect Wallet, Direct support, cards)
  const explicitEls = root.querySelectorAll<HTMLElement>('[data-snow-rim]');
  for (let i = 0; i < explicitEls.length; i++) {
    const el = explicitEls[i];
    pushTarget(el, el.getAttribute('data-snow-rim') || 'card', el.tagName === 'NAV');
  }

  // 2. Named semantic cards / bars / links (excluding tournament selector tabs)
  const namedEls = root.querySelectorAll<HTMLElement>(
    'nav, a.admin-card, a[href="/support"], .back-btn-pill, .support-badge-pill, .faq-item, .finance-hub, .white-box'
  );
  for (let i = 0; i < namedEls.length; i++) {
    const el = namedEls[i];
    const tag = el.tagName.toUpperCase();
    const isBar = tag === 'NAV' || tag === 'HEADER' || tag === 'FOOTER';
    const mode =
      el.classList.contains('back-btn-pill')
        ? 'pill'
        : el.classList.contains('support-badge-pill')
        ? 'badge'
        : el.matches('a[href="/support"]')
        ? 'pill'
        : el.classList.contains('admin-card') ||
          el.classList.contains('faq-item') ||
          el.classList.contains('finance-hub') ||
          el.classList.contains('white-box')
        ? 'card'
        : null;
    pushTarget(el, mode, isBar);
  }

  // 3. Automatic discovery for remaining visible border-top containers inside <main>
  const autoEls = root.querySelectorAll<HTMLElement>(
    'main article, main section, main div:not([data-no-snow]), main aside'
  );
  for (let i = 0; i < autoEls.length; i++) {
    const el = autoEls[i];
    const tag = el.tagName.toUpperCase();
    if (tag === 'BUTTON' || tag === 'NAV' || tag === 'HEADER' || tag === 'FOOTER' || tag === 'A') {
      continue;
    }
    if (
      el.classList.contains('badge') ||
      el.classList.contains('btn') ||
      el.classList.contains('no-snow')
    ) {
      continue;
    }
    pushTarget(el, null, false);
  }

  return { targets, contentBottomClip };
}

export default function SnowRimOverlay({ enabled = true }: SnowRimOverlayProps) {
  const trackerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!enabled) {
      setActiveSnowSurfaces([]);
      return;
    }

    const root = document.getElementById('root');
    const tracker = trackerRef.current;
    if (!root || !tracker) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const attachedRims = new Map<HTMLElement, AttachedRim>();
    const geometryCache = new WeakMap<HTMLElement, CachedGeometry>();
    const dirtyPaths = new Set<HTMLElement>();

    let rafId = 0;
    let lastScanTime = 0;
    let lastTickTime = performance.now();
    let needsScan = true;
    let isPaused = document.hidden;
    let currentTargets: TrackedTarget[] = [];
    let currentClipBottom = window.innerHeight;
    let currentSurfaces: SnowSurfaceRect[] = [];
    let lastAvgLevel = BASELINE_CARD_LEVEL;
    let lastPathname = typeof window !== 'undefined' ? window.location.pathname || '/' : '/';
    let settleUntilMs = performance.now() + 750;

    const removeRim = (el: HTMLElement) => {
      const entry = attachedRims.get(el);
      if (entry) {
        entry.svg.remove();
        attachedRims.delete(el);
      }
    };

    const syncDOM = (forcePaths: boolean, nowMs: number) => {
      if (needsScan) {
        const result = scanTopBorderElements(root);
        currentTargets = result.targets;
        currentClipBottom = result.contentBottomClip;
        needsScan = false;
        lastScanTime = nowMs;
      }

      const vh = window.innerHeight;
      const vw = window.innerWidth;
      const shake = prefersReducedMotion
        ? { x: 0, y: 0, active: false }
        : sampleSnowShakeOffset(nowMs);

      const seen = new Set<HTMLElement>();
      const nextSurfaces: SnowSurfaceRect[] = [];
      let levelSum = 0;

      for (let i = 0; i < currentTargets.length; i++) {
        const target = currentTargets[i];
        const {
          el,
          rL,
          rR,
          isFixedLayer,
          isFlatBar,
          isCompactTabBar,
          isCompactExplicit,
          seed,
        } = target;

        if (!el.isConnected) continue;

        const rect = el.getBoundingClientRect();
        if (rect.width < 20 || rect.height < 18) continue;

        seen.add(el);

        const isCompact = isCompactTabBar || isCompactExplicit || rect.height < 42;
        const maxBottom = isFixedLayer ? vh : currentClipBottom;
        if (rect.top > 4 && rect.top <= maxBottom + 4 && rect.right > 0 && rect.left < vw) {
          nextSurfaces.push({
            el,
            left: rect.left,
            right: rect.right,
            top: rect.top,
            width: rect.width,
            height: rect.height,
            isCompactTabBar: isCompact,
            isFixedLayer,
          });
        }

        const { host, attachedDirectly } = resolveAttachHost(el, root);
        let entry = attachedRims.get(el);
        if (!entry || entry.host !== host || entry.attachedDirectly !== attachedDirectly) {
          if (entry) entry.svg.remove();
          entry = createAttachedRim(seed, host, attachedDirectly, isFixedLayer);
          attachedRims.set(el, entry);
        }

        const w = Math.round(rect.width * 2) / 2;
        const h = Math.round(rect.height * 2) / 2;

        // Keep attached SVG locked inside its native coordinate system
        if (attachedDirectly) {
          const posKey = `d|${w}|${h}`;
          if (entry.lastPosKey !== posKey) {
            entry.lastPosKey = posKey;
            entry.svg.style.left = '-1px';
            entry.svg.style.top = '-1px';
            entry.svg.setAttribute('width', String(w));
            entry.svg.setAttribute('height', '16');
          }
        } else {
          const hostRect = host.getBoundingClientRect();
          const localLeft = Math.round((rect.left - hostRect.left + host.scrollLeft - 1) * 2) / 2;
          const localTop = Math.round((rect.top - hostRect.top + host.scrollTop - 1) * 2) / 2;
          const posKey = `h|${localLeft}|${localTop}|${w}`;
          if (entry.lastPosKey !== posKey) {
            entry.lastPosKey = posKey;
            entry.svg.style.left = `${localLeft}px`;
            entry.svg.style.top = `${localTop}px`;
            entry.svg.setAttribute('width', String(w));
            entry.svg.setAttribute('height', '16');
          }
        }

        if (shake.active) {
          entry.svg.style.transform = `translate3d(${shake.x.toFixed(2)}px, ${shake.y.toFixed(2)}px, 0)`;
        } else if (entry.svg.style.transform !== '') {
          entry.svg.style.transform = '';
        }

        const level = getElementSnowLevel(el, isCompact, target.storageKey);
        levelSum += level;
        const quantizedLevel = Math.round(level * 40) / 40;

        const geomKey = `${w}|${h}|${Math.round(rL)}|${Math.round(rR)}|${isFlatBar ? 1 : 0}`;
        let cached = geometryCache.get(el);
        if (!cached || cached.key !== geomKey) {
          cached = {
            key: geomKey,
            points: buildTopBorderPoints(w, h, rL, rR, seed, isFlatBar),
          };
          geometryCache.set(el, cached);
        }

        const pathKey = `${geomKey}|${quantizedLevel}|${isCompact ? 1 : 0}`;
        if (forcePaths || dirtyPaths.has(el) || entry.lastPathKey !== pathKey) {
          dirtyPaths.delete(el);
          entry.lastPathKey = pathKey;

          const depthScale = getSnowDepthScale(isFlatBar, isCompactTabBar, rect.height);
          const paths = computeSnowRimPaths(
            cached.points,
            level * SNOW_RIM_TOTAL_SECONDS,
            SNOW_RIM_TOTAL_SECONDS,
            !isFlatBar,
            depthScale
          );

          entry.svg.style.opacity = String(isCompact ? paths.rimOpacity * 0.92 : paths.rimOpacity);
          entry.snow.setAttribute('d', paths.snowPath);
          entry.shine.setAttribute('d', paths.shinePath);
          entry.shine.style.opacity = String(
            isCompact ? paths.shineOpacity * 0.78 : paths.shineOpacity
          );
        }
      }

      for (const el of Array.from(attachedRims.keys())) {
        if (!seen.has(el) || !el.isConnected) {
          removeRim(el);
        }
      }

      currentSurfaces = nextSurfaces;
      setActiveSnowSurfaces(nextSurfaces);

      if (seen.size > 0) {
        lastAvgLevel = levelSum / seen.size;
      }

      tracker.setAttribute('data-rim-count', String(attachedRims.size));
      tracker.setAttribute(
        'data-rim-elapsed',
        String(Math.round(lastAvgLevel * SNOW_RIM_TOTAL_SECONDS))
      );
    };

    const unsubscribeImpact = subscribeSnowImpact(({ el, strength }) => {
      const target = currentTargets.find((t) => t.el === el);
      const isCompact = Boolean(
        target && (target.isCompactTabBar || target.isCompactExplicit)
      );
      const current = getElementSnowLevel(el, isCompact, target?.storageKey);
      const increment = (isCompact ? 0.015 : 0.026) * Math.max(0.5, Math.min(1.5, strength));
      const next = accumulateSnowLevel(current, increment);
      if (next !== current) {
        setElementSnowLevel(el, next, target?.storageKey);
        dirtyPaths.add(el);
      }
    });

    const onPointerDown = () => {
      const nowMs = performance.now();
      if (!triggerSnowTapShake(nowMs)) return;

      const shedParticles = [];
      for (let i = 0; i < currentSurfaces.length; i++) {
        if (shedParticles.length >= MAX_SHED_PARTICLES_PER_TAP) break;
        const surface = currentSurfaces[i];
        const current = getElementSnowLevel(surface.el, surface.isCompactTabBar);
        const { next, shedAmount } = shedSnowLevel(current, SHED_RATIO_PER_TAP);
        if (shedAmount > 0.002) {
          setElementSnowLevel(surface.el, next);
          dirtyPaths.add(surface.el);
          const created = buildShedParticlesForSurface(surface, shedAmount);
          for (
            let j = 0;
            j < created.length && shedParticles.length < MAX_SHED_PARTICLES_PER_TAP;
            j++
          ) {
            shedParticles.push(created[j]);
          }
        }
      }
      if (shedParticles.length > 0) {
        emitSnowShed(shedParticles);
      }
    };

    const onScrollPublishOnly = () => {
      // Attached snow SVG children move natively with zero JS scroll chasing.
      // Only refresh collision surface rects softly so falling flakes hit scrolled positions accurately.
      const vh = window.innerHeight;
      const vw = window.innerWidth;
      const nextSurfaces: SnowSurfaceRect[] = [];
      for (let i = 0; i < currentTargets.length; i++) {
        const target = currentTargets[i];
        if (!target.el.isConnected) continue;
        const rect = target.el.getBoundingClientRect();
        const maxBottom = target.isFixedLayer ? vh : currentClipBottom;
        if (rect.top > 4 && rect.top <= maxBottom + 4 && rect.right > 0 && rect.left < vw) {
          nextSurfaces.push({
            el: target.el,
            left: rect.left,
            right: rect.right,
            top: rect.top,
            width: rect.width,
            height: rect.height,
            isCompactTabBar:
              target.isCompactTabBar || target.isCompactExplicit || rect.height < 42,
            isFixedLayer: target.isFixedLayer,
          });
        }
      }
      currentSurfaces = nextSurfaces;
      setActiveSnowSurfaces(nextSurfaces);
    };

    const onResize = () => {
      needsScan = true;
      syncDOM(false, performance.now());
    };

    const onVisibilityChange = () => {
      isPaused = document.hidden;
      if (isPaused) {
        flushSnowLevelsToStorage();
      } else {
        lastTickTime = performance.now();
        lastScanTime = 0;
        needsScan = true;
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const onPageExit = () => {
      flushSnowLevelsToStorage();
    };

    const tick = (nowMs: number) => {
      if (isPaused) return;
      const dtSeconds = Math.min(0.25, Math.max(0, (nowMs - lastTickTime) / 1000));
      lastTickTime = nowMs;

      // Gently refill snow back up after tap-to-shed so rims naturally recover
      if (dtSeconds > 0) {
        for (let i = 0; i < currentTargets.length; i++) {
          const t = currentTargets[i];
          const isCompact = t.isCompactTabBar || t.isCompactExplicit;
          const targetMax = isCompact ? TARGET_MAX_COMPACT_LEVEL : TARGET_MAX_CARD_LEVEL;
          const prev = getElementSnowLevel(t.el, isCompact, t.storageKey);
          if (prev < targetMax) {
            const next = refillSnowLevel(prev, dtSeconds, targetMax, REFILL_RATE_PER_SECOND);
            if (next !== prev) {
              setElementSnowLevel(t.el, next, t.storageKey);
              if (Math.round(next * 40) !== Math.round(prev * 40)) {
                dirtyPaths.add(t.el);
              }
            }
          }
        }
      }

      const activePathname = typeof window !== 'undefined' ? window.location.pathname || '/' : '/';
      if (activePathname !== lastPathname) {
        lastPathname = activePathname;
        flushSnowLevelsToStorage();
        needsScan = true;
        settleUntilMs = nowMs + 750;
      }

      if (nowMs - lastScanTime > 850) {
        needsScan = true;
      }

      const settling = nowMs < settleUntilMs;
      const shakeActive = !prefersReducedMotion && sampleSnowShakeOffset(nowMs).active;
      if (needsScan || dirtyPaths.size > 0 || shakeActive || settling) {
        syncDOM(false, nowMs);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    const mutationObserver = new MutationObserver((mutations) => {
      for (let i = 0; i < mutations.length; i++) {
        const m = mutations[i];
        const target = m.target;
        if (target instanceof Element && target.closest('.snow-rim-attached')) continue;
        needsScan = true;
        return;
      }
    });
    mutationObserver.observe(root, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class'],
    });

    const resizeObserver = new ResizeObserver(() => {
      needsScan = true;
    });
    resizeObserver.observe(root);

    window.addEventListener('scroll', onScrollPublishOnly, { capture: true, passive: true });
    window.addEventListener('resize', onResize, { passive: true });
    window.addEventListener('pointerdown', onPointerDown, { capture: true, passive: true });
    window.addEventListener('pagehide', onPageExit);
    window.addEventListener('beforeunload', onPageExit);
    document.addEventListener('visibilitychange', onVisibilityChange);

    syncDOM(true, performance.now());
    rafId = window.requestAnimationFrame(tick);

    return () => {
      flushSnowLevelsToStorage();
      window.cancelAnimationFrame(rafId);
      unsubscribeImpact();
      window.removeEventListener('scroll', onScrollPublishOnly, { capture: true });
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointerdown', onPointerDown, { capture: true });
      window.removeEventListener('pagehide', onPageExit);
      window.removeEventListener('beforeunload', onPageExit);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      mutationObserver.disconnect();
      resizeObserver.disconnect();
      for (const el of Array.from(attachedRims.keys())) {
        removeRim(el);
      }
      attachedRims.clear();
      setActiveSnowSurfaces([]);
    };
  }, [enabled]);

  if (!enabled) return null;

  return (
    <div
      ref={trackerRef}
      data-testid="snow-rim-overlay"
      data-snow-ignore="true"
      className="snow-rim-overlay pointer-events-none hidden"
      aria-hidden="true"
    />
  );
}
