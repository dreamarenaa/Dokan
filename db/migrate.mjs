import pg from 'pg';
import { readFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const url = new URL(process.env.DREAMARENA_MIGRATION_URL || '');
if (!['127.0.0.1','localhost','[::1]'].includes(url.hostname) || url.pathname !== '/dreamarena_testnet' || url.username !== 'dreamarena_migrator' || url.search || url.hash) throw new Error('Migration requires isolated local testnet database and migration role');
const client = new pg.Client({connectionString:url.href,connectionTimeoutMillis:5000});
try {
 await client.connect();
 await client.query('BEGIN');
 await client.query("SELECT pg_advisory_xact_lock(75218396); SET LOCAL statement_timeout = '60s'");
 const dir = new URL('./migrations/',import.meta.url);
 for (const name of (await readdir(dir)).filter(n=>/^\d{3}_[a-z_]+\.sql$/.test(n)).sort()) {
  const sql=await readFile(new URL(name,dir),'utf8'), hash=createHash('sha256').update(sql).digest('hex');
  const {rows:[exists]}=await client.query("SELECT to_regclass('dreamarena.schema_migrations') IS NOT NULL AS ready");
  if (exists.ready) {
   const {rows:[row]}=await client.query('SELECT sha256 FROM dreamarena.schema_migrations WHERE version=$1',[name]);
   if(row) { if(row.sha256!==hash) throw new Error('Previously applied migration checksum mismatch'); continue; }
  }
  await client.query(sql);
  await client.query('INSERT INTO dreamarena.schema_migrations(version,sha256) VALUES($1,$2)',[name,hash]);
 }
 await client.query('COMMIT'); console.log('Database migrations verified.');
} catch { await client.query('ROLLBACK').catch(()=>{}); console.error('Migration failed; no migration committed.'); process.exitCode=1; }
finally { await client.end().catch(()=>{}); }
