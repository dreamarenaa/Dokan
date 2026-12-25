import { DatabaseSync } from 'node:sqlite';
import { randomBytes } from 'node:crypto';
import { PaymentLedger } from './paymentLedger.js';
import { ArenaRounds } from './arenaRounds.js';
import { ROOM_CAPACITY, FILL_WINDOW_MS, RECORD_WINDOW_MS } from './arenaPolicy.js';

type Tier = 'standard' | 'premium';
const tiers = {
  standard: { fee: 1_200_000_000, prizes: [30, 20, 15, 5, 5, 5, 5, 5, 5, 5] },
  premium: { fee: 6_000_000_000, prizes: [150, 100, 75, 25, 25, 25, 25, 25, 25, 25] }
};
const id = () => randomBytes(16).toString('hex');

// Internal, testnet development service. Never accept an owner supplied by the client.
// Resolve the owner from ArenaSessions before calling any method.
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
    `);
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
        this.db.prepare('INSERT INTO arena_profiles(owner,code) VALUES (?,?)').run(owner, id().slice(0, 12).toUpperCase());
        profile = this.db.prepare('SELECT * FROM arena_profiles WHERE owner=?').get(owner) as NonNullable<typeof profile>;
      }
      if (referral) {
        const sponsor = this.db.prepare('SELECT owner FROM arena_profiles WHERE code=?').get(referral.toUpperCase()) as { owner: string } | undefined;
        const joined = this.db.prepare('SELECT id FROM arena_entries WHERE owner=? LIMIT 1').get(owner);
        if (!sponsor || sponsor.owner === owner || profile.sponsor || joined) throw new Error('Referral unavailable');
        this.db.prepare('UPDATE arena_profiles SET sponsor=? WHERE owner=?').run(sponsor.owner, owner);
        profile.sponsor = sponsor.owner;
      }
      return { code: profile.code, role: profile.role };
    });
  }
  enter(owner: string, tier: Tier, now = Date.now()) {
    if (!owner || !Object.hasOwn(tiers, tier)) throw new Error('Invalid entry');
    return this.atomic(() => {
      const open = this.db.prepare("SELECT id FROM arena_rooms WHERE status='open' AND tier=? AND created>? ORDER BY created")
        .all(tier, now - FILL_WINDOW_MS) as { id: string }[];
      // At most one unfilled room per player, across tiers.
      const existing = this.db.prepare(`SELECT e.id FROM arena_entries e JOIN arena_rooms r ON r.id=e.room
        WHERE e.owner=? AND r.status='open' AND r.created>? LIMIT 1`).get(owner, now - FILL_WINDOW_MS);
      if (existing) throw new Error('Already in an open room');
      let room = open[0]?.id;
      if (!room) {
        room = id();
        this.db.prepare("INSERT INTO arena_rooms VALUES (?,?,?,NULL,'open')").run(room, tier, now);
      }
      const entry = id();
      this.move(owner, -tiers[tier].fee, 'entry', entry);
      this.db.prepare('INSERT INTO arena_entries(id,room,owner,joined) VALUES (?,?,?,?)').run(entry, room, owner, now);
      const count = (this.db.prepare('SELECT count(*) AS n FROM arena_entries WHERE room=?').get(room) as { n: number }).n;
      if (count === ROOM_CAPACITY) this.db.prepare("UPDATE arena_rooms SET filled=?,status='filled' WHERE id=?").run(now, room);
      if (count > ROOM_CAPACITY) throw new Error('Room capacity exceeded');
      return { room, entry, count };
    });
  }
  start(owner: string, entry: string, now = Date.now()) {
    const row = this.db.prepare(`SELECT e.id,r.status FROM arena_entries e JOIN arena_rooms r ON r.id=e.room
      WHERE e.id=? AND e.owner=?`).get(entry, owner) as { status: string } | undefined;
    if (!row || !['open','filled'].includes(row.status)) throw new Error('Entry unavailable');
    return this.rounds.start(entry, owner, now);
  }
  answer(owner: string, entry: string, round: number, cup: number, now = Date.now()) {
    const room = this.db.prepare(`SELECT r.status,r.created,r.filled FROM arena_entries e
      JOIN arena_rooms r ON r.id=e.room WHERE e.id=? AND e.owner=?`).get(entry, owner) as
      { status: string; created: number; filled: number | null } | undefined;
    if (!room || !['open','filled'].includes(room.status) ||
      (room.status === 'open' && now >= room.created + FILL_WINDOW_MS) ||
      (room.filled !== null && now >= room.filled + RECORD_WINDOW_MS)) throw new Error('Room closed');
    const result = this.rounds.answer(entry, owner, round, cup, now);
    if (result.finished) {
      // Recoverable from arena_rounds if the process stops after the answer commit.
      this.recordFinished(owner, entry, now);
    }
    return result;
  }
  recordFinished(owner: string, entry: string, now = Date.now()) {
    this.db.prepare(`UPDATE arena_entries SET
      score=(SELECT score FROM arena_rounds WHERE attempt=? AND owner=? AND finished=1),
      elapsed=(SELECT elapsed FROM arena_rounds WHERE attempt=? AND owner=? AND finished=1), submitted=?
      WHERE id=? AND owner=? AND submitted IS NULL
      AND EXISTS(SELECT 1 FROM arena_rounds WHERE attempt=? AND owner=? AND finished=1)`)
      .run(entry, owner, entry, owner, now, entry, owner, entry, owner);
  }
  settle(now = Date.now()) {
    return this.atomic(() => {
      // Recover results committed just before a process interruption.
      this.db.exec(`UPDATE arena_entries SET
        score=(SELECT score FROM arena_rounds WHERE attempt=arena_entries.id AND owner=arena_entries.owner AND finished=1),
        elapsed=(SELECT elapsed FROM arena_rounds WHERE attempt=arena_entries.id AND owner=arena_entries.owner AND finished=1),
        submitted=(SELECT issued FROM arena_rounds WHERE attempt=arena_entries.id AND owner=arena_entries.owner AND finished=1)
        WHERE submitted IS NULL AND EXISTS(SELECT 1 FROM arena_rounds WHERE attempt=arena_entries.id AND owner=arena_entries.owner AND finished=1)`);
      const rooms = this.db.prepare("SELECT * FROM arena_rooms WHERE status IN ('open','filled')").all() as
        { id: string; tier: Tier; created: number; filled: number | null; status: string }[];
      let settled = 0;
      for (const room of rooms) {
        const entries = this.db.prepare('SELECT * FROM arena_entries WHERE room=?').all(room.id) as
          { id: string; owner: string; submitted: number | null; score: number | null; elapsed: number | null }[];
        if (room.status === 'open' && now >= room.created + FILL_WINDOW_MS) {
          for (const entry of entries) this.move(entry.owner, tiers[room.tier].fee, 'refund', entry.id);
          this.db.prepare("UPDATE arena_rooms SET status='refunded' WHERE id=?").run(room.id);
          settled++;
        } else if (room.status === 'filled' && (entries.every(e => e.submitted !== null) ||
          (room.filled !== null && now >= room.filled + RECORD_WINDOW_MS))) {
          const ranked = entries.filter(e => e.submitted !== null && e.score !== null)
            .sort((a,b) => b.score! - a.score! || a.elapsed! - b.elapsed! || a.submitted! - b.submitted! || a.id.localeCompare(b.id));
          ranked.slice(0, 10).forEach((entry, index) =>
            this.move(entry.owner, tiers[room.tier].prizes[index] * 1_000_000_000, 'prize', entry.id));
          for (const entry of entries) {
            const sponsor = this.db.prepare('SELECT sponsor FROM arena_profiles WHERE owner=?').get(entry.owner) as
              { sponsor: string | null } | undefined;
            if (sponsor?.sponsor) this.move(sponsor.sponsor, room.tier === 'standard' ? 100_000_000 : 500_000_000, 'referral', entry.id);
          }
          this.db.prepare("UPDATE arena_rooms SET status='settled' WHERE id=?").run(room.id);
          settled++;
        }
      }
      return settled;
    });
  }
}
