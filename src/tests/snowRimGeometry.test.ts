import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SNOW_RIM_TOTAL_SECONDS,
  clamp,
  smooth,
  buildTopBorderPoints,
  buildCurvePath,
  computeSnowRimPaths,
  parseCssColorAlpha,
  isEligibleTopBorderElement,
} from '../lib/snowRimGeometry';

test('clamp and smooth behave properly at boundaries and midpoint', () => {
  assert.equal(clamp(-1), 0);
  assert.equal(clamp(0.42), 0.42);
  assert.equal(clamp(2.5), 1);

  assert.equal(smooth(0), 0);
  assert.equal(smooth(0.5), 0.5);
  assert.equal(smooth(1), 1);
  assert.ok(smooth(0.25) < 0.25);
  assert.ok(smooth(0.75) > 0.75);
});

test('buildTopBorderPoints wraps rounded top corners and straight edge', () => {
  const pts = buildTopBorderPoints(320, 180, 26, 26, 1, false);
  assert.ok(pts.length > 50);

  // First point sits on the left side slightly below corner radius with outward normal (-1, 0)
  assert.equal(pts[0].nx, -1);
  assert.equal(pts[0].ny, 0);

  // Middle point sits on the flat top border with upward outward normal (0, -1)
  const mid = pts[Math.floor(pts.length / 2)];
  assert.equal(mid.ny, -1);
  assert.ok(Math.abs(mid.y - 0.5) < 0.01);

  // Last point sits on the right side with outward normal (1, 0)
  const last = pts[pts.length - 1];
  assert.equal(last.nx, 1);
  assert.equal(last.ny, 0);
});

test('buildTopBorderPoints handles flat bars and pill radius clamping', () => {
  const flatPts = buildTopBorderPoints(390, 72, 0, 0, 2, true);
  assert.ok(flatPts.length >= 12);
  assert.equal(flatPts[0].x, 0);
  assert.equal(flatPts[flatPts.length - 1].x, 390);
  assert.ok(flatPts.every((p) => p.nx === 0 && p.ny === -1));

  // Pill button: 9999px radius clamped to height / 2 = 28
  const pillPts = buildTopBorderPoints(300, 56, 9999, 9999, 3, false);
  assert.ok(pillPts.length > 40);
  assert.ok(pillPts.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)));
});

test('buildTopBorderPoints rejects degenerate dimensions', () => {
  assert.deepEqual(buildTopBorderPoints(0, 100, 10, 10), []);
  assert.deepEqual(buildTopBorderPoints(100, NaN, 10, 10), []);
});

test('computeSnowRimPaths accumulates smoothly from 0 to TOTAL', () => {
  const pts = buildTopBorderPoints(320, 160, 24, 24, 5, false);

  const start = computeSnowRimPaths(pts, 0, SNOW_RIM_TOTAL_SECONDS);
  assert.equal(start.rimOpacity, 0);
  assert.equal(start.shineOpacity, 0);
  assert.ok(start.snowPath.endsWith(' Z'));

  const mid = computeSnowRimPaths(pts, 120, SNOW_RIM_TOTAL_SECONDS);
  assert.equal(mid.rimOpacity, 1);
  assert.ok(mid.shineOpacity > 0.6);

  const end = computeSnowRimPaths(pts, SNOW_RIM_TOTAL_SECONDS, SNOW_RIM_TOTAL_SECONDS);
  assert.equal(end.rimOpacity, 1);
  assert.equal(end.shineOpacity, 0.65);
  assert.ok(end.shinePath.startsWith('M'));
  assert.notEqual(mid.snowPath, end.snowPath);
});

test('buildCurvePath emits valid SVG path syntax', () => {
  assert.equal(buildCurvePath([]), '');
  const d = buildCurvePath([
    [0, 0],
    [10, -4],
    [20, -2],
    [30, 0],
  ]);
  assert.ok(d.startsWith('M0.00,0.00'));
  assert.ok(d.includes(' Q'));
  assert.ok(d.endsWith(' L30.00,0.00'));
});

test('parseCssColorAlpha handles rgb, rgba, slash syntax, and transparent', () => {
  assert.equal(parseCssColorAlpha('transparent'), 0);
  assert.equal(parseCssColorAlpha('rgba(255, 255, 255, 0.06)'), 0.06);
  assert.equal(parseCssColorAlpha('rgb(255, 255, 255)'), 1);
  assert.equal(parseCssColorAlpha('rgb(255 255 255 / 6%)'), 0.06);
  assert.equal(parseCssColorAlpha('oklab(1 0 0 / 0.15)'), 0.15);
  assert.equal(parseCssColorAlpha('rgba(0, 0, 0, 0)'), 0);
});

test('isEligibleTopBorderElement keeps cards and nav bars, skips interior dividers and tiny chips', () => {
  // Bottom nav with only border-top
  assert.equal(
    isEligibleTopBorderElement({
      width: 390,
      height: 76,
      borderTopWidth: 1,
      borderTopStyle: 'solid',
      borderTopAlpha: 0.06,
      hasSideOrBottomBorder: false,
      isBarTag: true,
      isFixedFullWidthBar: true,
      tagName: 'NAV',
      opacity: 1,
      visibility: 'visible',
      display: 'flex',
    }),
    true
  );

  // Rounded card with full border
  assert.equal(
    isEligibleTopBorderElement({
      width: 340,
      height: 180,
      borderTopWidth: 1,
      borderTopStyle: 'solid',
      borderTopAlpha: 0.05,
      hasSideOrBottomBorder: true,
      isBarTag: false,
      isFixedFullWidthBar: false,
      tagName: 'DIV',
      opacity: 1,
      visibility: 'visible',
      display: 'block',
    }),
    true
  );

  // Interior single-sided divider inside a card -> skip
  assert.equal(
    isEligibleTopBorderElement({
      width: 300,
      height: 44,
      borderTopWidth: 1,
      borderTopStyle: 'solid',
      borderTopAlpha: 0.03,
      hasSideOrBottomBorder: false,
      isBarTag: false,
      isFixedFullWidthBar: false,
      tagName: 'DIV',
      opacity: 1,
      visibility: 'visible',
      display: 'flex',
    }),
    false
  );

  // Tiny icon box -> skip
  assert.equal(
    isEligibleTopBorderElement({
      width: 36,
      height: 36,
      borderTopWidth: 1,
      borderTopStyle: 'solid',
      borderTopAlpha: 0.15,
      hasSideOrBottomBorder: true,
      isBarTag: false,
      isFixedFullWidthBar: false,
      tagName: 'DIV',
      opacity: 1,
      visibility: 'visible',
      display: 'flex',
    }),
    false
  );
});
