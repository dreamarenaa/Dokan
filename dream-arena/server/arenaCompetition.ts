import { DatabaseSync } from 'node:sqlite';
import { randomBytes, randomInt } from 'node:crypto';
import { PaymentLedger } from './paymentLedger.js';
import { ArenaRounds } from './arenaRounds.js';
import { ARENA_CATALOG } from './arenaCatalog.js';
import { ROOM_CAPACITY, FILL_WINDOW_MS, RECORD_WINDOW_MS } from './arenaPolicy.js';

type Tier = 'standard' | 'premium';
const tiers = {
  standard: { fee: ARENA_CATALOG.standard.entryFeeNano, pool: ARENA_CATALOG.standard.prizePoolNano, prizes: ARENA_CATALOG.standard.prizes },
  premium: { fee: ARENA_CATALOG.premium.entryFeeNano, pool: ARENA_CATALOG.premium.prizePoolNano, prizes: ARENA_CATALOG.premium.prizes }
};
const id = () => randomBytes(16).toString('hex');

export class ArenaCompetition {
  private db: DatabaseSync;
  private payments: PaymentLedger;
  private rounds: ArenaRounds;
  constructor(file: string) {
    this.payments = new PaymentLedger(file);
    this.rounds = new ArenaRounds(file);
    this.db = new DatabaseSync(file);
    this.db.exec(`
      PRAGMA journal_mode=WAL;
      PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS arena_rooms (
        id TEXT PRIMARY KEY, tier TEXT NOT NULL, created INTEGER NOT NULL,
        filled INTEGER, status TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS arena_entries (
        id TEXT PRIMARY KEY, room TEXT NOT NULL, owner TEXT NOT NULL,
        joined INTEGER NOT NULL, submitted INTEGER, score INTEGER, elapsed INTEGER,
        UNIQUE(room,owner)
      );
      CREATE TABLE IF NOT EXISTS arena_profiles (
        owner TEXT PRIMARY KEY, code TEXT UNIQUE NOT NULL, role TEXT NOT NULL DEFAULT 'standard',
        sponsor TEXT
      );
      CREATE TABLE IF NOT EXISTS arena_movements (
        id TEXT PRIMARY KEY, owner TEXT NOT NULL, delta INTEGER NOT NULL,
        kind TEXT NOT NULL, reference TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS arena_entry_requests (
        owner TEXT NOT NULL, request_id TEXT NOT NULL, tier TEXT NOT NULL, entry TEXT NOT NULL,
        PRIMARY KEY(owner,request_id)
      );
      CREATE INDEX IF NOT EXISTS arena_room_allocation ON arena_rooms(tier,status,created);
      CREATE INDEX IF NOT EXISTS arena_owner_history ON arena_entries(owner,joined);
      CREATE UNIQUE INDEX IF NOT EXISTS arena_movement_once ON arena_movements(kind,reference);
    `);
    const columns = this.db.prepare('PRAGMA table_info(arena_rooms)').all() as {name:string}[];
    if (!columns.some(c => c.name === 'display_name')) this.db.exec("ALTER TABLE arena_rooms ADD COLUMN display_name TEXT NOT NULL DEFAULT ''");
    if (!columns.some(c => c.name === 'art_key')) this.db.exec("ALTER TABLE arena_rooms ADD COLUMN art_key TEXT NOT NULL DEFAULT 'snow'");
    if (!columns.some(c => c.name === 'extended')) this.db.exec('ALTER TABLE arena_rooms ADD COLUMN extended INTEGER NOT NULL DEFAULT 0');
  }
  close() { this.db.close(); this.rounds.close(); this.payments.close(); }
  private atomic<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try { const result = fn(); this.db.exec('COMMIT'); return result; }
    catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }
  private move(owner: string, delta: number, kind: string, reference: string) {
    const row = this.db.prepare('SELECT balance FROM accounts WHERE id=?').get(owner) as { balance: number } | undefined;
    const balance = (row?.balance ?? 0) + delta;
    if (!Number.isSafeInteger(balance) || balance < 0) throw new Error('Insufficient balance or overflow');
    this.db.prepare('INSERT INTO accounts(id,balance) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET balance=excluded.balance')
      .run(owner, balance);
    this.db.prepare('INSERT INTO arena_movements VALUES (?,?,?,?,?)').run(id(), owner, delta, kind, reference);
  }
  profile(owner: string, referral?: string) {
    if (!owner) throw new Error('Invalid owner');
    return this.atomic(() => {
      let profile = this.db.prepare('SELECT * FROM arena_profiles WHERE owner=?').get(owner) as
        { owner: string; code: string; role: string; sponsor: string | null } | undefined;
      if (!profile) {
        this.db.prepare('INSERT INTO arena_profiles(owner,code) VALUES (?,?)').run(owner, id().slice(0,12).toUpperCase());
        profile = this.db.prepare('SELECT * FROM arena_profiles WHERE owner=?').get(owner) as NonNullable<typeof profile>;
      }
      if (referral) {
        const sponsor = this.db.prepare('SELECT owner FROM arena_profiles WHERE code=?').get(referral.toUpperCase()) as { owner: string } | undefined;
        const joined = this.db.prepare('SELECT id FROM arena_entries WHERE owner=? LIMIT 1').get(owner);
        if (!sponsor || sponsor.owner === owner || profile.sponsor || joined) throw new Error('Referral unavailable');
        this.db.prepare('UPDATE arena_profiles SET sponsor=? WHERE owner=?').run(sponsor.owner, owner);
      }
      return { code: profile.code, role: profile.role };
    });
  }
  enter(owner: string, tier: Tier, now = Date.now(), requestId?: string) {
    if (!owner || !Object.hasOwn(tiers, tier) || (requestId !== undefined && !/^[a-zA-Z0-9_-]{16,80}$/.test(requestId)))
      throw new Error('Invalid entry');
    return this.atomic(() => {
      if (requestId) {
        const previous = this.db.prepare('SELECT tier,entry FROM arena_entry_requests WHERE owner=? AND request_id=?')
          .get(owner,requestId) as {tier:Tier;entry:string} | undefined;
        if (previous) {
          if (previous.tier !== tier) throw new Error('Request ID conflict');
          const row = this.db.prepare('SELECT room FROM arena_entries WHERE id=?').get(previous.entry) as {room:string};
          return { room:row.room, entry:previous.entry, count: this.count(row.room) };
        }
      }
      this.settleInside(now);
      // A paid attempt must be submitted before purchasing another entry.
      const unfinished = this.db.prepare(`SELECT e.id FROM arena_entries e JOIN arena_rooms r ON r.id=e.room
        WHERE e.owner=? AND e.submitted IS NULL AND r.status IN ('open','filled') LIMIT 1`).get(owner);
      if (unfinished) throw new Error('Finish your current attempt first');
      const open = this.db.prepare(`SELECT r.id FROM arena_rooms r WHERE r.status='open' AND r.tier=?
        AND r.created + (1+r.extended)*? > ?
        AND (SELECT count(*) FROM arena_entries e WHERE e.room=r.id) < ?
        AND NOT EXISTS(SELECT 1 FROM arena_entries e WHERE e.room=r.id AND e.owner=?)
        ORDER BY r.created,r.id LIMIT 1`).get(tier,FILL_WINDOW_MS,now,ROOM_CAPACITY,owner) as {id:string} | undefined;
      const room = open?.id ?? id();
      if (!open) {
        const first = ['Frosty','Candy','Golden','Moonlight','Crystal','Aurora','Velvet'];
        const last = ['Dream','Storm','Snow','Arena','Night','Crown'];
        const name = first[randomInt(first.length)] + ' ' + last[randomInt(last.length)];
        const art = ['snow','royal'][randomInt(2)];
        this.db.prepare("INSERT INTO arena_rooms(id,tier,created,status,display_name,art_key) VALUES (?,?,?,'open',?,?)").run(room,tier,now,name,art);
      }
      const entry = id();
      this.move(owner,-tiers[tier].fee,'entry',entry);
      this.db.prepare('INSERT INTO arena_entries(id,room,owner,joined) VALUES (?,?,?,?)').run(entry,room,owner,now);
      if (requestId) this.db.prepare('INSERT INTO arena_entry_requests VALUES (?,?,?,?)').run(owner,requestId,tier,entry);
      const count = this.count(room);
      if (count === ROOM_CAPACITY) this.db.prepare("UPDATE arena_rooms SET filled=?,status='filled' WHERE id=?").run(now,room);
      return { room,entry,count };
    });
  }
  private count(room:string) {
    return (this.db.prepare('SELECT count(*) n FROM arena_entries WHERE room=?').get(room) as {n:number}).n;
  }
  history(owner:string, now = Date.now()) {
    this.settle(now);
    const rows = this.db.prepare(`SELECT e.id,e.room,e.score,e.submitted,r.tier,r.status,r.created,r.extended,r.filled,r.display_name,r.art_key,
      (SELECT count(*) FROM arena_entries x WHERE x.room=r.id) AS count,
      (SELECT delta FROM arena_movements m WHERE m.kind='prize' AND m.reference=e.id) AS prize,
      (SELECT delta FROM arena_movements m WHERE m.kind='refund' AND m.reference=e.id) AS refund,
      (SELECT count(*)+1 FROM arena_entries x WHERE x.room=e.room AND x.submitted IS NOT NULL AND
       (x.score>e.score OR (x.score=e.score AND x.elapsed<e.elapsed) OR
       (x.score=e.score AND x.elapsed=e.elapsed AND x.submitted<e.submitted) OR
       (x.score=e.score AND x.elapsed=e.elapsed AND x.submitted=e.submitted AND x.id<e.id))) AS rank
      FROM arena_entries e JOIN arena_rooms r ON r.id=e.room WHERE e.owner=? ORDER BY e.joined DESC,e.id`).all(owner) as any[];
    return rows.map(r => ({
      id:r.id,room:r.room,tier:r.tier,gameName:'PEEKABOO', name:r.display_name || 'Christmas Arena', artKey:r.art_key,entryFeeNano:tiers[r.tier as Tier].fee,
      prizePoolNano:tiers[r.tier as Tier].pool,score:r.score,count:r.count,capacity:ROOM_CAPACITY,
      status: r.status === 'settled' ? 'Completed' : r.status === 'refunded' ? 'Refunded' :
        r.extended ? 'Extended' : 'Waiting',
      deadlineAt: r.created + (1+r.extended)*FILL_WINDOW_MS,
      rank: r.status === 'settled' && r.submitted !== null ? r.rank : null,
      prizeNano:r.prize ?? 0, refundNano:r.refund ?? 0, submitted:r.submitted !== null,
      canPlay: r.submitted === null && ['open','filled'].includes(r.status)
    }));
  }
  start(owner:string, entry:string, now = Date.now()) {
    this.settle(now);
    const row = this.db.prepare(`SELECT r.status,r.created,r.extended,r.filled FROM arena_entries e JOIN arena_rooms r ON r.id=e.room
      WHERE e.id=? AND e.owner=?`).get(entry,owner) as any;
    if (!row || !['open','filled'].includes(row.status) ||
      now >= row.created+(1+row.extended)*FILL_WINDOW_MS) throw new Error('Entry unavailable');
    return this.rounds.start(entry,owner,now);
  }
  answer(owner:string, entry:string, round:number, cup:number, now = Date.now()) {
    this.settle(now);
    const room = this.db.prepare(`SELECT r.status,r.created,r.extended,r.filled FROM arena_entries e
      JOIN arena_rooms r ON r.id=e.room WHERE e.id=? AND e.owner=?`).get(entry,owner) as any;
    if (!room || !['open','filled'].includes(room.status) ||
      now >= room.created+(1+room.extended)*FILL_WINDOW_MS) throw new Error('Room closed');
    const result = this.rounds.answer(entry,owner,round,cup,now);
    if (result.finished) { this.recordFinished(owner,entry,now); this.settle(now); }
    return result;
  }
  recordFinished(owner:string, entry:string, now = Date.now()) {
    this.db.prepare(`UPDATE arena_entries SET
      score=(SELECT score FROM arena_rounds WHERE attempt=? AND owner=? AND finished=1),
      elapsed=(SELECT elapsed FROM arena_rounds WHERE attempt=? AND owner=? AND finished=1), submitted=?
      WHERE id=? AND owner=? AND submitted IS NULL
      AND EXISTS(SELECT 1 FROM arena_rounds WHERE attempt=? AND owner=? AND finished=1)`)
      .run(entry,owner,entry,owner,now,entry,owner,entry,owner);
  }
  private settleInside(now:number) {
    this.db.exec(`UPDATE arena_entries SET
      score=(SELECT score FROM arena_rounds WHERE attempt=arena_entries.id AND owner=arena_entries.owner AND finished=1),
      elapsed=(SELECT elapsed FROM arena_rounds WHERE attempt=arena_entries.id AND owner=arena_entries.owner AND finished=1),
      submitted=(SELECT issued FROM arena_rounds WHERE attempt=arena_entries.id AND owner=arena_entries.owner AND finished=1)
      WHERE submitted IS NULL AND EXISTS(SELECT 1 FROM arena_rounds WHERE attempt=arena_entries.id AND owner=arena_entries.owner AND finished=1)`);
    const rooms = this.db.prepare("SELECT * FROM arena_rooms WHERE status IN ('open','filled')").all() as
      {id:string;tier:Tier;created:number;filled:number|null;status:string;extended:number}[];
    let settled = 0;
    for (const room of rooms) {
      const entries = this.db.prepare('SELECT * FROM arena_entries WHERE room=?').all(room.id) as
        {id:string;owner:string;submitted:number|null;score:number|null;elapsed:number|null}[];
      if (entries.length === ROOM_CAPACITY && entries.every(e => e.submitted !== null)) {
        const ranked = entries.filter(e => e.submitted !== null && e.score !== null)
          .sort((a,b) => b.score!-a.score! || a.elapsed!-b.elapsed! || a.submitted!-b.submitted! || a.id.localeCompare(b.id));
        ranked.slice(0,10).forEach((entry,index) => this.move(entry.owner,tiers[room.tier].prizes[index]*1e9,'prize',entry.id));
        for (const entry of entries) {
          const sponsor = this.db.prepare('SELECT sponsor FROM arena_profiles WHERE owner=?').get(entry.owner) as {sponsor:string|null}|undefined;
          if (sponsor?.sponsor) this.move(sponsor.sponsor,room.tier === 'standard' ? 100_000_000 : 500_000_000,'referral',entry.id);
        }
        this.db.prepare("UPDATE arena_rooms SET status='settled' WHERE id=?").run(room.id);
        settled++;
      } else if (now >= room.created+(1+room.extended)*FILL_WINDOW_MS) {
        if (!room.extended && entries.length >= ROOM_CAPACITY * 0.8) {
          this.db.prepare('UPDATE arena_rooms SET extended=1 WHERE id=?').run(room.id);
          if (now < room.created+2*FILL_WINDOW_MS) continue;
        }
        for (const entry of entries) this.move(entry.owner,tiers[room.tier].fee,'refund',entry.id);
        this.db.prepare("UPDATE arena_rooms SET status='refunded' WHERE id=?").run(room.id);
        settled++;
      }
    }
    return settled;
  }
  settle(now = Date.now()) { return this.atomic(() => this.settleInside(now)); }
}
