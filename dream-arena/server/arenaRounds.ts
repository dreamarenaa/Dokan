import { DatabaseSync } from 'node:sqlite';
import { randomBytes } from 'node:crypto';

function randomInt(max: number) {
  const limit = Math.floor(256 / max) * max;
  let byte: number;
  do { byte = randomBytes(1)[0]; } while (byte >= limit);
  return byte % max;
}

type Swap = [number, number];
type Challenge = { round: number; initialCup: number; swaps: Swap[] };

// Internal service. The caller must first verify the paid entry belongs to owner.
// Only answers are accepted from the client. Scores and elapsed times are derived here.
export class ArenaRounds {
  private db: DatabaseSync;
  constructor(file: string) {
    this.db = new DatabaseSync(file);
    this.db.exec(`
      PRAGMA journal_mode=WAL;
      PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS arena_rounds (
        attempt TEXT PRIMARY KEY, owner TEXT NOT NULL, round INTEGER NOT NULL,
        score INTEGER NOT NULL, answer INTEGER NOT NULL, issued INTEGER NOT NULL,
        finished INTEGER NOT NULL DEFAULT 0, elapsed INTEGER NOT NULL DEFAULT 0, challenge TEXT NOT NULL
      );
    `);
  }
  close() { this.db.close(); }
  private challenge(round: number): Challenge {
    const swaps: Swap[] = [];
    for (let i = 0; i < Math.min(18, 4 + Math.floor((round-1)/2)); i++) {
      const a = randomInt(3);
      const b = (a + 1 + randomInt(2)) % 3;
      swaps.push([a, b]);
    }
    return { round, initialCup: randomInt(3), swaps };
  }
  private answerFor(challenge: Challenge) {
    return challenge.swaps.reduce((cup, [a, b]) => cup === a ? b : cup === b ? a : cup, challenge.initialCup);
  }
  start(attempt: string, owner: string, now = Date.now()) {
    if (!attempt || !owner) throw new Error('Invalid attempt');
    const challenge = this.challenge(1);
    const existing = this.db.prepare('SELECT owner,finished,challenge FROM arena_rounds WHERE attempt=?')
      .get(attempt) as { owner: string; finished: number; challenge: string } | undefined;
    if (existing) {
      if (existing.owner !== owner || existing.finished) throw new Error('Attempt already completed');
      return JSON.parse(existing.challenge) as Challenge;
    }
    this.db.prepare('INSERT INTO arena_rounds(attempt,owner,round,score,answer,issued,challenge) VALUES (?,?,1,0,?,?,?)')
      .run(attempt, owner, this.answerFor(challenge), now, JSON.stringify(challenge));
    return challenge;
  }
  answer(attempt: string, owner: string, round: number, cup: number, now = Date.now()) {
    if (!Number.isInteger(round) || !Number.isInteger(cup) || cup < -1 || cup > 2) throw new Error('Invalid answer');
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const row = this.db.prepare('SELECT * FROM arena_rounds WHERE attempt=? AND owner=?')
        .get(attempt, owner) as { round: number; score: number; answer: number; issued: number; finished: number; elapsed: number } | undefined;
      if (!row || row.finished || row.round !== round || now < row.issued) throw new Error('Invalid or already answered round');
      const correct = cup === row.answer;
      const score = row.score + (correct ? 1 : 0);
      const elapsed = row.elapsed + Math.max(0, now - row.issued);
      const finished = !correct;
      const next = finished ? null : this.challenge(round + 1);
      this.db.prepare('UPDATE arena_rounds SET round=?,score=?,answer=?,issued=?,finished=?,elapsed=?,challenge=? WHERE attempt=?')
        .run(next?.round ?? round, score, next ? this.answerFor(next) : row.answer, now, Number(finished), elapsed, JSON.stringify(next), attempt);
      this.db.exec('COMMIT');
      return { finished, score, elapsedMs: elapsed, next };
    } catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }
}
