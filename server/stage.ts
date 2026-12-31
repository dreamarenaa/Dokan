import express, {type Request,type Response,type NextFunction} from 'express';
import fs from 'node:fs';
import path from 'node:path';
import type pg from 'pg';
import {TOURNAMENT_TIER_LIST,maskWalletTag} from '../src/lib/tournamentEngine.js';
import {roomDetails,gameAction,nanoText} from './tournaments.js';
import {createPool,databaseReady} from './privateDb.js';
import {digest,token,equalHex,verifyTelegram,verifyWalletProof} from './identity.js';
export {databaseReady};
export type StageConfig = {databaseUrl:string;botToken:string;origin:string};
export function loadStageConfig(env:NodeJS.ProcessEnv):StageConfig {
 if(env.TON_NETWORK!=='testnet'||env.AUTO_WITHDRAW_ENABLED!=='false') throw new Error('Testnet-only stage with withdrawals disabled required.');
 for(const k of ['HOT_WALLET_MNEMONIC','TON_HOT_WALLET_MNEMONIC','SUPABASE_SERVICE_ROLE_KEY','WITHDRAW_TONCENTER_API_KEY','DEPOSIT_TONCENTER_API_KEY']) if(env[k]) throw new Error('Privileged financial credentials forbidden.');
 const origin=new URL(env.DREAMARENA_ORIGIN || '');
 if(origin.protocol!=='https:'||origin.origin!==env.DREAMARENA_ORIGIN||origin.username||origin.password) throw new Error('Exact HTTPS origin required.');
 if(!env.DREAMARENA_DATABASE_URL||!env.TELEGRAM_BOT_TOKEN) throw new Error('Missing private database or Telegram authentication configuration.');
 return {databaseUrl:env.DREAMARENA_DATABASE_URL,botToken:env.TELEGRAM_BOT_TOKEN,origin:origin.origin};
}
type AuthRequest=Request & {identity?:{id:string;session:string}};
const wrap=(f:(req:AuthRequest,res:Response,next:NextFunction)=>Promise<unknown>)=>(req:Request,res:Response,next:NextFunction)=>{f(req,res,next).catch(next);};
function cookie(req:Request,name:string) {
 const values=(req.headers.cookie||'').split(';').map(x=>x.trim()).filter(x=>x.startsWith(name+'='));
 const value=values.length===1?values[0].slice(name.length+1):'';
 return /^[A-Za-z0-9_-]{43}$/.test(value)?value:null;
}
export function createStageApp(config:StageConfig,clientDir:string,db:pg.Pool) {
 const app=express(); app.disable('x-powered-by'); app.set('query parser','simple');
 app.use((_req,res,next)=>{
  res.set({'Content-Security-Policy':"default-src 'self'; script-src 'self' https://telegram.org; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' https: data: blob:; connect-src 'self' https: wss:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'",'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Cache-Control':'no-store','X-Frame-Options':'SAMEORIGIN','Permissions-Policy':'camera=(), microphone=(), geolocation=()','Strict-Transport-Security':'max-age=31536000'});
  next();
 });
 // Same-origin only; no CORS allowlist wildcard. Cookie-authenticated mutations require Origin.
 app.use('/api',(req,res,next)=>{
  if(!['GET','HEAD'].includes(req.method)&&req.headers.origin!==config.origin) return res.status(403).json({ok:false,code:'ORIGIN_FORBIDDEN',error:'Forbidden'});
  if(req.headers.origin&&req.headers.origin!==config.origin) return res.status(403).json({ok:false,code:'ORIGIN_FORBIDDEN',error:'Forbidden'});
  next();
 });
 app.use(express.json({limit:'16kb',strict:true}));
 // Single-process bounded limit, proxy forwards no trusted arbitrary IP header.
 const buckets=new Map<string,{count:number;until:number}>();
 function limit(scope:string,max:number) {return (req:Request,res:Response,next:NextFunction)=>{
  const now=Date.now(); for(const [key,value] of buckets) if(value.until<now) buckets.delete(key);
  const key=scope+':'+((req as AuthRequest).identity?.id||req.socket.remoteAddress||'local');
  if(buckets.size>=10000&&!buckets.has(key)) return res.sendStatus(429);
  let b=buckets.get(key);if(!b){b={count:0,until:now+60000};buckets.set(key,b);}
  if(++b.count>max)return res.status(429).json({ok:false,error:'Too many requests'});next();
 };}
 app.use('/api',limit('all',3000));
 const auth=wrap(async(req,res,next)=>{
  const t=cookie(req,'__Host-da');if(!t)return res.status(401).json({ok:false,code:'SESSION_REQUIRED',error:'Authentication required'});
  const session=digest(t);
  const {rows:[r]}=await db.query('SELECT s.user_id FROM dreamarena.sessions s JOIN dreamarena.users u ON u.id=s.user_id WHERE s.digest=$1 AND s.revoked_at IS NULL AND s.expires_at>now() AND NOT u.banned',[session]);
  if(!r)return res.status(401).json({ok:false,code:'SESSION_REQUIRED',error:'Authentication required'});
  req.identity={id:r.user_id,session};next();
 });
 app.get('/api/health-check',wrap(async(_req,res)=>{
  const ready=await databaseReady(db);res.status(ready?200:503).json({ok:ready,mode:'protected-stage',databaseReady:ready,financialOperationsEnabled:false});
 }));
 app.get('/api/config',(_req,res)=>res.json({ok:true,mode:'protected-stage',financialOperationsEnabled:false,systemConfig:{}}));
 app.get('/api/network/status',(_req,res)=>res.json({ok:true,mode:'protected-stage',network:'testnet',isTestnet:true,financialOperationsEnabled:false,autoWithdrawEnabled:false}));
 app.get('/api/tournaments/tiers',(_req,res)=>res.json({ok:true,source:'source-catalog',tiers:TOURNAMENT_TIER_LIST,financialOperationsEnabled:false}));
 app.post('/api/auth/telegram',limit('telegram',40),wrap(async(req,res)=>{
  const identity=verifyTelegram(req.body?.initData,config.botToken);
  if(!identity)return res.status(401).json({ok:false,error:'Invalid identity'});
  const t=token(),c=await db.connect();
  try{
   await c.query('BEGIN');
   await c.query('DELETE FROM dreamarena.auth_replays WHERE expires_at<now()');
   await c.query('DELETE FROM dreamarena.wallet_challenges WHERE expires_at<now()');
   await c.query('DELETE FROM dreamarena.sessions WHERE expires_at<now()');
   const replay=await c.query("INSERT INTO dreamarena.auth_replays VALUES($1,now()+interval '10 minutes') ON CONFLICT DO NOTHING",[identity.replay]);
   if(!replay.rowCount){await c.query('ROLLBACK');return res.status(401).json({ok:false,error:'Identity expired or already used'});}
   await c.query('INSERT INTO dreamarena.users(telegram_id,display_name) VALUES($1,$2) ON CONFLICT(telegram_id) DO NOTHING',[identity.telegramId,identity.displayName]);
   const {rows:[u]}=await c.query('SELECT id,banned FROM dreamarena.users WHERE telegram_id=$1',[identity.telegramId]);
   if(!u||u.banned){await c.query('ROLLBACK');return res.sendStatus(403);}
   await c.query("INSERT INTO dreamarena.sessions(digest,user_id,expires_at) VALUES($1,$2,now()+interval '1 hour')",[digest(t),u.id]);
   await c.query('COMMIT');
   res.cookie('__Host-da',t,{secure:true,httpOnly:true,sameSite:'strict',path:'/',maxAge:3600000}).json({ok:true});
  }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
 }));
 app.get('/api/auth/session',auth,wrap(async(req,res)=>{
  const {rows:[u]}=await db.query('SELECT telegram_id::text FROM dreamarena.users WHERE id=$1',[req.identity!.id]);
  res.json({ok:true,telegramId:u.telegram_id});
 }));
 app.post('/api/user/ping',auth,limit('presence',120),wrap(async(req,res)=>{
  await db.query('UPDATE dreamarena.users SET last_seen_at=now() WHERE id=$1',[req.identity!.id]);
  res.json({ok:true});
 }));
 app.get('/api/online-count',wrap(async(_req,res)=>{
  const {rows:[r]}=await db.query("SELECT count(*)::int AS n FROM dreamarena.users WHERE last_seen_at>now()-interval '45 seconds' AND NOT banned");
  res.json({ok:true,onlineCount:r.n});
 }));
 app.get('/api/ledger/my',auth,wrap(async(req,res)=>{
  const {rows}=await db.query("SELECT e.transaction_id::text AS id, t.reason AS type, sum(CASE WHEN t.reason IN ('tournament_entry','tournament_refund','tournament_claim','withdrawal_reserve','withdrawal_failed') THEN CASE WHEN a.kind='available' THEN e.amount_nano ELSE 0 END ELSE e.amount_nano END)::text AS amount_nano, max(e.created_at) AS \"createdAt\" FROM dreamarena.ledger_entries e JOIN dreamarena.ledger_accounts a ON a.id=e.account_id JOIN dreamarena.ledger_transactions t ON t.id=e.transaction_id WHERE a.user_id=$1 GROUP BY e.transaction_id,t.reason ORDER BY e.transaction_id DESC LIMIT 100",[req.identity!.id]);
  res.json({ok:true,entries:rows.map(r=>({...r,status:'completed'}))});
 }));
 app.get('/api/partnership/status',auth,wrap(async(req,res)=>{
  const {rows:[r]}=await db.query('SELECT partner_code,status FROM dreamarena.partnerships WHERE user_id=$1',[req.identity!.id]);
  res.json({ok:true,isPartner:r?.status==='active',status:r?.status||'not_member',partnerCode:r?.partner_code});
 }));
 app.post('/api/auth/logout',auth,wrap(async(req,res)=>{
  await db.query('UPDATE dreamarena.sessions SET revoked_at=now() WHERE digest=$1',[req.identity!.session]);res.clearCookie('__Host-da',{secure:true,httpOnly:true,sameSite:'strict',path:'/'}).json({ok:true});
 }));
 app.post('/api/auth/wallet/challenge',limit('wallet',40),auth,wrap(async(req,res)=>{
  const challenge=token();await db.query("INSERT INTO dreamarena.wallet_challenges(digest,session_digest,expires_at) VALUES($1,$2,now()+interval '5 minutes')",[digest(challenge),req.identity!.session]);res.json({ok:true,challenge});
 }));
 app.post('/api/auth/wallet/proof',limit('proof',30),auth,wrap(async(req,res)=>{
  const challenge=req.body?.proof?.payload;
  const address=typeof challenge==='string'?verifyWalletProof(req.body,new URL(config.origin).host,challenge):null;
  if(!address)return res.status(401).json({ok:false,error:'Invalid wallet proof'});
  const c=await db.connect();
  try{
   await c.query('BEGIN');
   const used=await c.query('UPDATE dreamarena.wallet_challenges SET used_at=now() WHERE digest=$1 AND session_digest=$2 AND used_at IS NULL AND expires_at>now()',[digest(challenge),req.identity!.session]);
   if(!used.rowCount){await c.query('ROLLBACK');return res.status(401).json({ok:false,error:'Challenge expired or already used'});}
   await c.query('INSERT INTO dreamarena.wallets(address,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[address,req.identity!.id]);
   const {rows:[w]}=await c.query('SELECT address FROM dreamarena.wallets WHERE user_id=$1',[req.identity!.id]);
   if(w?.address!==address){await c.query('ROLLBACK');return res.status(409).json({ok:false,error:'Wallet binding conflict'});}
   await c.query('COMMIT');res.json({ok:true,address});
  }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
 }));
 app.get('/api/me/profile',auth,wrap(async(req,res)=>{
  const {rows:[u]}=await db.query("SELECT w.address AS uid,u.display_name,u.points,u.group_id,u.created_at,b.available_nano::text,b.claimable_nano::text,(SELECT coalesce(sum(amount_nano),0)::text FROM dreamarena.tournament_rewards WHERE beneficiary=u.id AND kind='prize' AND claim_id IS NULL AND NOT held) AS prize_nano FROM dreamarena.users u JOIN dreamarena.wallets w ON w.user_id=u.id LEFT JOIN dreamarena.balances b ON b.user_id=u.id WHERE u.id=$1",[req.identity!.id]);
  if(!u)return res.status(404).json({ok:false,error:'Verified wallet required'});
  // Never synthesize a financial balance for an un-migrated account.
  res.json({ok:true,profile:u});
 }));
 app.get('/api/me/rank',auth,wrap(async(req,res)=>{
  const {rows:[r]}=await db.query('SELECT (SELECT count(*) FROM dreamarena.users v WHERE v.group_id=u.group_id AND (v.points>u.points OR (v.points=u.points AND v.id<u.id)))+1 AS rank FROM dreamarena.users u WHERE u.id=$1',[req.identity!.id]);res.json({ok:true,rank:Number(r.rank)});
 }));
 app.get('/api/me/referrals',auth,wrap(async(req,res)=>{
  const {rows}=await db.query("SELECT 'ref-'||u.id::text AS uid,u.display_name,u.created_at FROM dreamarena.referrals r JOIN dreamarena.users u ON u.id=r.user_id WHERE r.referrer_id=$1 ORDER BY u.created_at DESC LIMIT 100",[req.identity!.id]);res.json({ok:true,recruits:rows});
 }));
 // Separate admin credential + live user session; never accepts a wallet address as authorization.
 app.post('/api/admin/auth',limit('admin',10),auth,wrap(async(req,res)=>{
  const secret=req.body?.credential;
  if(typeof secret!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(secret))return res.sendStatus(403);
  const {rows:[r]}=await db.query('SELECT c.credential_digest FROM dreamarena.admin_credentials c WHERE c.user_id=$1 AND c.revoked_at IS NULL AND EXISTS (SELECT 1 FROM dreamarena.admin_roles WHERE user_id=c.user_id)',[req.identity!.id]);
  if(!r||!equalHex(r.credential_digest,digest(secret)))return res.sendStatus(403);
  const t=token();await db.query("INSERT INTO dreamarena.admin_sessions(digest,session_digest,expires_at) VALUES($1,$2,now()+interval '15 minutes')",[digest(t),req.identity!.session]);
  await db.query("INSERT INTO dreamarena.audit_logs(actor_id,event_type) VALUES($1,'admin_login')",[req.identity!.id]);
  res.cookie('__Host-da-admin',t,{secure:true,httpOnly:true,sameSite:'strict',path:'/',maxAge:900000}).json({ok:true});
 }));
 const admin=wrap(async(req,res,next)=>{
  const t=cookie(req,'__Host-da-admin');if(!t)return res.sendStatus(403);
  const {rowCount}=await db.query("SELECT 1 FROM dreamarena.admin_sessions a JOIN dreamarena.admin_roles r ON r.user_id=$3 JOIN dreamarena.admin_credentials c ON c.user_id=r.user_id AND c.revoked_at IS NULL WHERE a.digest=$1 AND a.session_digest=$2 AND a.revoked_at IS NULL AND a.expires_at>now() AND r.role IN ('auditor','operator')",[digest(t),req.identity!.session,req.identity!.id]);
  if(!rowCount)return res.sendStatus(403);next();
 });
 app.get('/api/admin/status',auth,admin,(_req,res)=>res.json({ok:true}));
 app.get('/api/admin/metrics',auth,admin,wrap(async(req,res)=>{
  const {rows:[r]}=await db.query("SELECT (SELECT count(*) FROM dreamarena.users)::text AS users,(SELECT count(*) FROM dreamarena.withdrawals WHERE status='pending')::text AS pending_withdrawals");
  await db.query("INSERT INTO dreamarena.audit_logs(actor_id,event_type) VALUES($1,'read_metrics')",[req.identity!.id]);res.json({ok:true,metrics:r});
 }));
 app.use('/api/admin',auth,admin,(_req,res)=>res.status(503).json({ok:false,error:'Admin operation unavailable'}));
 // Protected testnet tournament API. DB gate is disabled by default; no address from body authorizes an operation.
 const tournamentGate=wrap(async(_req,res,next)=>{
  const {rows:[r]}=await db.query('SELECT enabled FROM dreamarena.tournament_control WHERE singleton');
  if(!r?.enabled)return res.status(503).json({ok:false,code:'STAGE_FEATURE_DISABLED',error:'Testnet tournaments disabled'});
  next();
 });
 const roomId=(v:unknown):v is string=>typeof v==='string'&&/^da4-[1-9][0-9]{0,18}$/.test(v);
 app.get('/api/tournaments/my-rooms',auth,wrap(async(req,res)=>{
  const {rows}=await db.query("SELECT r.id FROM dreamarena.tournament_rooms r JOIN dreamarena.tournament_entries e ON e.room_id=r.id WHERE e.user_id=$1 AND r.engine_version=4 ORDER BY r.created_at DESC LIMIT 100",[req.identity!.id]);
  const rooms=[];for(const row of rows){const d=await roomDetails(db,req.identity!.id,row.id);if(d)rooms.push(d.room);}
  res.json({ok:true,open:rooms.filter(x=>x.status==='active'),closed:rooms.filter(x=>x.status!=='active')});
 }));
 app.get('/api/tournaments/room/:roomId',auth,wrap(async(req,res)=>{
  if(!roomId(req.params.roomId))return res.sendStatus(404);
  const d=await roomDetails(db,req.identity!.id,req.params.roomId);
  return d?res.json(d):res.status(404).json({ok:false,error:'Room unavailable'});
 }));
 app.post('/api/tournaments/join',auth,tournamentGate,limit('tournamentJoin',120),wrap(async(req,res)=>{
  const {tier,idempotencyKey,acceptedRules}=req.body||{};
  if(acceptedRules!==true||!TOURNAMENT_TIER_LIST.some(t=>t.id===tier)||typeof idempotencyKey!=='string'||! /^[A-Za-z0-9_:-]{1,128}$/.test(idempotencyKey))return res.status(400).json({ok:false,error:'Invalid tournament entry'});
  try{
   const {rows:[r]}=await db.query('SELECT dreamarena.join_tournament($1,$2,$3) AS id',[req.identity!.id,tier,idempotencyKey]);
   const d=await roomDetails(db,req.identity!.id,r.id);if(!d)throw Error('Missing joined room');
   res.json(d);
  }catch(e:any){if(e.code==='23514')return res.status(409).json({ok:false,error:'Insufficient available balance'});throw e;}
 }));
 for(const action of ['start','answer','disconnect'] as const){
  app.post('/api/tournaments/cup-boo/'+action,auth,tournamentGate,limit('game-'+action,180),express.text({type:'text/plain',limit:'16kb'}),wrap(async(req,res)=>{
   let body=req.body;if(typeof body==='string'){try{body=JSON.parse(body);}catch{return res.sendStatus(400);}}
   if(!roomId(body?.roomId))return res.sendStatus(400);
   const result=await gameAction(db,req.identity!.id,body.roomId,action,body);
   res.status(result.ok?200:result.status||409).json(result);
  }));
 }
 app.post('/api/tournaments/claim-prize',auth,tournamentGate,wrap(async(req,res)=>{
  if(!roomId(req.body?.roomId))return res.sendStatus(400);
  const {rows:[r]}=await db.query("SELECT dreamarena.claim_tournament_rewards($1,$2,'prize')::text AS amount",[req.identity!.id,req.body.roomId]);
  res.json({ok:true,amountGram:nanoText(r.amount)});
 }));
 app.post('/api/claim-prize',auth,tournamentGate,wrap(async(req,res)=>{
  const {rows:[r]}=await db.query("SELECT dreamarena.claim_tournament_rewards($1,NULL,'prize')::text AS amount",[req.identity!.id]);
  res.json({ok:true,amountGram:nanoText(r.amount)});
 }));
 app.post('/api/referrals/claim-tournament',auth,tournamentGate,wrap(async(req,res)=>{
  const id=req.body?.roomId??null;if(id!==null&&!roomId(id))return res.sendStatus(400);
  const {rows:[r]}=await db.query("SELECT dreamarena.claim_tournament_rewards($1,$2,'referral')::text AS amount",[req.identity!.id,id]);
  res.json({ok:true,totalClaimedGram:nanoText(r.amount)});
 }));
 app.get('/api/referrals/tournament-summary',auth,wrap(async(req,res)=>{
  const {rows}=await db.query("SELECT r.id,r.status,r.tier_id,r.terms_snapshot->>'title' AS title,e.user_id,w.address,CASE WHEN r.status='active' THEN (r.terms_snapshot->>'referral_nano')::bigint WHEN r.status='completed' THEN coalesce(t.amount_nano,0) ELSE 0 END::text AS amount,t.claim_id IS NOT NULL AS claimed FROM dreamarena.tournament_entries e JOIN dreamarena.tournament_rooms r ON r.id=e.room_id JOIN dreamarena.wallets w ON w.user_id=e.user_id LEFT JOIN dreamarena.tournament_rewards t ON t.room_id=e.room_id AND t.source_user=e.user_id AND t.kind='referral' WHERE e.referrer_id=$1 AND r.engine_version=4 ORDER BY e.joined_at DESC",[req.identity!.id]);
  const sum=(rs:typeof rows)=>rs.reduce((total,x)=>total+BigInt(x.amount),0n);
  const completed=rows.filter(x=>x.status==='completed'),pending=rows.filter(x=>x.status==='active'),claimable=completed.filter(x=>!x.claimed&&BigInt(x.amount)>0n),claimed=completed.filter(x=>x.claimed);
  const amounts={claimable:sum(claimable),claimed:sum(claimed),pending:sum(pending),totalEarned:sum(completed)};
  res.json({ok:true,claimableCents:Number(amounts.claimable)/10000000,claimedCents:Number(amounts.claimed)/10000000,pendingCents:Number(amounts.pending)/10000000,totalEarnedCents:Number(amounts.totalEarned)/10000000,claimableGram:nanoText(amounts.claimable),claimedGram:nanoText(amounts.claimed),pendingGram:nanoText(amounts.pending),totalEarnedGram:nanoText(amounts.totalEarned),claimableCount:claimable.length,completedCount:completed.length,pendingCount:pending.length,invitedCount:new Set(rows.map(x=>x.user_id)).size,items:rows.slice(0,100).map(x=>({roomId:x.id,roomName:x.title,tierId:x.tier_id,referredAddress:x.user_id,referredTag:maskWalletTag(x.address),roomStatus:x.status,rewardCents:Number(x.amount)/10000000,rewardGram:nanoText(x.amount),claimed:x.claimed,claimable:x.status==='completed'&&!x.claimed&&BigInt(x.amount)>0n}))});
 }));
 // No financial, gameplay mutation, legacy Supabase, or general database proxy.
 app.use('/api',(_req,res)=>res.status(503).json({ok:false,code:'STAGE_FEATURE_DISABLED',error:'Unavailable in controlled stage.'}));
 app.use((req,res,next)=>{
  if(!['GET','HEAD'].includes(req.method)||/\.(?:map|cjs|ts|pem|key|env|log|sql)$/i.test(req.path)||req.path.split('/').some(p=>p.startsWith('.')))return res.sendStatus(404);
  next();
 });
 app.use(express.static(clientDir,{dotfiles:'deny',index:false}));
 app.get('*',(req,res)=>{if(path.extname(req.path))return res.sendStatus(404);res.sendFile(path.join(clientDir,'index.html'));});
 app.use((_err:unknown,_req:Request,res:Response,_next:NextFunction)=>{res.status(503).json({ok:false,code:'DEPENDENCY_UNAVAILABLE',error:'Request unavailable'});});
 return app;
}
export function startStage() {
 const config=loadStageConfig(process.env),db=createPool(config.databaseUrl),clientDir=path.resolve('dist/client');
 if(!fs.existsSync(path.join(clientDir,'index.html')))throw new Error('Client build missing.');
 createStageApp(config,clientDir,db).listen(4327,'127.0.0.1',()=>console.log('Dream Arena protected database stage listening.'));
}
