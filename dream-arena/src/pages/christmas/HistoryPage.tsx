import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Play } from 'lucide-react';
import { useArenaLive } from '../../components/ArenaLiveContext';
import { TOURNAMENT_TIERS, formatCurrency } from '../../config/tournamentConfig';
export default function HistoryPage() {
  const live=useArenaLive(), navigate=useNavigate();
  const [now,setNow]=useState(Date.now);
  useEffect(()=>{const t=setInterval(()=>setNow(Date.now()),30000);return ()=>clearInterval(t);},[]);
  if (!live.session) return <div className="clay-card p-6 space-y-3"><h1>History</h1>
    <button className="clay-btn-primary rounded-xl p-3" onClick={()=>void live.connect()}>Connect Wallet</button></div>;
  return <section className="space-y-5"><h1 className="font-display font-bold text-3xl">History</h1>
    {!live.state?.entries.length && <p>No tournament entries yet.</p>}
    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">{live.state?.entries.map(e=>{
      const tier=TOURNAMENT_TIERS[e.tier==='premium'?'tier_5':'tier_1'];
      const mins=Math.max(0,Math.ceil((e.deadlineAt-now)/60000));
      return <article key={e.id} className="arena-room-card clay-card overflow-hidden">
        <img src={TOURNAMENT_TIERS[e.artKey==='royal'?'tier_5':'tier_1'].artworkSrc} alt="" className="w-full aspect-[16/9] object-cover"/>
        <div className="p-5 space-y-4">
          <div className="flex items-center justify-between gap-2"><h2 className="font-display font-bold text-xl">{e.name}</h2><span className="text-xs font-bold">{e.status}</span></div>
          <p className="text-sm">{e.gameName}</p>
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div><dt>Prize Pool</dt><dd>{formatCurrency(e.prizePoolNano,0)}</dd></div>
            <div><dt>Entry Fee</dt><dd>{formatCurrency(e.entryFeeNano)}</dd></div>
            <div><dt>Your Score</dt><dd>{e.score ?? 'Not submitted'}</dd></div>
            <div><dt>Players</dt><dd>{e.count}/{e.capacity}</dd></div>
            <div><dt>Time Remaining</dt><dd>{['Completed','Refunded'].includes(e.status)?'—':Math.floor(mins/60)+'h '+mins%60+'m'}</dd></div>
            {e.status==='Completed' && <><div><dt>Result</dt><dd>#{e.rank}</dd></div><div><dt>Prize</dt><dd>{formatCurrency(e.prizeNano)}</dd></div></>}
            {e.status==='Refunded' && <div><dt>Refund</dt><dd>{formatCurrency(e.refundNano)}</dd></div>}
          </dl>
          {e.canPlay && <button className="clay-btn-mint rounded-xl w-full min-h-[44px] flex justify-center items-center gap-2" onClick={()=>navigate('/tournaments/'+e.id+'/play')}><Play size={16}/> Play Attempt</button>}
        </div>
      </article>;
    })}</div>
  </section>;
}
