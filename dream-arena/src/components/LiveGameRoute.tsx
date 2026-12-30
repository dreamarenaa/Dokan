import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useArenaLive, type Challenge } from './ArenaLiveContext';
import PeekabooGamePage from '../pages/christmas/PeekabooGamePage';
import { previewRoom } from '../pages/christmas/TournamentsPage';

export default function LiveGameRoute() {
  const {id=''}=useParams(), live=useArenaLive(), navigate=useNavigate();
  const entry=live.state?.entries.find(e=>e.id===id);
  const [challenge,setChallenge]=useState<Challenge|null>(null);
  const [error,setError]=useState('');
  useEffect(()=>{
    if (!live.session || !entry?.canPlay || challenge) return;
    let cancelled=false;
    void live.start(id).then(c=>{if(!cancelled)setChallenge(c);}).catch(()=>{if(!cancelled)setError('Attempt unavailable.');});
    return ()=>{cancelled=true;};
  },[id,live.session,entry?.canPlay,challenge]);
  const game=useMemo(()=>{
    if (!entry || !challenge) return null;
    const room={...previewRoom(entry.tier==='premium'?'tier_5':'tier_1'),id:entry.id,
      roomCode:entry.name,title:entry.name,userJoined:true,userAttemptId:entry.id,
      filledCount:entry.count,deadlineAt:new Date(entry.deadlineAt).toISOString()};
    return {room,challenge,answer:(round:number,cup:number)=>live.answer(id,round,cup),
      finished:()=>{void live.refresh();}};
  },[entry,challenge,id,live]);
  if (game) return <PeekabooGamePage live={game}/>;
  return <div className="clay-card p-5 space-y-3"><p>{error || (!live.session?'Connect your wallet to resume.':entry?.canPlay?'Loading attempt…':'Attempt unavailable.')}</p>
    {!live.session && <button className="clay-btn-primary p-3 rounded-xl" onClick={()=>void live.connect()}>Connect Wallet</button>}
    <button className="clay-btn-secondary p-3 rounded-xl" onClick={()=>navigate('/history')}>Back to History</button></div>;
}
