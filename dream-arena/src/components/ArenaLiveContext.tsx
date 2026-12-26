import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { useTonConnectUI } from '@tonconnect/ui-react';

export type LiveEntry = {
  id:string; room:string; tier:string; name:string; artKey:string; gameName:string;
  entryFeeNano:number; prizePoolNano:number; score:number|null; count:number; capacity:number;
  status:'Waiting'|'Extended'|'Completed'|'Refunded'; deadlineAt:number; rank:number|null;
  prizeNano:number; refundNano:number; canPlay:boolean;
};
export type Challenge = { round:number; initialCup:number; swaps:[number,number][] };
export type Answer = { finished:boolean; score:number; next:Challenge|null };
type State = { balanceNano:number; entries:LiveEntry[]; profile:{code:string;role:string} };
export type Card = { tier:string; gameName:string; entryFeeNano:number; prizePoolNano:number };
type Live = {
  state:State|null; cards:Card[]; session:string; busy:boolean; error:string;
  connect:()=>Promise<void>; refresh:()=>Promise<void>;
  enter:(tier:string)=>Promise<string|null>;
  invoice:(amountNano:number)=>Promise<{invoice:string;treasury:string;amountNano:number}>;
  withdraw:(amountNano:number,requestId:string)=>Promise<unknown>;
  start:(id:string)=>Promise<Challenge>;
  answer:(id:string,round:number,cup:number)=>Promise<Answer>;
};
const Context = createContext<Live|null>(null);
async function api(path:string, token = '', body?:unknown) {
  const res = await fetch('/api/arena-v1'+path,{
    method:body === undefined ? 'GET' : 'POST',
    headers:{ ...(body === undefined ? {} : {'Content-Type':'application/json'}),
      ...(token ? {Authorization:'Bearer '+token} : {}) },
    ...(body === undefined ? {} : {body:JSON.stringify(body)})
  });
  const result = await res.json();
  if (!res.ok) throw new Error(result.error || 'Arena request failed');
  return result;
}
export function ArenaLiveProvider({children}:{children:React.ReactNode}) {
  const [wallet] = useTonConnectUI();
  const [session,setSession] = useState('');
  const [state,setState] = useState<State|null>(null);
  const [cards,setCards] = useState<Card[]>([]);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const busyRef = useRef(false);
  useEffect(() => {
    void api('/tournaments').then(r=>setCards(r.tournaments)).catch(()=>setError('Tournament service is unavailable.'));
  },[]);
  useEffect(() => {
    const unsubscribe = wallet.onStatusChange(async connected => {
      if (!connected) {setSession('');setState(null);return;}
      const proof = connected.connectItems?.tonProof;
      if (!proof || !('proof' in proof)) {setError('Reconnect your wallet to verify ownership.');return;}
      try {
        const auth = await api('/proof','',{address:connected.account.address,chain:connected.account.chain,
          stateInit:connected.account.walletStateInit,proof:proof.proof});
        setSession(auth.session); setError('');
      } catch {setError('Wallet verification failed.');}
    });
    return unsubscribe;
  },[wallet]);
  const connect = async () => {
    try {
      if (wallet.connected) await wallet.disconnect();
      wallet.setConnectRequestParameters({state:'loading'});
      const {payload} = await api('/challenge','',{});
      wallet.setConnectRequestParameters({state:'ready',value:{tonProof:payload}});
      await wallet.openModal();
    } catch {wallet.setConnectRequestParameters(null);setError('Unable to connect wallet.');}
  };
  const refresh = async () => {
    if (session) setState(await api('/state',session));
  };
  useEffect(() => {
    if (!session) return;
    const update = () => {void api('/state',session).then(setState).catch(()=>setError('Unable to refresh arena.'));};
    update(); const timer = setInterval(update,30000); return ()=>clearInterval(timer);
  },[session]);
  const enter = async (tier:string) => {
    if (busyRef.current) return null;
    if (!session) {await connect();return null;}
    busyRef.current=true;setBusy(true);setError('');
    const key='arena-entry-request-'+tier;
    try {
      const requestId=sessionStorage.getItem(key) || crypto.randomUUID();
      sessionStorage.setItem(key,requestId);
      const result=await api('/enter',session,{tier,requestId});
      sessionStorage.removeItem(key);
      await refresh();
      return result.entry as string;
    } catch (e) {setError(String(e));return null;}
    finally {busyRef.current=false;setBusy(false);}
  };
  return <Context.Provider value={{state,cards,session,busy,error,connect,refresh,enter,
    invoice:(amountNano)=>api('/invoice',session,{amountNano}),
    withdraw:(amountNano,requestId)=>api('/withdraw',session,{amountNano,requestId}),
    start:(id)=>api('/start',session,{entry:id}),
    answer:(id,round,cup)=>api('/answer',session,{entry:id,round,cup})}}>{children}</Context.Provider>;
}
export function useArenaLive() {
  const ctx=useContext(Context);
  if (!ctx) throw new Error('Arena provider required');
  return ctx;
}
