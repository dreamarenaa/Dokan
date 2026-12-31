import pg from 'pg';
export function createPool(raw: string) {
  const u = new URL(raw);
  if (!['postgres:', 'postgresql:'].includes(u.protocol) || !['127.0.0.1','localhost','[::1]'].includes(u.hostname) ||
    u.pathname !== '/dreamarena_testnet' || u.username !== 'dreamarena_app' || u.search || u.hash) {
    throw new Error('Dedicated local testnet application database required.');
  }
  const pool = new pg.Pool({connectionString:u.href,max:5,connectionTimeoutMillis:3000,idleTimeoutMillis:15000,
    statement_timeout:5000,query_timeout:6000,application_name:'dreamarena-stage'});
  pool.on('error', () => console.error('Dream Arena database connection lost.'));
  return pool;
}
export async function databaseReady(db: pg.Pool) {
  try {
    const {rows:[row]} = await db.query("SELECT current_user='dreamarena_app' AND current_database()='dreamarena_testnet' AND EXISTS (SELECT 1 FROM dreamarena.schema_migrations WHERE version='001_private_schema.sql') AND EXISTS (SELECT 1 FROM dreamarena.schema_migrations WHERE version='002_legacy_archive.sql') AND EXISTS (SELECT 1 FROM dreamarena.schema_migrations WHERE version='003_testnet_finance.sql') AND EXISTS (SELECT 1 FROM dreamarena.schema_migrations WHERE version='004_tournaments.sql') AND EXISTS (SELECT 1 FROM dreamarena.schema_migrations WHERE version='005_withdrawal_dispatch.sql') AND to_regclass('dreamarena.ledger_transactions') IS NOT NULL AND to_regclass('dreamarena.wallet_challenges') IS NOT NULL AS ready");
    if(row?.ready!==true)return false;
    await db.query('SELECT id FROM dreamarena.users LIMIT 0');
    await db.query('SELECT id FROM dreamarena.ledger_transactions LIMIT 0');
    await db.query('SELECT digest FROM dreamarena.wallet_challenges LIMIT 0');
    return true;
  } catch { return false; }
}
