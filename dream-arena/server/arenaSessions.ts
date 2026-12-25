import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes } from 'node:crypto';
import { verifyArenaProof, type ArenaProof } from './arenaProof.js';

const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const token = () => randomBytes(32).toString('base64url');

export class ArenaSessions {
  private db: DatabaseSync;
  constructor(file: string, private domain: string) {
    this.db = new DatabaseSync(file);
    this.db.exec(`
      PRAGMA journal_mode=WAL;
      PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS arena_nonces (hash TEXT PRIMARY KEY, expires INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS arena_sessions (
        hash TEXT PRIMARY KEY, address TEXT NOT NULL, expires INTEGER NOT NULL
      );
    `);
  }
  close() { this.db.close(); }
  issue(now = Date.now()) {
    const payload = token();
    this.db.prepare('DELETE FROM arena_nonces WHERE expires <= ?').run(now);
    this.db.prepare('INSERT INTO arena_nonces VALUES (?, ?)').run(hash(payload), now + 300000);
    return payload;
  }
  authenticate(input: { address: string; stateInit: string; proof: ArenaProof }, now = Date.now()) {
    if (!input?.proof || typeof input.proof.payload !== 'string' || input.proof.payload.length > 128) return null;
    const nonceHash = hash(input.proof.payload);
    const nonce = this.db.prepare('SELECT expires FROM arena_nonces WHERE hash=?').get(nonceHash) as { expires: number } | undefined;
    if (!nonce || nonce.expires <= now) return null;
    const address = verifyArenaProof({ ...input, domain: this.domain, expectedPayload: input.proof.payload, nowSeconds: Math.floor(now / 1000) });
    if (!address) return null;
    const session = token();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const consumed = this.db.prepare('DELETE FROM arena_nonces WHERE hash=? AND expires>?').run(nonceHash, now);
      if (Number(consumed.changes) !== 1) { this.db.exec('ROLLBACK'); return null; }
      this.db.prepare('INSERT INTO arena_sessions VALUES (?, ?, ?)').run(hash(session), address, now + 3600000);
      this.db.exec('COMMIT');
      return { session, address, expiresAt: now + 3600000 };
    } catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }
  resolve(session: string, now = Date.now()): string | null {
    if (typeof session !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(session)) return null;
    const row = this.db.prepare('SELECT address FROM arena_sessions WHERE hash=? AND expires>?')
      .get(hash(session), now) as { address: string } | undefined;
    return row?.address ?? null;
  }
  revoke(session: string) {
    if (typeof session === 'string') this.db.prepare('DELETE FROM arena_sessions WHERE hash=?').run(hash(session));
  }
}
