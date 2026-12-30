export interface SnowRimPoint {
  x: number;
  y: number;
  nx: number;
  ny: number;
  start: number;
  depth: number;
}

export interface SnowRimPaths {
  snowPath: string;
  shinePath: string;
  rimOpacity: number;
  shineOpacity: number;
}

export interface TopBorderStyleInfo {
  width: number;
  height: number;
  borderTopWidth: number;
  borderTopStyle: string;
  borderTopAlpha: number;
  hasSideOrBottomBorder: boolean;
  isBarTag: boolean;
  isFixedFullWidthBar: boolean;
  tagName: string;
  opacity: number;
  visibility: string;
  display: string;
}

export const SNOW_RIM_TOTAL_SECONDS = 240;
export const SNOW_RIM_INITIAL_ELAPSED = 118;

export function clamp(x: number): number {
  return Math.max(0, Math.min(1, x));
}

export function smooth(x: number): number {
  const c = clamp(x);
  return c * c * (3 - 2 * c);
}

/**
 * Generates a deterministic phase offset from a numeric seed so neighboring
 * cards get natural, slightly varied snow mound profiles.
 */
function phaseFromSeed(seed: number): number {
  const s = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return (s - Math.floor(s)) * Math.PI * 2;
}

/**
 * Builds sample points and outward normals along an element's top border,
 * accurately wrapping around both top-left and top-right rounded corners.
 */
export function buildTopBorderPoints(
  width: number,
  height: number,
  topLeftRadius: number,
  topRightRadius: number,
  seed = 0,
  isFlatBar = false
): SnowRimPoint[] {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 4 || height <= 4) {
    return [];
  }

  const maxR = Math.min(width / 4, height / 2);
  const rL = isFlatBar ? 0 : Math.max(0, Math.min(topLeftRadius || 0, maxR));
  const rR = isFlatBar ? 0 : Math.max(0, Math.min(topRightRadius || 0, maxR));

  const raw: Array<{ x: number; y: number; nx: number; ny: number }> = [];

  if (rL >= 2 || rR >= 2) {
    const cornerSteps = 20;
    const leadSteps = 5;

    if (rL >= 2) {
      const leadLen = Math.min(5, Math.max(0, height - rL - 1));
      for (let i = 0; i < leadSteps; i++) {
        const y = rL + leadLen - (leadLen * i) / Math.max(1, leadSteps - 1);
        raw.push({ x: 0.5, y, nx: -1, ny: 0 });
      }
      for (let i = 0; i <= cornerSteps; i++) {
        const a = Math.PI + (i / cornerSteps) * (Math.PI / 2);
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        raw.push({
          x: rL + ca * (rL - 0.5),
          y: rL + sa * (rL - 0.5),
          nx: ca,
          ny: sa,
        });
      }
    } else {
      raw.push({ x: 0.5, y: 0.5, nx: 0, ny: -1 });
    }

    const spanStart = Math.max(0.5, rL);
    const spanEnd = Math.min(width - 0.5, width - rR);
    const span = Math.max(0, spanEnd - spanStart);
    const topSteps = Math.max(2, Math.min(120, Math.ceil(span / 4)));
    for (let i = 1; i < topSteps; i++) {
      raw.push({
        x: spanStart + (span * i) / topSteps,
        y: 0.5,
        nx: 0,
        ny: -1,
      });
    }

    if (rR >= 2) {
      for (let i = 0; i <= cornerSteps; i++) {
        const a = 1.5 * Math.PI + (i / cornerSteps) * (Math.PI / 2);
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        raw.push({
          x: width - rR + ca * (rR - 0.5),
          y: rR + sa * (rR - 0.5),
          nx: ca,
          ny: sa,
        });
      }
      const leadLen = Math.min(5, Math.max(0, height - rR - 1));
      for (let i = 1; i <= leadSteps; i++) {
        const y = rR + (leadLen * i) / leadSteps;
        raw.push({ x: width - 0.5, y, nx: 1, ny: 0 });
      }
    } else {
      raw.push({ x: width - 0.5, y: 0.5, nx: 0, ny: -1 });
    }
  } else {
    const steps = Math.max(12, Math.min(140, Math.ceil(width / 6)));
    for (let i = 0; i <= steps; i++) {
      raw.push({
        x: (width * i) / steps,
        y: 0.5,
        nx: 0,
        ny: -1,
      });
    }
  }

  const phase = seed === 0 ? 0 : phaseFromSeed(seed);
  const lastIdx = Math.max(1, raw.length - 1);

  return raw.map((pt, i) => {
    const t = i / lastIdx;
    const start =
      0.03 +
      0.14 * (0.5 + 0.5 * Math.sin(t * 23 + 1.3 + phase)) +
      0.1 * (0.5 + 0.5 * Math.sin(t * 49 + 2 + phase * 1.3));
    const depth =
      5.8 +
      1.6 * Math.sin(t * 21 + phase * 0.7) +
      1.15 * Math.sin(t * 43 + 1 + phase * 1.1) +
      0.55 * Math.sin(t * 103 + 2 + phase * 1.7);

    return {
      x: pt.x,
      y: pt.y,
      nx: pt.nx,
      ny: pt.ny,
      start,
      depth,
    };
  });
}

/**
 * Joins an ordered polyline into a smooth quadratic Bezier SVG path string.
 */
export function buildCurvePath(arr: Array<[number, number]>, move = true): string {
  if (!arr.length) return '';
  let d = move ? `M${arr[0][0].toFixed(2)},${arr[0][1].toFixed(2)}` : `L${arr[0][0].toFixed(2)},${arr[0][1].toFixed(2)}`;
  for (let i = 1; i < arr.length - 1; i++) {
    const a = arr[i];
    const b = arr[i + 1];
    const mx = ((a[0] + b[0]) / 2).toFixed(2);
    const my = ((a[1] + b[1]) / 2).toFixed(2);
    d += ` Q${a[0].toFixed(2)},${a[1].toFixed(2)} ${mx},${my}`;
  }
  const end = arr[arr.length - 1];
  return d + ` L${end[0].toFixed(2)},${end[1].toFixed(2)}`;
}

/**
 * Computes the snow cap polygon path, specular highlight path, and fade opacities
 * at the given elapsed accumulation time (0..totalSeconds).
 */
export function computeSnowRimPaths(
  points: SnowRimPoint[],
  elapsedSeconds: number,
  totalSeconds = SNOW_RIM_TOTAL_SECONDS,
  taperEdges = true,
  depthScale = 1
): SnowRimPaths {
  if (points.length < 2) {
    return { snowPath: '', shinePath: '', rimOpacity: 0, shineOpacity: 0 };
  }

  const p = clamp(elapsedSeconds / Math.max(1, totalSeconds));
  const outer: Array<[number, number]> = [];
  const inner: Array<[number, number]> = [];
  const high: Array<[number, number]> = [];
  const lastIdx = points.length - 1;

  for (let i = 0; i < points.length; i++) {
    const v = points[i];
    const t = i / lastIdx;
    const local = smooth((p - v.start) / Math.max(0.001, 1 - v.start));
    const edge = taperEdges ? smooth(t / 0.055) * smooth((1 - t) / 0.055) : 1;
    const depth = v.depth * depthScale * local * edge;
    const inside = 1.7 * depthScale * local * edge;

    outer.push([v.x + v.nx * depth, v.y + v.ny * depth]);
    inner.push([v.x - v.nx * inside, v.y - v.ny * inside]);
    high.push([v.x + v.nx * depth * 0.7, v.y + v.ny * depth * 0.7]);
  }

  const snowPath = buildCurvePath(outer, true) + buildCurvePath(inner.reverse(), false) + ' Z';
  const shinePath = buildCurvePath(high, true);

  return {
    snowPath,
    shinePath,
    rimOpacity: smooth(p / 0.07),
    shineOpacity: smooth(p / 0.3) * 0.65,
  };
}

/**
 * Parses alpha from computed CSS color strings like `rgb(...)` or `rgba(...)`.
 */
export function parseCssColorAlpha(color: string): number {
  if (!color) return 0;
  const trimmed = color.trim().toLowerCase();
  if (trimmed === 'transparent') return 0;

  // Match rgb/rgba with comma or slash syntax
  const rgbaComma = trimmed.match(/^rgba?\([^,]+,[^,]+,[^,]+,\s*([0-9.]+)\s*\)$/);
  if (rgbaComma) return parseFloat(rgbaComma[1]) || 0;

  const rgbaSlash = trimmed.match(/\/\s*([0-9.]+%?)\s*\)$/);
  if (rgbaSlash) {
    const v = rgbaSlash[1];
    return v.endsWith('%') ? (parseFloat(v) || 0) / 100 : parseFloat(v) || 0;
  }

  if (trimmed.startsWith('rgb(') || trimmed.startsWith('color(') || trimmed.startsWith('oklab(') || trimmed.startsWith('oklch(')) {
    return 1;
  }

  return 1;
}

const IGNORED_TAGS = new Set([
  'SVG',
  'PATH',
  'CIRCLE',
  'RECT',
  'LINE',
  'POLYLINE',
  'POLYGON',
  'DEFS',
  'G',
  'INPUT',
  'TEXTAREA',
  'SELECT',
  'OPTION',
  'SCRIPT',
  'STYLE',
  'LINK',
  'META',
  'CANVAS',
  'IMG',
  'SPAN',
  'I',
  'EM',
  'STRONG',
  'SMALL',
  'CODE',
  'LABEL',
]);

/**
 * Decides whether a measured DOM element represents a real component surface
 * with a visible top border that should receive the curved snow rim.
 */
export function isEligibleTopBorderElement(info: TopBorderStyleInfo): boolean {
  if (IGNORED_TAGS.has(info.tagName.toUpperCase())) return false;
  if (info.display === 'none' || info.visibility === 'hidden' || info.opacity < 0.15) return false;
  if (info.borderTopWidth < 0.5 || info.borderTopStyle === 'none' || info.borderTopStyle === 'hidden') return false;
  if (info.borderTopAlpha <= 0.01) return false;
  if (info.width < 88 || info.height < 34) return false;

  // Keep full-width bars (nav/header/footer/fixed bars) even if they only have border-top,
  // while skipping interior single-sided horizontal divider lines inside cards.
  if (!info.hasSideOrBottomBorder && !info.isBarTag && !info.isFixedFullWidthBar) {
    return false;
  }

  return true;
}
