import { describe, it, expect } from 'vitest';
import { calculateNewGroup } from '../lib/gameLogic';

describe('calculateNewGroup', () => {
  it('should increment group count if under 100', () => {
    const { assignedGroupId, newGroupCount } = calculateNewGroup(1, 50);
    expect(assignedGroupId).toBe(1);
    expect(newGroupCount).toBe(51);
  });

  it('should increment group ID and reset count if 100 is reached', () => {
    const { assignedGroupId, newGroupCount } = calculateNewGroup(1, 100);
    expect(assignedGroupId).toBe(2);
    expect(newGroupCount).toBe(1);
  });
});
