import { describe, expect, it } from 'vitest';
import { ArenaRounds } from '../../server/arenaRounds';

describe('server-scored cups', () => {
  it('rejects replay, other owners and restarts, and records the actual answer', () => {
    const rounds = new ArenaRounds(':memory:');
    try {
      const c = rounds.start('attempt', 'owner', 1000);
      const answer = c.swaps.reduce((cup, [a,b]) => cup === a ? b : cup === b ? a : cup, c.initialCup);
      expect(rounds.start('attempt', 'owner')).toEqual(c);
      expect(() => rounds.start('attempt', 'other')).toThrow();
      expect(() => rounds.answer('attempt', 'other', 1, answer, 1100)).toThrow();
      const result = rounds.answer('attempt', 'owner', 1, answer, 1100);
      expect(result.score).toBe(1);
      expect(result.next?.round).toBe(2);
      expect(() => rounds.answer('attempt', 'owner', 1, answer, 1200)).toThrow();
      const n = result.next!;
      const correct = n.swaps.reduce((cup, [a,b]) => cup === a ? b : cup === b ? a : cup, n.initialCup);
      const end = rounds.answer('attempt', 'owner', 2, (correct + 1) % 3, 1200);
      expect(end.finished).toBe(true);
      expect(end.score).toBe(1);
      expect(() => rounds.answer('attempt', 'owner', 2, correct, 1300)).toThrow();
    } finally { rounds.close(); }
  });
});
