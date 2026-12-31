import type pg from 'pg';
import {TOURNAMENT_TIERS, centsToGramString, maskWalletTag, type TournamentTierId} from '../src/lib/tournamentEngine.js';
import {startOrRestartOfficialSession,processCupBooAnswer,processCupBooDisconnect,sanitizeSessionForClient,safeTokenEquals,type CupBooSession} from './cupBooSession.js';

export function nanoText(n:string|bigint):string {
 const x=BigInt(n);return (x/1000000000n).toString()+'.'+(x%1000000000n).toString().padStart(9,'0').replace(/0+$/,'').padEnd(2,'0');
}
export async function roomDetails(db:pg.Pool,uid:string,id:string) {
 const c=await db.connect();
 try {
  await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  const {rows:[r]}=await c.query("SELECT r.* FROM dreamarena.tournament_rooms r JOIN dreamarena.tournament_entries e ON e.room_id=r.id AND e.user_id=$1 WHERE r.id=$2 AND r.engine_version=4",[uid,id]);
  if(!r){await c.query('COMMIT');return null;}
  const {rows}=await c.query('SELECT * FROM dreamarena.tournament_room_rows($1,$2)',[id,uid]);
  await c.query('COMMIT');
  const cfg=TOURNAMENT_TIERS[r.tier_id as TournamentTierId];
  if(!cfg)throw Error('Unknown snapshot tier');
  const self=rows.find(x=>x.user_id===uid);
  const leaderboard=rows.map(x=>({position:x.final_rank,isSharedRank:x.final_rank!==null&&rows.filter(y=>y.final_rank===x.final_rank).length>1,displayTag:maskWalletTag(x.address),isSelf:x.user_id===uid,submitted:x.submitted,score:x.score,level:x.score,scoreMasked:x.submitted&&x.score===null,durationMs:x.duration_ms===null?null:Number(x.duration_ms),prizeCents:Number(BigInt(x.prize_nano))/10000000,prizeGram:nanoText(x.prize_nano),prizeClaimed:x.claimed,suspicious:x.suspicious,prizeClaimable:!x.held&&!x.claimed&&BigInt(x.prize_nano)>0n}));
  return {ok:true,room:{id:r.id,roomNumber:r.room_number,name:cfg.title,tierId:cfg.id,tierSlug:cfg.slug,status:r.status,maxPlayers:100,playersJoined:rows.length,submittedCount:rows.filter(x=>x.submitted).length,entryGram:centsToGramString(cfg.entryCents),prizePoolGram:centsToGramString(cfg.prizePoolCents),createdAt:+r.created_at,expiresAt:+r.expires_at,extendedOnce:r.extended_once,settledAt:r.settled_at?+r.settled_at:null,userJoined:!!self,userSubmitted:self?.submitted??false,userScore:self?.score??null,userRank:self?.final_rank??null,userPrizeGram:nanoText(self?.prize_nano??'0'),userPrizeClaimed:self?.claimed??false,disconnectCount:self?.disconnect_count??0},
   tier:{id:cfg.id,slug:cfg.slug,title:cfg.title,prizeSlots:cfg.prizeSlots.map(x=>({...x,amountGram:centsToGramString(x.amountCents)}))},leaderboard};
 }catch(e){await c.query('ROLLBACK').catch(()=>{});throw e;}finally{c.release();}
}
export async function gameAction(db:pg.Pool,uid:string,room:string,action:'start'|'answer'|'disconnect',body:any) {
 const c=await db.connect();
 try{
  await c.query('BEGIN');
  const {rows:[w]}=await c.query('SELECT address FROM dreamarena.wallets WHERE user_id=$1',[uid]);
  if(!w){await c.query('ROLLBACK');return {ok:false,status:403,error:'Verified wallet required'};}
  const {rows:[entry]}=await c.query('SELECT dreamarena.tournament_game_load($1,$2) AS state',[room,uid]);
  let s:CupBooSession|undefined=entry.state??undefined;
  const now=Date.now();
  let result:any;
  if(action==='start'){
   const r=startOrRestartOfficialSession(s,room,w.address,now);
   if(!r.ok){await c.query('ROLLBACK');return r;}
   s=r.session;result={ok:true,session:sanitizeSessionForClient(s)};
  } else {
   if(!s||typeof body.sessionToken!=='string'||!safeTokenEquals(s.sessionToken,body.sessionToken)){await c.query('ROLLBACK');return {ok:false,status:403,error:'Invalid official session'};}
   if(action==='answer'){
    if(typeof body.roundToken!=='string'||!Number.isInteger(body.roundNumber)||![-1,0,1,2].includes(body.selectedSlot)){await c.query('ROLLBACK');return {ok:false,status:400,error:'Invalid answer'};}
    result=processCupBooAnswer(s,{sessionToken:body.sessionToken,roundToken:body.roundToken,roundNumber:body.roundNumber,selectedSlot:body.selectedSlot,nowMs:now});
   }else result={ok:true,...processCupBooDisconnect(s,body.sessionToken,now)};
  }
  await c.query('SELECT dreamarena.tournament_game_save($1,$2,$3)',[room,uid,JSON.stringify(s)]);
  await c.query('COMMIT');return result;
 }catch(e){await c.query('ROLLBACK').catch(()=>{});throw e;}finally{c.release();}
}
