import { describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ArenaCompetition } from '../../server/arenaCompetition';
import { FILL_WINDOW_MS } from '../../server/arenaPolicy';

describe('competition accounting', () => {
  it('debits once, rolls back failures, and refunds unfilled rooms once', () => {
    const dir = mkdtempSync(join(tmpdir(), 'arena-test-'));
    const file = join(dir, 'arena.sqlite');
    const arena = new ArenaCompetition(file);
    const db = new DatabaseSync(file);
    try {
      db.prepare('INSERT INTO accounts VALUES (?,?)').run('alice', 2_000_000_000);
      const entry = arena.enter('alice', 'standard', 1000);
      expect(() => arena.enter('alice', 'standard', 1000)).toThrow();
      expect(() => arena.enter('bob', 'standard', 1000)).toThrow();
      expect((db.prepare('SELECT balance FROM accounts WHERE id=?').get('alice') as any).balance).toBe(800_000_000);
      expect(() => arena.start('bob', entry.entry, 1001)).toThrow();
      expect(arena.settle(1000 + FILL_WINDOW_MS)).toBe(1);
      expect(arena.settle(1000 + FILL_WINDOW_MS)).toBe(0);
      expect((db.prepare('SELECT balance FROM accounts WHERE id=?').get('alice') as any).balance).toBe(2_000_000_000);
    } finally { db.close(); arena.close(); rmSync(dir, { recursive: true, force: true }); }
  });
  it('fills a room and pays a verified result only once', () => {
    const dir = mkdtempSync(join(tmpdir(), 'arena-test-'));
    const file = join(dir, 'arena.sqlite');
    const arena = new ArenaCompetition(file);
    const db = new DatabaseSync(file);
    try {
      const insert = db.prepare('INSERT INTO accounts VALUES (?,?)');
      let first = '';
      const entries: string[] = [];
      for (let i=0; i<100; i++) {
        const owner = 'player' + i;
        insert.run(owner, 1_200_000_000);
        const entry = arena.enter(owner, 'standard', 1000+i);
        entries.push(entry.entry);
        if (!i) first = entry.entry;
      }
      const c = arena.start('player0', first, 2000);
      const cup = c.swaps.reduce((v,[a,b]) => v === a ? b : v === b ? a : v, c.initialCup);
      const next = arena.answer('player0', first, 1, cup, 2200).next!;
      const correct = next.swaps.reduce((v,[a,b]) => v === a ? b : v === b ? a : v, next.initialCup);
      arena.answer('player0', first, 2, (correct+1)%3, 2400);
      for (let i=1;i<100;i++) {
        const c = arena.start('player'+i,entries[i],2500);
        const correct = c.swaps.reduce((v,[a,b]) => v === a ? b : v === b ? a : v,c.initialCup);
        arena.answer('player'+i,entries[i],1,(correct+1)%3,2600);
      }
      expect(arena.settle(2700)).toBe(0);
      expect(arena.settle(2800)).toBe(0);
      expect((db.prepare('SELECT balance FROM accounts WHERE id=?').get('player0') as any).balance).toBe(30_000_000_000);
    } finally { db.close(); arena.close(); rmSync(dir, { recursive: true, force: true }); }
  });
});
