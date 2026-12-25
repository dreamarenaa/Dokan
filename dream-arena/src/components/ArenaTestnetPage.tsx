import React, { useEffect, useRef, useState } from 'react';
import { useTonConnectUI } from '@tonconnect/ui-react';
import { beginCell } from '@ton/core';

type Swap = [number, number];
type Challenge = { round: number; initialCup: number; swaps: Swap[] };
type State = {
  balanceNano: number; entries: { id: string; tier: string; status: string; score: number | null }[];
  withdrawals: { id: string; status: string }[]; profile: { code: string; role: string };
};
function nano(text: string) {
  if (!/^\d{1,4}(\.\d{1,9})?$/.test(text)) throw new Error('Invalid amount');
  const [whole, fraction = ''] = text.split('.');
  const amount = Number(BigInt(whole) * 1000000000n + BigInt(fraction.padEnd(9, '0')));
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error('Invalid amount');
  return amount;
}
async function request(path: string, session: string, body?: unknown) {
  const response = await fetch('/api/arena-v1' + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(session ? { Authorization: 'Bearer ' + session } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Request failed');
  return result;
}

export default function ArenaTestnetPage() {
  const [wallet] = useTonConnectUI();
  const [session, setSession] = useState('');
  const [state, setState] = useState<State | null>(null);
  const [message, setMessage] = useState('');
  const [amount, setAmount] = useState('1.2');
  const [code, setCode] = useState('');
  const [entry, setEntry] = useState('');
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [positions, setPositions] = useState([0,1,2]);
  const [showBall, setShowBall] = useState(false);
  const [answerReady, setAnswerReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const active = useRef(true);
  const withdrawalRequest = useRef<{ amount: number; id: string } | null>(null);
  const refresh = async (token: string) => setState(await request('/state', token));
  useEffect(() => {
    active.current = true;
    const unsubscribe = wallet.onStatusChange(async connected => {
      if (!connected) { setSession(''); setState(null); return; }
      const proof = connected.connectItems?.tonProof;
      if (!proof || !('proof' in proof)) {
        setMessage('Disconnect and reconnect to request wallet verification.'); return;
      }
      try {
        const auth = await request('/proof', '', {
          address: connected.account.address, chain: connected.account.chain,
          stateInit: connected.account.walletStateInit, proof: proof.proof
        });
        if (active.current) { setSession(auth.session); await refresh(auth.session); setMessage('Testnet wallet verified.'); }
      } catch (e) { if (active.current) setMessage(String(e)); }
    });
    return () => { active.current = false; unsubscribe(); };
  }, [wallet]);
  const connect = async () => {
    try {
      wallet.setConnectRequestParameters({ state: 'loading' });
      const { payload } = await request('/challenge', '', {});
      wallet.setConnectRequestParameters({ state: 'ready', value: { tonProof: payload } });
      await wallet.openModal();
    } catch (e) { wallet.setConnectRequestParameters(null); setMessage(String(e)); }
  };
  const action = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try { await fn(); } catch (e) { setMessage(String(e)); } finally { setBusy(false); }
  };
  useEffect(() => {
    if (!challenge) return;
    let cancelled = false;
    const timers: ReturnType<typeof setTimeout>[] = [];
    setPositions([0,1,2]); setShowBall(true); setAnswerReady(false);
    const later = (fn: () => void, ms: number) => timers.push(setTimeout(() => { if (!cancelled) fn(); }, ms));
    later(() => setShowBall(false), 700);
    challenge.swaps.forEach(([a,b], i) => later(() => setPositions(prev => prev.map(p => p === a ? b : p === b ? a : p)), 850 + i*350));
    later(() => setAnswerReady(true), 1200 + challenge.swaps.length*350);
    return () => { cancelled = true; timers.forEach(clearTimeout); };
  }, [challenge]);
  const deposit = () => action(async () => {
    const invoice = await request('/invoice', session, { amountNano: nano(amount) });
    const payload = beginCell().storeUint(0,32).storeStringTail(invoice.invoice).endCell().toBoc().toString('base64');
    await wallet.sendTransaction({ validUntil: Math.floor(Date.now()/1000)+300, network: '-3',
      messages: [{ address: invoice.treasury, amount: String(invoice.amountNano), payload }] });
    setMessage('Transaction submitted. Balance updates after chain confirmation.');
  });
  const enter = (tier: string) => action(async () => {
    const result = await request('/enter', session, { tier });
    setMessage('Joined room ' + result.room); await refresh(session);
  });
  const start = (id: string) => action(async () => {
    const c = await request('/start', session, { entry: id });
    setEntry(id); setChallenge(c);
  });
  const answer = (cup: number) => action(async () => {
    if (!challenge || !answerReady) return;
    setAnswerReady(false);
    const result = await request('/answer', session, { entry, round: challenge.round, cup });
    if (result.finished) { setChallenge(null); setMessage('Score: ' + result.score); await refresh(session); }
    else setChallenge(result.next);
  });
  const button = 'rounded-xl bg-indigo-600 px-4 py-2 font-bold text-white disabled:opacity-50';
  return <main className="min-h-screen bg-slate-950 text-white p-5">
    <div className="max-w-2xl mx-auto space-y-4">
      <h1 className="text-2xl font-bold">Dream Arena · Testnet</h1>
      <p className="text-amber-300">Testnet only. Do not send mainnet funds.</p>
      {wallet.connected && <button className={button} onClick={() => action(async () => {
        await wallet.disconnect(); setSession(''); setState(null); setChallenge(null);
      })}>Disconnect wallet</button>}
      {!session ? <button className={button} onClick={connect}>Connect and verify wallet</button> : <>
        <p>Balance: {(state?.balanceNano ?? 0)/1e9} Gram</p>
        <input className="bg-slate-800 rounded px-3 py-2" value={amount} onChange={e => setAmount(e.target.value)} aria-label="Amount" />
        <div className="flex flex-wrap gap-2">
          <button disabled={busy} className={button} onClick={deposit}>Deposit</button>
          <button disabled={busy} className={button} onClick={() => action(async () => {
            const value = nano(amount);
            if (!withdrawalRequest.current || withdrawalRequest.current.amount !== value)
              withdrawalRequest.current = { amount: value, id: crypto.randomUUID() };
            await request('/withdraw', session, { amountNano: value, requestId: withdrawalRequest.current.id });
            withdrawalRequest.current = null;
            setMessage('Withdrawal queued for testnet processing.'); await refresh(session);
          })}>Withdraw</button>
          <button className={button} onClick={() => action(async () => { await refresh(session); })}>Refresh</button>
        </div>
        <div className="flex flex-wrap gap-2">
          <button disabled={busy} className={button} onClick={() => enter('standard')}>Enter 1.20</button>
          <button disabled={busy} className={button} onClick={() => enter('premium')}>Enter 6.00</button>
        </div>
        {challenge ? <section className="space-y-3">
          <p>Round {challenge.round}</p>
          <div className="relative h-28">
            {[0,1,2].map(identity => <button key={identity} disabled={!answerReady || busy}
              onClick={() => answer(positions[identity])}
              className="absolute top-2 h-20 w-20 rounded-t-2xl rounded-b-lg bg-indigo-400 transition-[left] duration-300"
              style={{ left: `calc(${positions[identity]} * (100% - 5rem) / 2)` }}>
              {showBall && positions[identity] === challenge.initialCup ? '●' : 'Cup'}
            </button>)}
          </div>
        </section> : state?.entries.map(e => <div key={e.id} className="rounded-xl bg-slate-800 p-3">
          {e.tier} · {e.status} {e.score !== null && `· Score ${e.score}`}
          {e.score === null && ['open','filled'].includes(e.status) &&
            <button disabled={busy} className={button} onClick={() => start(e.id)}>Play</button>}
        </div>)}
        <p>Referral code: {state?.profile.code}</p>
        <input className="bg-slate-800 rounded px-3 py-2" value={code} onChange={e => setCode(e.target.value)} aria-label="Referral code" />
        <button className={button} disabled={busy} onClick={() => action(async () => {
          await request('/referral', session, { code }); await refresh(session); setMessage('Referral applied.');
        })}>Apply referral</button>
        {state?.withdrawals.map(w => <p key={w.id}>Withdrawal {w.id}: {w.status}</p>)}
      </>}
      <p role="status">{message}</p>
    </div>
  </main>;
}
