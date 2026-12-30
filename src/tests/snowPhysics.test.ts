import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SHAKE_DURATION_MS,
  MAX_COMPACT_TAB_DEPTH_SCALE,
  accumulateSnowLevel,
  buildShedParticlesForSurface,
  detectCompactTabBar,
  findCollidedSurface,
  getSnowDepthScale,
  refillSnowLevel,
  sampleSnowShakeOffset,
  serializeSnowLevels,
  deserializeSnowLevels,
  shedSnowLevel,
  triggerSnowTapShake,
} from '../lib/snowPhysics';

test('findCollidedSurface detects top-edge landing inside bounds and ignores misses', () => {
  const dummyEl = {} as HTMLElement;
  const surfaces = [
    { el: dummyEl, left: 20, right: 340, top: 200, width: 320, height: 120, isCompactTabBar: false, isFixedLayer: false },
    { el: dummyEl, left: 20, right: 340, top: 420, width: 320, height: 60, isCompactTabBar: true, isFixedLayer: false },
  ];

  // Miss horizontally
  assert.equal(findCollidedSurface(surfaces, 10, 195, 205, 800), null);
  // Not yet crossed
  assert.equal(findCollidedSurface(surfaces, 100, 180, 195, 800), null);
  // Crosses top surface cleanly
  const hit = findCollidedSurface(surfaces, 100, 195, 205, 800);
  assert.equal(hit?.top, 200);
  // Clipped below nav bar
  assert.equal(findCollidedSurface(surfaces, 100, 415, 425, 380), null);
});

test('accumulateSnowLevel clamps safely between 0 and 1', () => {
  assert.equal(accumulateSnowLevel(0.2, 0.15), 0.35);
  assert.equal(accumulateSnowLevel(0.95, 0.2), 1);
  assert.equal(accumulateSnowLevel(0.5, -0.3), 0.5);
});

test('shedSnowLevel sheds snow on tap while keeping soft residue floor', () => {
  const first = shedSnowLevel(0.8, 0.2);
  assert.ok(first.shedAmount > 0.1);
  assert.ok(first.next < 0.8 && first.next >= 0.12);

  const floor = shedSnowLevel(0.12, 0.2);
  assert.equal(floor.shedAmount, 0);
  assert.equal(floor.next, 0.12);
});

test('tap shake activates softly, respects cooldown, and decays to zero', () => {
  assert.equal(triggerSnowTapShake(1000), true);
  assert.equal(triggerSnowTapShake(1050), false); // cooldown

  const mid = sampleSnowShakeOffset(1000 + SHAKE_DURATION_MS / 3);
  assert.equal(mid.active, true);
  assert.ok(Math.abs(mid.x) <= 1.7);
  assert.ok(Math.abs(mid.y) <= 1.2);

  const done = sampleSnowShakeOffset(1000 + SHAKE_DURATION_MS + 10);
  assert.equal(done.active, false);
  assert.equal(done.x, 0);
  assert.equal(done.y, 0);
});

test('compact Deposit/Withdraw tab bar detection applies slim snow depth scale', () => {
  assert.equal(
    detectCompactTabBar({ height: 52, width: 320, buttonCount: 2, hasTabBtnClass: true }),
    true
  );
  assert.equal(
    detectCompactTabBar({ height: 180, width: 340, buttonCount: 4, hasTabBtnClass: false }),
    false
  );
  assert.equal(getSnowDepthScale(false, true), MAX_COMPACT_TAB_DEPTH_SCALE);
  assert.ok(getSnowDepthScale(false, true) < getSnowDepthScale(false, false));
});

test('buildShedParticlesForSurface spawns bounded falling particles along surface top edge', () => {
  const particles = buildShedParticlesForSurface(
    { left: 20, right: 320, top: 200, width: 300, isCompactTabBar: false },
    0.12,
    () => 0.5
  );
  assert.ok(particles.length >= 2 && particles.length <= 8);
  assert.ok(particles.every((p) => p.x >= 20 && p.x <= 320 && p.vy > 0 && p.maxLife > 0));
});

test('refillSnowLevel gradually restores snow up to target cap without overshooting', () => {
  const afterOneSecond = refillSnowLevel(0.12, 1.0, 0.78, 0.042);
  assert.ok(afterOneSecond > 0.16 && afterOneSecond < 0.17);

  const capped = refillSnowLevel(0.76, 5.0, 0.78, 0.042);
  assert.equal(capped, 0.78);

  assert.equal(refillSnowLevel(0.82, 2.0, 0.78, 0.042), 0.82);
});

test('getSnowDepthScale scales down compact badges, pills, and buttons by element height', () => {
  assert.equal(getSnowDepthScale(false, false, 28), 0.34);
  assert.equal(getSnowDepthScale(false, false, 56), 0.56);
  assert.equal(getSnowDepthScale(false, false, 140), 1.0);
  assert.equal(getSnowDepthScale(false, true, 52), MAX_COMPACT_TAB_DEPTH_SCALE);
});

test('serializeSnowLevels and deserializeSnowLevels clamp values and ignore invalid input', () => {
  const serialized = serializeSnowLevels({
    '/|NAV|bar|0': 0.54321,
    '/|DIV|tab-bar|0': 1.8,
    '/|DIV|card|0': -0.4,
    '/|DIV|bad|0': Number.NaN,
    '': 0.5,
  });
  const parsed = deserializeSnowLevels(serialized);
  assert.deepEqual(parsed, {
    '/|NAV|bar|0': 0.543,
    '/|DIV|tab-bar|0': 1,
    '/|DIV|card|0': 0,
  });

  assert.deepEqual(deserializeSnowLevels(null), {});
  assert.deepEqual(deserializeSnowLevels('{corrupt json'), {});
  assert.deepEqual(deserializeSnowLevels('[1,2,3]'), {});
  assert.deepEqual(
    deserializeSnowLevels('{"a":0.42,"b":"nope","c":null,"d":2.5}'),
    { a: 0.42, d: 1 }
  );
});
