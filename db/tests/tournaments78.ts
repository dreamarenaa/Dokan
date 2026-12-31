import assert from 'node:assert/strict';
import pg from 'pg';
import {gameAction,roomDetails} from '../../server/tournaments.js';
if(process.env.DREAMARENA_TEST_DISPOSABLE!=='yes')throw Error('Disposable database required');
for(const raw of [process.env.DREAMARENA_MIGRATION_URL,process.env.DREAMARENA_DATABASE_URL]){
 const u=new URL(raw!);if(u.hostname!=='127.0.0.1'||u.pathname!=='/dreamarena_testnet')throw Error('Disposable local database only');
}
const owner=new pg.Pool({connectionString:process.env.DREAMARENA_MIGRATION_URL,max:10});
const app=new pg.Pool({connectionString:process.env.DREAMARENA_DATABASE_URL,max:12});
const q=(sql:string,args:any[]=[])=>owner.query(sql,args);
const join=async(u:string,t:string,k:string)=>(await app.query('SELECT dreamarena.join_tournament($1,$2,$3) AS id',[u,t,k])).rows[0].id;
const n=async(sql:string,args:any[]=[])=>Number((await q(sql,args)).rows[0].n);
try{
 assert.equal(await n('SELECT count(*) AS n FROM dreamarena.tournament_rooms WHERE engine_version=4'),0);
 const {rows:users}=await q("INSERT INTO dreamarena.users(telegram_id,display_name) SELECT 9000000+i,'Synthetic tournament fixture' FROM generate_series(1,101) i RETURNING id");
 for(const u of users){
  await q("INSERT INTO dreamarena.wallets(address,user_id) VALUES('0:'||lpad(to_hex($1::bigint+200000),64,'0'),$1)",[u.id]);
  await q("SELECT dreamarena.post_transfer('t78-fund:'||$1::bigint,'fixture','test-only',dreamarena.system_ledger_account('clearing'),dreamarena.user_ledger_account($1,'available'),50000000000)",[u.id]);
 }
 await q('INSERT INTO dreamarena.referrals VALUES($1,$2)',[users[0].id,users[1].id]);
 await assert.rejects(join(users[0].id,'tier_1_20','disabled'));
 await q('UPDATE dreamarena.tournament_control SET enabled=true');
 const rooms=await Promise.all(users.slice(0,100).map((u,i)=>join(u.id,'tier_1_20','join-'+i)));
 assert.equal(new Set(rooms).size,1);const room=rooms[0];
 const next=await join(users[100].id,'tier_1_20','join-100');assert.notEqual(room,next);
 assert.equal(await join(users[0].id,'tier_1_20','join-0'),room);assert.equal(await join(users[0].id,'tier_1_20','same-unplayed'),room);
 assert.equal(await n('SELECT count(*) AS n FROM dreamarena.tournament_entries WHERE room_id=$1',[room]),100);
 await assert.rejects(join(users[1].id,'tier_1_20','join-0'));
 const first=await gameAction(app,users[0].id,room,'start',{});assert(first.ok);
 const token=first.session.sessionToken;
 assert.equal((await gameAction(app,users[0].id,room,'disconnect',{sessionToken:token})).action,'retry_granted');
 const second=await gameAction(app,users[0].id,room,'start',{});assert.equal(second.session.attemptNumber,2);
 assert.equal((await gameAction(app,users[0].id,room,'disconnect',{sessionToken:second.session.sessionToken})).action,'finalized');
 const hidden=await roomDetails(app,users[1].id,room);assert(hidden);assert(hidden.leaderboard.every(x=>x.position===null&&x.prizeCents===0));assert.equal(hidden.leaderboard.find(x=>x.submitted)?.score,null);
 assert.equal(await roomDetails(app,users[100].id,room),null);
 // Other players' synthetic verified record fixtures inserted ONLY by migration owner.
 for(let i=1;i<100;i++)await q('SELECT dreamarena.record_tournament_result($1,$2,$3,$4,false)',[room,users[i].id,i<=2?10:1,i<=2?12341:50000+i]);
 assert.equal((await q('SELECT status FROM dreamarena.tournament_rooms WHERE id=$1',[room])).rows[0].status,'completed');
 assert.equal(await n('SELECT sum(amount_nano) AS n FROM dreamarena.prizes WHERE room_id=$1',[room]),100e9);
 assert.equal(await n('SELECT amount_nano AS n FROM dreamarena.prizes WHERE room_id=$1 AND user_id=$2',[room,users[1].id]),25e9);
 assert.equal(await n('SELECT amount_nano AS n FROM dreamarena.tournament_platform_due WHERE room_id=$1',[room]),19.9e9);
 const both=await Promise.all([app.query("SELECT dreamarena.claim_tournament_rewards($1,NULL,NULL)::text AS n",[users[1].id]),app.query("SELECT dreamarena.claim_tournament_rewards($1,NULL,NULL)::text AS n",[users[1].id])]);
 assert.equal(both.reduce((s,x)=>s+BigInt(x.rows[0].n),0n),25100000000n);
 await assert.rejects(q('SELECT dreamarena.record_tournament_result($1,$2,99,1,false)',[room,users[1].id]));
 await q("UPDATE dreamarena.tournament_rooms SET expires_at=now()-interval '1 second' WHERE id=$1",[next]);
 assert.equal((await q('SELECT dreamarena.expire_tournament($1) AS s',[next])).rows[0].s,'refunded');
 assert.equal((await q('SELECT dreamarena.expire_tournament($1) AS s',[next])).rows[0].s,'none');
 assert.equal(await n('SELECT count(*) AS n FROM dreamarena.refunds WHERE room_id=$1',[next]),1);
 assert.equal(await n('SELECT count(*) AS n FROM dreamarena.tournament_platform_due WHERE room_id=$1',[next]),0);
 // 50 users extend exactly once, then full refund.
 const mid=await Promise.all(users.slice(0,50).map((u,i)=>join(u.id,'tier_6_00','mid-'+i)));assert.equal(new Set(mid).size,1);
 await q("UPDATE dreamarena.tournament_rooms SET expires_at=now()-interval '1 second' WHERE id=$1",[mid[0]]);
 assert.equal((await q('SELECT dreamarena.expire_tournament($1) AS s',[mid[0]])).rows[0].s,'extended');
 await q("UPDATE dreamarena.tournament_rooms SET expires_at=now()-interval '1 second' WHERE id=$1",[mid[0]]);
 assert.equal((await q('SELECT dreamarena.expire_tournament($1) AS s',[mid[0]])).rows[0].s,'refunded');
 assert.equal(await n('SELECT count(*) AS n FROM dreamarena.refunds WHERE room_id=$1',[mid[0]]),50);
 // Full incomplete room remains locked and flagged for owner (no invented policy).
 const high=await Promise.all(users.slice(0,100).map((u,i)=>join(u.id,'tier_12_00','high-'+i)));assert.equal(new Set(high).size,1);
 await q("UPDATE dreamarena.tournament_rooms SET expires_at=now()-interval '1 second' WHERE id=$1",[high[0]]);
 assert.equal((await q('SELECT dreamarena.expire_tournament($1) AS s',[high[0]])).rows[0].s,'owner_review_required');
 assert.equal(await n('SELECT count(*) AS n FROM dreamarena.tournament_pending_review WHERE id=$1',[high[0]]),1);
 await assert.rejects(app.query('SELECT dreamarena.record_tournament_result($1,$2,100,1,false)',[high[0],users[0].id]));
 // Complete full room naturally after its lagging records arrive.
 for(let i=0;i<100;i++)await q('SELECT dreamarena.record_tournament_result($1,$2,$3,1000,$4)',[high[0],users[i].id,i===0?10:1,i===0]);
 assert.equal(await n('SELECT sum(amount_nano) AS n FROM dreamarena.prizes WHERE room_id=$1',[high[0]]),1000e9);
 assert.equal(await n('SELECT sum(amount_nano) AS n FROM dreamarena.prizes WHERE room_id=$1 AND held',[high[0]]),300e9);
 const mid2=await Promise.all(users.slice(0,100).map((u,i)=>join(u.id,'tier_6_00','mid2-'+i)));assert.equal(new Set(mid2).size,1);
 for(let i=0;i<100;i++)await q('SELECT dreamarena.record_tournament_result($1,$2,$3,1000,false)',[mid2[0],users[i].id,100-i]);
 assert.equal(await n('SELECT sum(amount_nano) AS n FROM dreamarena.prizes WHERE room_id=$1',[mid2[0]]),500e9);
 assert.equal(await n('SELECT sum(amount_nano) AS n FROM dreamarena.tournament_platform_due WHERE room_id=$1',[mid2[0]]),99.5e9);
 assert.equal(await n('SELECT count(*) AS n FROM (SELECT transaction_id,sum(amount_nano) AS v FROM dreamarena.ledger_entries GROUP BY transaction_id HAVING sum(amount_nano)<>0) x'),0);
 assert.equal(await n('SELECT sum(balance_nano) AS n FROM dreamarena.ledger_accounts'),0);
 console.log('Tournament PostgreSQL: 100 concurrent joins, 101st room, idempotency, persistent retry, hidden rank, tie settlement, claim race, expiry/refund, extension, full incomplete review and ledger conservation passed.');
}finally{
 await q('UPDATE dreamarena.tournament_control SET enabled=false').catch(()=>{});await app.end();await owner.end();
}
