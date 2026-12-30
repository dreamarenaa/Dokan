import test from 'node:test';
import assert from 'node:assert';
import { calculateNewGroup } from '../lib/gameLogic';

test('calculateNewGroup should increment group count if under 100', () => {
  const { assignedGroupId, newGroupCount } = calculateNewGroup(1, 50);
  assert.strictEqual(assignedGroupId, 1);
  assert.strictEqual(newGroupCount, 51);
});

test('calculateNewGroup should increment group ID and reset count if 100 is reached', () => {
  const { assignedGroupId, newGroupCount } = calculateNewGroup(1, 100);
  assert.strictEqual(assignedGroupId, 2);
  assert.strictEqual(newGroupCount, 1);
});

