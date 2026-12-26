import { Pool, type PoolClient } from 'pg';
import { createHash, randomBytes } from 'node:crypto';
import { sharedRedis, renewScannerLease, releaseScannerLease } from './toncenterDistributed.js';

export const DEPOSIT_SCHEMA = `
CREATE TABLE IF NOT EXISTS da_deposit_cursor (
  network text NOT NULL, treasury text NOT NULL, lt numeric(20,0) NOT NULL,
  hash text, updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(network,treasury), CHECK(lt >= 0)
);
CREATE TABLE IF NOT EXISTS da_deposit_inbox (
  network text NOT NULL, treasury text NOT NULL, hash text NOT NULL,
  lt numeric(20,0) NOT NULL, prev_lt numeric(20,0) NOT NULL, prev_hash text,
  payload jsonb NOT NULL, status text NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(), processed_at timestamptz,
  PRIMARY KEY(network,treasury,hash), UNIQUE(network,treasury,lt),
  CHECK(status IN ('pending','ignored','credited','duplicate','unmatched'))
);
CREATE INDEX IF NOT EXISTS da_deposit_pending ON da_deposit_inbox(network,treasury,lt) WHERE status='pending';
`;

export type InboxRow = {
  lt: string; hash: string; prev_lt: string; prev_hash: string | null;
  payload: { amount: string; invoice: string | null; reason: string | null };
  status: 'pending' | 'ignored' | 'unmatched';
};
export type Checkpoint = { lt: string; hash: string | null };
export type Scope = { network: 'testnet' | 'mainnet'; treasury: string };
export function digestScope(scope: Scope) {
  return createHash('sha256').update(scope.network + ':' + scope.treasury).digest('hex');
}
export class DepositStore {
  readonly pool: Pool;
  constructor(url: string) {
    if (!url) throw new Error('DEPOSIT_DATABASE_URL is required');
    this.pool = new Pool({ connectionString: url, max: 12, connectionTimeoutMillis: 5000 });
    this.pool.on('error', () => console.error('[Deposits] PostgreSQL pool unavailable'));
  }
  async close() { await this.pool.end(); }
  async migrate() { await this.pool.query(DEPOSIT_SCHEMA); }
  async initialize(scope: Scope, anchor: Checkpoint) {
    await this.pool.query(`INSERT INTO da_deposit_cursor(network,treasury,lt,hash) VALUES ($1,$2,$3,$4)
      ON CONFLICT DO NOTHING`, [scope.network,scope.treasury,anchor.lt,anchor.hash]);
  }
  async cursor(scope: Scope, client: Pool | PoolClient = this.pool, lock = false): Promise<Checkpoint> {
    const result = await client.query(`SELECT lt::text,hash FROM da_deposit_cursor WHERE network=$1 AND treasury=$2${lock ? ' FOR UPDATE' : ''}`, [scope.network,scope.treasury]);
    if (!result.rows[0]) throw new Error('Deposit cursor must be explicitly initialized');
    return result.rows[0] as Checkpoint;
  }
  async persist(client: PoolClient, scope: Scope, expected: Checkpoint, rows: InboxRow[], advance: boolean) {
    if (!rows.length) return;
    await client.query('BEGIN');
    try {
      const current = await this.cursor(scope,client,true);
      if (advance && (current.lt !== expected.lt || current.hash !== expected.hash)) throw new Error('Cursor changed');
      await client.query(`INSERT INTO da_deposit_inbox(network,treasury,hash,lt,prev_lt,prev_hash,payload,status)
        SELECT $1,$2,x.hash,x.lt::numeric,x.prev_lt::numeric,x.prev_hash,x.payload,x.status
        FROM jsonb_to_recordset($3::jsonb) AS x(hash text,lt text,prev_lt text,prev_hash text,payload jsonb,status text)
        ON CONFLICT(network,treasury,hash) DO NOTHING`, [scope.network,scope.treasury,JSON.stringify(rows)]);
      const check = await client.query(`SELECT count(*)::int AS n FROM jsonb_to_recordset($3::jsonb) AS x(hash text,lt text,prev_lt text,prev_hash text,payload jsonb)
        JOIN da_deposit_inbox i ON i.network=$1 AND i.treasury=$2 AND i.hash=x.hash AND i.lt=x.lt::numeric AND i.prev_lt=x.prev_lt::numeric
        AND i.prev_hash IS NOT DISTINCT FROM x.prev_hash AND i.payload=x.payload`,
        [scope.network,scope.treasury,JSON.stringify(rows)]);
      if (check.rows[0].n !== rows.length) throw new Error('Inbox identity conflict');
      if (advance) {
        const last=rows[rows.length-1];
        await client.query('UPDATE da_deposit_cursor SET lt=$3,hash=$4,updated_at=now() WHERE network=$1 AND treasury=$2',
          [scope.network,scope.treasury,last.lt,last.hash]);
      }
      await client.query('COMMIT');
    } catch (e) { await client.query('ROLLBACK'); throw e; }
  }
  async withScannerLock<T>(scope: Scope, fn: (client: PoolClient, assertLease: () => Promise<void>) => Promise<T>): Promise<T | undefined> {
    const redis=await sharedRedis(), key='dreamarena:deposit:scanner:'+digestScope(scope);
    const token=randomBytes(24).toString('hex'), ttl=120000;
    const client=await this.pool.connect();
    let pgLocked=false, redisLocked=false, lost=false, destroy=false;
    let timer: ReturnType<typeof setInterval> | undefined;
    try {
      const lock=await client.query('SELECT pg_try_advisory_lock(hashtextextended($1,0)) AS ok',[key]);
      if (!lock.rows[0].ok) return undefined;
      pgLocked=true;
      redisLocked=(await redis.set(key,token,{NX:true,PX:ttl})) === 'OK';
      if (!redisLocked) return undefined;
      const assertLease=async () => {
        if (lost || !await renewScannerLease(redis,key,token,ttl)) { lost=true; throw new Error('Scanner lease lost'); }
      };
      timer=setInterval(() => { void assertLease().catch(() => {lost=true;}); },30000);
      return await fn(client,assertLease);
    } finally {
      if (timer) clearInterval(timer);
      if (redisLocked) await releaseScannerLease(redis,key,token).catch(() => undefined);
      if (pgLocked) {
        try { await client.query('SELECT pg_advisory_unlock(hashtextextended($1,0))',[key]); }
        catch { destroy=true; }
      }
      client.release(destroy);
    }
  }
  async touch(scope: Scope) {
    await this.pool.query('UPDATE da_deposit_cursor SET updated_at=now() WHERE network=$1 AND treasury=$2',[scope.network,scope.treasury]);
  }
  async healthy(scope: Scope) {
    const r=await this.pool.query("SELECT updated_at > now()-interval '90 seconds' AS ok FROM da_deposit_cursor WHERE network=$1 AND treasury=$2",[scope.network,scope.treasury]);
    return Boolean(r.rows[0]?.ok && (await (await sharedRedis()).ping()) === 'PONG');
  }
  async overlapStart(scope: Scope, count = 1000): Promise<Checkpoint> {
    const r=await this.pool.query(`SELECT prev_lt::text,prev_hash FROM da_deposit_inbox
      WHERE network=$1 AND treasury=$2 ORDER BY lt DESC OFFSET $3 LIMIT 1`,[scope.network,scope.treasury,count-1]);
    if (r.rows[0]) return {lt:r.rows[0].prev_lt,hash:r.rows[0].prev_hash};
    const first=await this.pool.query(`SELECT prev_lt::text,prev_hash FROM da_deposit_inbox
      WHERE network=$1 AND treasury=$2 ORDER BY lt ASC LIMIT 1`,[scope.network,scope.treasury]);
    return first.rows[0] ? {lt:first.rows[0].prev_lt,hash:first.rows[0].prev_hash} : this.cursor(scope);
  }
  async processChunk(scope: Scope, credit: (row: InboxRow) => 'credited'|'duplicate'|'unmatched', size = 100): Promise<number> {
    const client=await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result=await client.query(`SELECT lt::text,hash,prev_lt::text,prev_hash,payload,status
        FROM da_deposit_inbox WHERE network=$1 AND treasury=$2 AND status='pending'
        ORDER BY lt FOR UPDATE SKIP LOCKED LIMIT $3`,[scope.network,scope.treasury,size]);
      const outcomes: {hash:string;status:string}[]=[];
      for (const row of result.rows as InboxRow[]) outcomes.push({hash:row.hash,status:credit(row)});
      if (outcomes.length) await client.query(`UPDATE da_deposit_inbox i SET status=x.status,processed_at=now()
        FROM jsonb_to_recordset($3::jsonb) AS x(hash text,status text)
        WHERE i.network=$1 AND i.treasury=$2 AND i.hash=x.hash`,[scope.network,scope.treasury,JSON.stringify(outcomes)]);
      await client.query('COMMIT');
      return outcomes.length;
    } catch(e) { await client.query('ROLLBACK'); throw e; }
    finally { client.release(); }
  }
}
