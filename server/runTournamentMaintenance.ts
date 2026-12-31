import pg from 'pg';
async function run(){
 if(process.env.TON_NETWORK!=='testnet'||process.env.DA_TOURNAMENT_MAINTENANCE!=='yes')throw Error('Maintenance disabled');
 const url=new URL(process.env.DA_TOURNAMENT_MAINTENANCE_URL||'');
 if(!['127.0.0.1','localhost','[::1]'].includes(url.hostname)||url.username!=='dreamarena_maintenance'||url.pathname!=='/dreamarena_testnet'||url.search||url.hash)throw Error('Restricted Testnet maintenance role required');
 const db=new pg.Pool({connectionString:url.href,max:1,connectionTimeoutMillis:3000,statement_timeout:10000});
 try{
  const {rows}=await db.query("SELECT id FROM dreamarena.tournament_rooms WHERE engine_version=4 AND status='active' AND expires_at<=now() ORDER BY expires_at LIMIT 100");
  const counts:Record<string,number>={};
  for(const row of rows){const {rows:[r]}=await db.query('SELECT dreamarena.expire_tournament($1) AS state',[row.id]);counts[r.state]=(counts[r.state]||0)+1;}
  console.log('Tournament maintenance outcomes:',counts);
 }finally{await db.end();}
}
run().catch(()=>{console.error('Maintenance failed; no fabricated result.');process.exitCode=1;});
