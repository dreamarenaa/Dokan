import assert from 'node:assert/strict';
import pg from 'pg';
const url=process.env.DREAMARENA_MIGRATION_URL, appUrl=process.env.DREAMARENA_DATABASE_URL;
if(!url||!appUrl||process.env.DREAMARENA_TEST_DISPOSABLE!=='yes')throw Error('Explicit disposable database required');
for(const raw of [url,appUrl]){const u=new URL(raw);if(u.hostname!=='127.0.0.1'||u.pathname!=='/dreamarena_testnet')throw Error('Local test database required');}
const owner=new pg.Pool({connectionString:url,max:5}), app=new pg.Pool({connectionString:appUrl,max:2});
const q=(sql,args)=>owner.query(sql,args);
try {
 // Abort rather than modify any existing data.
 assert.equal((await q('SELECT count(*)::int AS n FROM dreamarena.users')).rows[0].n,0);
 assert.equal((await q('SELECT count(*)::int AS n FROM dreamarena.ledger_accounts')).rows[0].n,0);
 const {rows:[u]}=await q("INSERT INTO dreamarena.users(telegram_id,display_name) VALUES(1,'Synthetic test only') RETURNING id");
 const {rows:[clearing]}=await q("INSERT INTO dreamarena.ledger_accounts(kind) VALUES('clearing') RETURNING id");
 const {rows:[available]}=await q("INSERT INTO dreamarena.ledger_accounts(user_id,kind) VALUES($1,'available') RETURNING id",[u.id]);
 const {rows:[locked]}=await q("INSERT INTO dreamarena.ledger_accounts(user_id,kind) VALUES($1,'locked') RETURNING id",[u.id]);
 const transfer=async(key,from,to,amount,client=owner)=> (await client.query("SELECT dreamarena.post_transfer($1,'fixture',$1,$2,$3,$4) AS id",[key,from,to,amount])).rows[0].id;
 const initial=await transfer('fund',clearing.id,available.id,'100');
 assert.equal(await transfer('fund',clearing.id,available.id,'100'),initial);
 await assert.rejects(transfer('fund',clearing.id,available.id,'101'));
 const race=await Promise.allSettled([transfer('one',available.id,locked.id,'75'),transfer('two',available.id,locked.id,'75')]);
 assert.equal(race.filter(x=>x.status==='fulfilled').length,1);
 assert.equal(race.filter(x=>x.status==='rejected').length,1);
 await assert.rejects(transfer('negative',available.id,locked.id,'26'));
 const c=await owner.connect();try{await c.query('BEGIN');await transfer('rollback',available.id,locked.id,'10',c);await c.query('ROLLBACK');}finally{c.release();}
 const {rows:[balance]}=await q("SELECT available_nano::text,locked_nano::text FROM dreamarena.balances WHERE user_id=$1",[u.id]);
 assert.deepEqual(balance,{available_nano:'25',locked_nano:'75'});
 const {rows:[check]}=await q("SELECT count(*)::int AS n FROM (SELECT transaction_id,sum(amount_nano) AS total FROM dreamarena.ledger_entries GROUP BY transaction_id HAVING sum(amount_nano)<>0) q");
 assert.equal(check.n,0);
 assert.equal((await q('SELECT count(*)::int AS n FROM dreamarena.ledger_transactions')).rows[0].n,2);
 await assert.rejects(app.query("UPDATE dreamarena.ledger_accounts SET balance_nano=1"));
 await assert.rejects(transfer('unauthorized',clearing.id,available.id,'1',app));
 console.log('PostgreSQL: atomic ledger, idempotency, concurrent spend, negative balance, rollback, balanced postings and application privileges passed.');
} finally { await owner.end();await app.end(); }
