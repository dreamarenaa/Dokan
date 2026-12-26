import React, { useRef, useState } from 'react';
import { beginCell } from '@ton/core';
import { useTonConnectUI } from '@tonconnect/ui-react';
import { useArenaLive } from './ArenaLiveContext';
import { formatCurrency, parseAmountToNano } from '../config/tournamentConfig';

export default function ArenaWalletPage() {
  const live=useArenaLive(), [wallet]=useTonConnectUI();
  const [amount,setAmount]=useState('1.20'), [message,setMessage]=useState(''), [busy,setBusy]=useState(false);
  const withdrawal=useRef<{amount:number;id:string}|null>(null);
  const action=async(kind:'deposit'|'withdraw')=>{
    if (busy) return;
    const value=parseAmountToNano(amount);
    if (!value || value<=0) {setMessage('Enter a valid amount.');return;}
    setBusy(true);setMessage('');
    try {
      if (kind==='deposit') {
        const invoice=await live.invoice(value);
        const payload=beginCell().storeUint(0,32).storeStringTail(invoice.invoice).endCell().toBoc().toString('base64');
        await wallet.sendTransaction({validUntil:Math.floor(Date.now()/1000)+300,network:live.network === 'mainnet' ? '-239' : '-3',
          messages:[{address:invoice.treasury,amount:String(invoice.amountNano),payload}]});
        setMessage('Testnet transaction submitted. Balance updates after confirmation.');
      } else {
        if (!withdrawal.current || withdrawal.current.amount!==value) withdrawal.current={amount:value,id:crypto.randomUUID()};
        await live.withdraw(value,withdrawal.current.id);
        withdrawal.current=null;setMessage('Withdrawal queued.');
      }
      await live.refresh();
    } catch (e) {setMessage(String(e));} finally {setBusy(false);}
  };
  return <section className="clay-card p-5 sm:p-7 max-w-xl mx-auto space-y-4">
    <h1 className="font-display font-bold text-2xl">Wallet</h1>
    <p className="text-sm">{live.network === 'testnet' ? 'TON Testnet · Do not send mainnet funds.' :
      live.network === 'mainnet' ? 'TON Mainnet · Payments are disabled.' : 'Wallet service unavailable.'}</p>
    {!live.paymentsEnabled ? <p role="status">Payments are currently disabled.</p> :
      !live.session ? <button className="clay-btn-primary rounded-xl p-3" onClick={()=>void live.connect()}>Connect Wallet</button> : <>
      <p className="font-bold">Balance · {formatCurrency(live.state?.balanceNano ?? 0)}</p>
      <input className="w-full rounded-xl border p-3" value={amount} onChange={e=>setAmount(e.target.value)} aria-label="Amount"/>
      <div className="flex gap-3"><button disabled={busy} className="clay-btn-primary rounded-xl p-3 flex-1" onClick={()=>void action('deposit')}>Deposit</button>
      <button disabled={busy || !live.withdrawalsEnabled} className="clay-btn-secondary rounded-xl p-3 flex-1" onClick={()=>void action('withdraw')}>Withdraw</button></div>
      <button className="text-sm" onClick={()=>void wallet.disconnect()}>Disconnect</button>
    </>}
    <p className="text-sm">Withdrawal platform fee · 0.1 Gram. Network fees depend on the transaction.</p>
    {message && <p role="status">{message}</p>}
  </section>;
}
