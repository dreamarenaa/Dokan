import test from 'node:test';
import assert from 'node:assert/strict';
import {
  registerLogoTap,
  computeNextSnowEnabled,
  SNOW_TOGGLE_WINDOW_MS,
} from '../lib/snowToggle';

test('registerLogoTap triggers on the 4th tap inside the rolling window and resets', () => {
  let state = { count: 0, lastTapAt: 0 };

  let res = registerLogoTap(state, 1000);
  assert.equal(res.triggered, false);
  assert.equal(res.nextState.count, 1);
  state = res.nextState;

  res = registerLogoTap(state, 1400);
  assert.equal(res.triggered, false);
  assert.equal(res.nextState.count, 2);
  state = res.nextState;

  res = registerLogoTap(state, 1900);
  assert.equal(res.triggered, false);
  assert.equal(res.nextState.count, 3);
  state = res.nextState;

  res = registerLogoTap(state, 2400);
  assert.equal(res.triggered, true);
  assert.deepEqual(res.nextState, { count: 0, lastTapAt: 0 });
});

test('registerLogoTap resets streak when pause exceeds window', () => {
  let state = { count: 2, lastTapAt: 1000 };
  const res = registerLogoTap(state, 1000 + SNOW_TOGGLE_WINDOW_MS + 1);
  assert.equal(res.triggered, false);
  assert.equal(res.nextState.count, 1);
});

test('computeNextSnowEnabled flips or honors explicit override', () => {
  assert.equal(computeNextSnowEnabled(true), false);
  assert.equal(computeNextSnowEnabled(false), true);
  assert.equal(computeNextSnowEnabled(true, true), true);
  assert.equal(computeNextSnowEnabled(false, false), false);
});
