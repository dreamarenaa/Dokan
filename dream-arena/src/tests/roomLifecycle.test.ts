import { describe, it, expect } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ArenaCompetition } from '../../server/arenaCompetition';
import { FILL_WINDOW_MS, RECORD_WINDOW_MS } from '../../server/arenaPolicy';

function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'arena-lifecycle-'));
  const file = join(dir, 'db.sqlite');
  const arena = new ArenaCompetition(file);
  const db = new DatabaseSync(file);
  const fund = (owner:string) => db.prepare('INSERT INTO accounts VALUES (?,?)').run(owner, 20_000_000_000);
  const balance = (owner:string) => (db.prepare('SELECT balance FROM accounts WHERE id=?').get(owner) as any).balance;
  const close = () => { db.close(); arena.close(); rmSync(dir,{recursive:true,force:true}); };
  return {arena,db,fund,balance,close};
}
function finish(arena:ArenaCompetition, owner:string, entry:string, now:number) {
  const c = arena.start(owner,entry,now);
  const correct = c.swaps.reduce((v,[a,b]) => v === a ? b : v === b ? a : v,c.initialCup);
  return arena.answer(owner,entry,1,(correct+1)%3,now+100);
}
describe('room lifecycle', () => {
  it('uses 72 hours and refunds a below-threshold room exactly once', () => {
    const f=fixture();
    try {
      expect(FILL_WINDOW_MS).toBe(72*3600000);
      f.fund('a'); f.arena.enter('a','standard',1000,'request-00000000001');
      expect(f.arena.settle(1000+FILL_WINDOW_MS-1)).toBe(0);
      expect(f.arena.settle(1000+FILL_WINDOW_MS)).toBe(1);
      expect(f.arena.settle(1000+FILL_WINDOW_MS+1)).toBe(0);
      expect(f.balance('a')).toBe(20_000_000_000);
      expect(f.arena.history('a',1000+FILL_WINDOW_MS)[0]).toMatchObject({status:'Refunded',refundNano:1200000000});
    } finally {f.close();}
  });
  it('extends at 80%, only once, then refunds even after a delayed sweep', () => {
    const f=fixture();
    try {
      for(let i=0;i<80;i++){f.fund('p'+i);f.arena.enter('p'+i,'standard',1000);}
      expect(f.arena.settle(1000+FILL_WINDOW_MS)).toBe(0);
      expect(f.arena.history('p0',1000+FILL_WINDOW_MS)[0]).toMatchObject({status:'Extended',deadlineAt:1000+2*FILL_WINDOW_MS});
      expect(f.arena.settle(1000+2*FILL_WINDOW_MS)).toBe(1);
      expect(f.balance('p0')).toBe(20_000_000_000);
    } finally {f.close();}
    const g=fixture();
    try {
      for(let i=0;i<80;i++){g.fund('p'+i);g.arena.enter('p'+i,'standard',1000);}
      expect(g.arena.settle(1000+2*FILL_WINDOW_MS+1)).toBe(1);
      expect(g.arena.history('p0',1000+2*FILL_WINDOW_MS+1)[0].status).toBe('Refunded');
    } finally {g.close();}
  });
  it('replays requests, skips previously joined rooms and allows repeat after submission', () => {
    const f=fixture();
    try {
      f.fund('a'); f.fund('b');
      const first=f.arena.enter('a','standard',1000,'request-00000000001');
      expect(f.arena.enter('a','standard',1001,'request-00000000001')).toEqual(first);
      expect(()=>f.arena.enter('a','premium',1001,'request-00000000001')).toThrow();
      expect(f.balance('a')).toBe(18_800_000_000);
      finish(f.arena,'a',first.entry,1100);
      const second=f.arena.enter('a','standard',1300,'request-00000000002');
      expect(second.room).not.toBe(first.room);
      expect(f.arena.enter('b','standard',1400).room).toBe(first.room);
      expect(f.arena.history('a',1500)).toHaveLength(2);
      expect(f.arena.history('b',1500)[0]).not.toHaveProperty('rank',1);
      expect(f.arena.history('b',1500)[0].prizeNano).toBe(0);
    } finally {f.close();}
  });
  it('settles referrals only on successful completion, once, and never on refund', () => {
    const f=fixture();
    try {
      f.fund('sponsor');
      const code=f.arena.profile('sponsor').code;
      f.fund('p0'); f.arena.profile('p0',code);
      const entries:string[]=[];
      for(let i=0;i<100;i++){ if(i) f.fund('p'+i); entries.push(f.arena.enter('p'+i,'standard',1000+i).entry); }
      expect(f.balance('sponsor')).toBe(20_000_000_000);
      for(let i=0;i<100;i++) finish(f.arena,'p'+i,entries[i],2000);
      expect(f.arena.settle(2200)).toBe(0);
      expect(f.balance('sponsor')).toBe(20_100_000_000);
      expect(f.arena.settle(1100+RECORD_WINDOW_MS)).toBe(0);
      f.fund('p100'); f.arena.profile('p100',code); f.arena.enter('p100','standard',2000+RECORD_WINDOW_MS);
      f.arena.settle(2000+RECORD_WINDOW_MS+FILL_WINDOW_MS);
      expect(f.balance('sponsor')).toBe(20_100_000_000);
    } finally {f.close();}
  });
  it('rolls back room creation and debit on insufficient balance', () => {
    const f=fixture();
    try {
      expect(()=>f.arena.enter('unfunded','standard',1000,'request-00000000001')).toThrow();
      expect((f.db.prepare('SELECT count(*) n FROM arena_rooms').get() as any).n).toBe(0);
      expect((f.db.prepare('SELECT count(*) n FROM arena_movements').get() as any).n).toBe(0);
    } finally {f.close();}
  });
});

it('allocates concurrently across processes without overfilling or double debits', async () => {
  const { execFile } = await import('node:child_process');
  const { promisify } = await import('node:util');
  const run = promisify(execFile);
  const dir=mkdtempSync(join(tmpdir(),'arena-race-')), file=join(dir,'db.sqlite');
  const arena=new ArenaCompetition(file), db=new DatabaseSync(file);
  try {
    const insert=db.prepare('INSERT INTO accounts VALUES (?,?)');
    for(let i=0;i<105;i++) insert.run('p'+i,1_200_000_000);
    await Promise.all([0,35,70].map(offset => run(process.execPath,
      ['--import','tsx','src/tests/fixtures/allocate.ts',file,String(offset)], {cwd:process.cwd()})));
    const counts=db.prepare('SELECT room,count(*) n FROM arena_entries GROUP BY room ORDER BY n DESC').all() as {n:number}[];
    expect(counts.map(c=>c.n)).toEqual([100,5]);
    expect((db.prepare("SELECT count(*) n FROM arena_movements WHERE kind='entry'").get() as any).n).toBe(105);
    expect((db.prepare('SELECT sum(balance) n FROM accounts').get() as any).n).toBe(0);
  } finally {db.close();arena.close();rmSync(dir,{recursive:true,force:true});}
}, 30000);

it('matches prize distributions to the published pools', async () => {
  const { ARENA_CATALOG } = await import('../../server/arenaCatalog');
  for (const tier of Object.values(ARENA_CATALOG))
    expect(tier.prizes.reduce((a:number,b:number)=>a+b,0)*1e9).toBe(tier.prizePoolNano);
});
