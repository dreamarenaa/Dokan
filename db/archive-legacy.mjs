// Stores exact reviewed export bytes in a restricted database for reconciliation.
// Never creates spendable balances or imports a mainnet source.
import pg from 'pg';
import {readFile,stat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const u=new URL(process.env.DREAMARENA_MIGRATION_URL||'');
if(!['127.0.0.1','localhost','[::1]'].includes(u.hostname)||u.pathname!=='/dreamarena_testnet'||u.username!=='dreamarena_migrator'||u.search||u.hash||process.env.DREAMARENA_SOURCE_NETWORK!=='testnet')throw Error('Explicit local testnet source and migration account required');
const [name,file]=process.argv.slice(2);
if(!['users','stats','blockchain_transactions','withdrawals','tournament_state','tournament_rooms','tournament_participants','tournament_records','partners','ledger_entries','tournament_settlements','tournament_tier_configs','scanner_cursors','audit_logs'].includes(name)||!file)throw Error('Known source export and JSON path required');
if((await stat(file)).size>50*1024*1024)throw Error('Export exceeds reviewed batch limit');
const raw=await readFile(file), hash=createHash('sha256').update(raw).digest('hex');
const c=new pg.Client({connectionString:u.href,connectionTimeoutMillis:5000});
try{
 await c.connect();await c.query('BEGIN');
 const {rows:[r]}=await c.query("SELECT CASE WHEN jsonb_typeof($1::jsonb)='array' THEN jsonb_array_length($1::jsonb) WHEN jsonb_typeof($1::jsonb)='object' AND $2='tournament_state' THEN 1 ELSE NULL END AS count",[raw.toString('utf8'),name]);
 if(r.count===null)throw Error('Unexpected JSON export shape');
 await c.query('INSERT INTO dreamarena.legacy_archives(source_name,file_sha256,contents,record_count) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING',[name,hash,raw,r.count]);
 const {rows:[saved]}=await c.query('SELECT contents,record_count FROM dreamarena.legacy_archives WHERE source_name=$1 AND file_sha256=$2',[name,hash]);
 if(!saved.contents.equals(raw)||Number(saved.record_count)!==Number(r.count))throw Error('Archive reconciliation failed');
 await c.query('COMMIT');console.log('Exact archive bytes and record count verified. No operational migration performed.');
}catch{await c.query('ROLLBACK').catch(()=>{});console.error('Archive failed');process.exitCode=1;}finally{await c.end();}
