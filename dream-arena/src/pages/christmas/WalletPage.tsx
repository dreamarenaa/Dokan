import { arenaFetch } from '../../lib/arenaFetch';
import { Address } from '@ton/core';
import { withdrawalQuote } from '../../../server/arenaPolicy';
import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { useTonAddress, useTonConnectUI } from '@tonconnect/ui-react';
import { beginCell } from '@ton/core';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronRight,
  Copy,
  Gift,
  LogOut,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Wallet as WalletIcon,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  CURRENCY_CONFIG,
  formatCurrency,
  parseAmountToNano,
  shortAddress,
} from '../../config/tournamentConfig';
import { useChristmasDemo } from '../../contexts/ChristmasDemoContext';
import { ClaySnowmanIllustration } from '../../components/ChristmasDecor';

type SheetMode = 'deposit' | 'withdraw' | null;

interface LiveTx {
  id: string;
  title: string;
  amountNano: number;
  status: string;
  reference: string;
  createdAt?: string;
}

interface PendingDepositMeta {
  address: string;
  amountNano: number;
  txReference: string;
  createdAt: string;
}

const PENDING_DEPOSIT_KEY = 'dream_arena_pending_deposit_v1';

function buildCommentPayloadBase64(comment: string): string {
  return beginCell()
    .storeUint(0, 32)
    .storeStringTail(comment)
    .endCell()
    .toBoc()
    .toString('base64');
}

export default function WalletPage() {
  const navigate = useNavigate();
  const [tonConnectUI] = useTonConnectUI();
  const tonAddress = useTonAddress();

  const {
    walletConnected: demoConnected,
    walletAddress: demoAddress,
    balanceNano: demoBalanceNano,
    transactions: demoTransactions,
    referralCode: demoReferralCode,
    connectDemoWallet,
    disconnectDemoWallet,
    demoDeposit,
    demoWithdraw,
    resetDemoData,
  } = useChristmasDemo();

  const isLiveWallet = Boolean(tonAddress);
  const activeConnected = isLiveWallet || demoConnected;
  const activeAddress = isLiveWallet ? tonAddress : demoAddress;

  const [treasuryAddress, setTreasuryAddress] = useState('');
  const [emergencyPaused, setEmergencyPaused] = useState(false);

  const [liveBalanceNano, setLiveBalanceNano] = useState(0);
  const [liveReferralCode, setLiveReferralCode] = useState('');
  const [liveTransactions, setLiveTransactions] = useState<LiveTx[]>([]);
  const [loadingWallet, setLoadingWallet] = useState(false);

  const [sheet, setSheet] = useState<SheetMode>(null);
  const [amountInput, setAmountInput] = useState('10');
  const [submitting, setSubmitting] = useState(false);
  const [verifyingDeposit, setVerifyingDeposit] = useState(false);
  const [pendingDeposit, setPendingDeposit] = useState<PendingDepositMeta | null>(() => {
    try {
      const raw = localStorage.getItem(PENDING_DEPOSIT_KEY);
      return raw ? (JSON.parse(raw) as PendingDepositMeta) : null;
    } catch {
      return null;
    }
  });

  const activeBalanceNano = isLiveWallet ? liveBalanceNano : demoBalanceNano;
  const activeTransactions: LiveTx[] = isLiveWallet ? liveTransactions : demoTransactions;
  const activeReferralCode = isLiveWallet ? (liveReferralCode || '...') : demoReferralCode;

  useEffect(() => {
    let cancelled = false;
    arenaFetch('/api/christmas/config')
      .then((r) => r.json())
      .then((d) => {
        if (!cancelled && d?.ok) {
          setTreasuryAddress(d.treasuryAddress || '');
          setEmergencyPaused(Boolean(d.emergencyPaused));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const refreshLiveWallet = useCallback(async (addr: string) => {
    if (!addr) return;
    setLoadingWallet(true);
    try {
      const res = await arenaFetch(`/api/christmas/wallet?address=${encodeURIComponent(addr)}`);
      const data = await res.json();
      if (data?.ok && data.wallet) {
        setLiveBalanceNano(Number(data.wallet.balanceNano || 0));
        setLiveReferralCode(String(data.wallet.referralCode || ''));
        setLiveTransactions(Array.isArray(data.transactions) ? data.transactions : []);
        setEmergencyPaused(Boolean(data.emergencyPaused));
      }
    } catch {
      // keep existing UI state on transient offline errors
    } finally {
      setLoadingWallet(false);
    }
  }, []);

  useEffect(() => {
    if (isLiveWallet && tonAddress) {
      void refreshLiveWallet(tonAddress);
    }
  }, [isLiveWallet, tonAddress, refreshLiveWallet]);

  const savePendingDeposit = (meta: PendingDepositMeta | null) => {
    setPendingDeposit(meta);
    try {
      if (meta) {
        localStorage.setItem(PENDING_DEPOSIT_KEY, JSON.stringify(meta));
      } else {
        localStorage.removeItem(PENDING_DEPOSIT_KEY);
      }
    } catch {}
  };

  const verifyDepositWithServer = useCallback(
    async (meta: PendingDepositMeta, maxAttempts = 6): Promise<boolean> => {
      setVerifyingDeposit(true);
      try {
        for (let i = 0; i < maxAttempts; i++) {
          const res = await arenaFetch('/api/christmas/wallet/credit-verified-deposit', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              address: meta.address,
              amountNano: meta.amountNano,
              txReference: meta.txReference,
            }),
          });
          const data = await res.json();
          if (res.ok && data?.ok) {
            setLiveBalanceNano(Number(data.balanceNano || 0));
            savePendingDeposit(null);
            toast.success(data.message || 'Deposit confirmed on-chain!');
            await refreshLiveWallet(meta.address);
            return true;
          }
          if (res.status === 409) {
            savePendingDeposit(null);
            toast.info('This deposit was already credited.');
            await refreshLiveWallet(meta.address);
            return true;
          }
          if (res.status !== 404 && res.status !== 502) {
            toast.error(data?.error || 'Could not verify deposit yet.');
            return false;
          }
          if (i < maxAttempts - 1) {
            await new Promise((r) => setTimeout(r, 4000));
          }
        }
        toast.info('Transaction sent. Tap "Verify Pending Deposit" once confirmed on-chain.');
        return false;
      } catch {
        toast.error('Network error while verifying deposit.');
        return false;
      } finally {
        setVerifyingDeposit(false);
      }
    },
    [refreshLiveWallet]
  );

  const handleCopyAddress = async () => {
    try {
      await navigator.clipboard.writeText(activeAddress);
      toast.success('Wallet address copied.');
    } catch {
      toast.info(activeAddress);
    }
  };

  const handleConnectLiveWallet = async () => {
    if (import.meta.env.VITE_ARENA_STATIC_DEMO === 'true') {
      toast.info('Live wallets are unavailable in this demo.');
      return;
    }
    try {
      await tonConnectUI.openModal();
    } catch {
      toast.error('Could not open wallet selector.');
    }
  };

  const handleDisconnect = async () => {
    if (isLiveWallet) {
      try {
        await tonConnectUI.disconnect();
        setLiveBalanceNano(0);
        setLiveTransactions([]);
        toast.info('TON wallet disconnected.');
      } catch {
        toast.error('Failed to disconnect wallet.');
      }
    } else {
      disconnectDemoWallet();
      toast.info('Demo wallet disconnected.');
    }
  };

  const handleSubmitSheet = async (e: React.FormEvent) => {
    e.preventDefault();
    const nano = parseAmountToNano(amountInput);
    if (!nano || nano <= 0) {
      toast.error(`Enter a valid ${CURRENCY_CONFIG.symbol} amount.`);
      return;
    }

    // Demo fallback mode when no live TON wallet is connected
    if (!isLiveWallet) {
      const res = sheet === 'deposit' ? demoDeposit(nano) : demoWithdraw(nano);
      if (res.ok) {
        toast.success(res.message);
        setSheet(null);
        setAmountInput('10');
      } else {
        toast.error(res.message);
      }
      return;
    }

    toast.error('Real-money wallet operations are not available in this build.');

  };

  return (
    <div className="space-y-4 max-w-2xl mx-auto">
      {emergencyPaused && (
        <div className="rounded-2xl bg-[#FFE6EE] border border-[#D95D91]/40 p-3.5 text-xs font-bold text-[#9E2A5C]">
          Maintenance pause active: entries and withdrawals are temporarily frozen for safety.
        </div>
      )}

      {/* Main Balance Card */}
      <section className="clay-card p-5 sm:p-7 space-y-4 bg-gradient-to-br from-[#FFFFFF] via-[#FFFCF8] to-[#F6F2FF]">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-bold text-[#6B52C9]">
              Internal Balance · {CURRENCY_CONFIG.network} · {isLiveWallet ? 'Live Wallet' : 'Demo Preview'}
            </p>
            <h1 className="font-display font-bold text-3xl sm:text-4xl tabular-nums text-[#2B2438] mt-1">
              {activeConnected ? formatCurrency(activeBalanceNano) : `0.00 ${CURRENCY_CONFIG.symbol}`}
            </h1>
          </div>

          <button
            type="button"
            onClick={() => isLiveWallet && refreshLiveWallet(tonAddress)}
            disabled={!isLiveWallet || loadingWallet}
            className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#C5E5FF] to-[#DCD1FF] flex items-center justify-center text-[#49319E] shrink-0 cursor-pointer disabled:cursor-default"
            aria-label={isLiveWallet ? 'Refresh balance' : 'Wallet'}
          >
            {isLiveWallet && loadingWallet ? (
              <RefreshCw className="w-5 h-5 animate-spin" aria-hidden="true" />
            ) : (
              <WalletIcon className="w-5 h-5" aria-hidden="true" />
            )}
          </button>
        </div>

        {/* Pending on-chain deposit verification banner */}
        {isLiveWallet && pendingDeposit && pendingDeposit.address === tonAddress && (
          <div className="rounded-2xl bg-[#E8F4FF] border border-[#2B75B8]/25 p-3.5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-bold text-[#1D5488]">
                Pending deposit: {formatCurrency(pendingDeposit.amountNano)}
              </p>
              <p className="text-[11px] font-semibold text-[#3C6C99]">
                Waiting for TON network confirmation
              </p>
            </div>
            <button
              type="button"
              disabled={verifyingDeposit}
              onClick={() => verifyDepositWithServer(pendingDeposit, 3)}
              className="min-h-[38px] px-3 rounded-xl clay-btn-lavender text-xs font-bold shrink-0 cursor-pointer disabled:opacity-60"
            >
              {verifyingDeposit ? 'Checking…' : 'Verify'}
            </button>
          </div>
        )}

        {/* Connected Address or Connect CTA */}
        {activeConnected ? (
          <div className="rounded-2xl bg-[#FFFCF8] border border-[#2B2438]/[0.08] p-3.5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <span className="text-[11px] font-semibold text-[#5E5470] block">
                {isLiveWallet ? 'Connected TON Wallet' : 'Connected Wallet (Demo)'}
              </span>
              <span className="font-mono text-xs sm:text-sm font-bold text-[#2B2438] truncate block">
                {shortAddress(activeAddress)}
              </span>
            </div>
            <button
              type="button"
              onClick={handleCopyAddress}
              className="min-h-[40px] px-3 rounded-xl clay-btn-secondary text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
              aria-label="Copy wallet address"
            >
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Copy</span>
            </button>
          </div>
        ) : (
          <div className="rounded-2xl bg-[#FFF4DC] border border-[#E7C98B]/50 p-4 space-y-3">
            <p className="text-xs font-semibold text-[#6B4B16]">
              Open Demo mode to preview the tournament wallet. Real-money operations are unavailable here.
            </p>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={handleConnectLiveWallet}
                className="min-h-[44px] flex-1 px-4 rounded-2xl clay-btn-primary text-xs font-bold cursor-pointer"
              >
                Connect TON Wallet
              </button>
              <button
                type="button"
                onClick={() => {
                  connectDemoWallet();
                  toast.success('Demo wallet connected.');
                }}
                className="min-h-[44px] px-4 rounded-2xl clay-btn-secondary text-xs font-bold cursor-pointer"
              >
                Demo Mode
              </button>
            </div>
          </div>
        )}

        {/* Primary Wallet Actions */}
        {activeConnected && (
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => {
                setAmountInput('10');
                setSheet('deposit');
              }}
              className="min-h-[48px] rounded-2xl clay-btn-mint text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <ArrowDownLeft className="w-4 h-4" aria-hidden="true" />
              <span>Deposit</span>
            </button>
            <button
              type="button"
              disabled={isLiveWallet && emergencyPaused}
              onClick={() => {
                setAmountInput('5');
                setSheet('withdraw');
              }}
              className="min-h-[48px] rounded-2xl clay-btn-secondary text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
              <span>Withdraw</span>
            </button>
          </div>
        )}

        {activeConnected && (
          <div className="flex items-center justify-between pt-2 border-t border-[#2B2438]/[0.06] text-xs">
            <button
              type="button"
              onClick={handleDisconnect}
              className="min-h-[36px] text-[#9E2A5C] font-bold inline-flex items-center gap-1.5 hover:underline cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Disconnect Wallet</span>
            </button>

            {!isLiveWallet && (
              <button
                type="button"
                onClick={() => {
                  resetDemoData();
                  toast.success('Demo data reset to initial state.');
                }}
                className="min-h-[36px] text-[#5E5470] font-semibold inline-flex items-center gap-1 hover:text-[#2B2438] cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Reset Demo</span>
              </button>
            )}
          </div>
        )}
      </section>

      {/* Referral Program Access Row (Sub-page, NO 4th bottom tab!) */}
      <button
        type="button"
        onClick={() => navigate('/referral')}
        className="w-full clay-card p-4 flex items-center justify-between gap-3 text-left hover:translate-y-[-1px] transition-transform cursor-pointer"
      >
        <div className="flex items-center gap-3.5 min-w-0">
          <span className="w-11 h-11 rounded-2xl bg-[#FFC9DE]/60 flex items-center justify-center text-[#9E2A5C] shrink-0">
            <Gift className="w-5 h-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="font-display font-bold text-base text-[#2B2438]">
              Referral Program
            </h2>
            <p className="text-xs font-semibold text-[#5E5470] truncate">
              Code: {activeReferralCode} · Share &amp; earn from finalized entries
            </p>
          </div>
        </div>
        <ChevronRight className="w-5 h-5 text-[#5E5470] shrink-0" aria-hidden="true" />
      </button>

      {/* Admin Control Panel Access Row (Server-authenticated sub-page, NO 4th bottom tab!) */}
      <button
        type="button"
        onClick={() => navigate('/admin')}
        className="w-full clay-card p-4 flex items-center justify-between gap-3 text-left hover:translate-y-[-1px] transition-transform cursor-pointer"
      >
        <div className="flex items-center gap-3.5 min-w-0">
          <span className="w-11 h-11 rounded-2xl bg-[#DCD1FF]/70 flex items-center justify-center text-[#49319E] shrink-0">
            <ShieldCheck className="w-5 h-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="font-display font-bold text-base text-[#2B2438]">
              Admin Panel
            </h2>
            <p className="text-xs font-semibold text-[#5E5470] truncate">
              Payouts, rooms, emergency stop &amp; hot wallet controls
            </p>
          </div>
        </div>
        <ChevronRight className="w-5 h-5 text-[#5E5470] shrink-0" aria-hidden="true" />
      </button>

      {/* Concise Transaction History */}
      <section className="clay-card overflow-hidden">
        <div className="px-5 py-4 border-b border-[#2B2438]/[0.07] flex items-center justify-between">
          <h2 className="font-display font-bold text-base text-[#2B2438]">
            Transactions
          </h2>
          <span className="text-xs font-semibold text-[#5E5470]">
            {isLiveWallet ? 'Live ledger' : 'Simulated ledger'}
          </span>
        </div>

        {activeTransactions.length === 0 ? (
          <div className="p-8 text-center flex flex-col items-center gap-2">
            <ClaySnowmanIllustration className="w-16 h-16" />
            <p className="text-sm font-bold text-[#2B2438]">No transactions yet</p>
          </div>
        ) : (
          <div className="divide-y divide-[#2B2438]/[0.06]">
            {activeTransactions.map((tx) => {
              const isCredit = tx.amountNano > 0;
              return (
                <div
                  key={tx.id}
                  className="px-5 py-3.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-sm text-[#2B2438] truncate">
                      {tx.title}
                    </p>
                    <p className="text-[11px] font-semibold text-[#5E5470] capitalize">
                      {tx.status} · {tx.reference}
                    </p>
                  </div>
                  <span
                    className={`font-mono font-bold text-sm tabular-nums shrink-0 ${
                      isCredit ? 'text-[#1E8A62]' : 'text-[#2B2438]'
                    }`}
                  >
                    {isCredit ? '+' : ''}
                    {formatCurrency(tx.amountNano)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Deposit / Withdraw Sheet */}
      <AnimatePresence>
        {sheet && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-[#2B2438]/40 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => !submitting && setSheet(null)}
            role="dialog"
            aria-modal="true"
          >
            <motion.form
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 20 }}
              transition={{ duration: 0.2 }}
              onClick={(e) => e.stopPropagation()}
              onSubmit={handleSubmitSheet}
              className="w-full sm:max-w-sm bg-[#FFFCF8] rounded-t-[28px] sm:rounded-[28px] p-6 space-y-4 border border-[#2B2438]/10 shadow-2xl"
            >
              <div className="flex items-center justify-between">
                <h2 className="font-display font-bold text-xl text-[#2B2438]">
                  {isLiveWallet
                    ? sheet === 'deposit'
                      ? 'Deposit TON'
                      : 'Withdraw'
                    : sheet === 'deposit'
                      ? 'Demo Deposit'
                      : 'Demo Withdraw'}
                </h2>
                <button
                  type="button"
                  onClick={() => setSheet(null)}
                  disabled={submitting}
                  className="min-w-[40px] min-h-[40px] rounded-xl bg-[#DCD1FF]/35 flex items-center justify-center cursor-pointer"
                  aria-label="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {isLiveWallet ? (
                <p className="text-xs text-[#1D5488] bg-[#E8F4FF] border border-[#2B75B8]/25 rounded-xl p-3 leading-relaxed">
                  {sheet === 'deposit'
                    ? 'Opens your connected TON wallet to send directly to the Dream Arena treasury with a unique verification comment. We never ask for your recovery phrase.'
                    : 'Withdrawals within the auto-payout limit send instantly; larger amounts queue safely for admin approval. Withdrawal fee: 0.10 Gram. The amount sent is your requested amount minus the fee.'}
                </p>
              ) : (
                <p className="text-xs text-[#6B4B16] bg-[#FFF4DC] border border-[#E7C98B]/50 rounded-xl p-3 leading-relaxed">
                  Demo preview does <strong>not</strong> broadcast any real {CURRENCY_CONFIG.network} transaction or ask for your recovery phrase.
                </p>
              )}

              <div className="space-y-1.5">
                <label htmlFor="wallet-amount" className="text-xs font-bold text-[#5E5470] block">
                  Amount ({CURRENCY_CONFIG.symbol})
                </label>
                <input
                  id="wallet-amount"
                  type="text"
                  inputMode="decimal"
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  className="w-full min-h-[48px] px-4 rounded-2xl bg-white border border-[#2B2438]/15 font-mono font-bold text-lg tabular-nums text-[#2B2438]"
                  placeholder="10.00"
                />
                {sheet === 'withdraw' && (
                  <p className="text-[11px] font-semibold text-[#5E5470] tabular-nums">
                    Available: {formatCurrency(activeBalanceNano)}<br />
                    Fee: 0.10 Gram · Receive: {formatCurrency(withdrawalQuote(parseAmountToNano(amountInput) || 0)?.netNano || 0)}
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[48px] rounded-2xl clay-btn-primary text-sm font-bold cursor-pointer disabled:opacity-60"
              >
                {submitting
                  ? 'Processing…'
                  : isLiveWallet
                    ? sheet === 'deposit'
                      ? `Send via TON Wallet`
                      : `Request Withdrawal`
                    : sheet === 'deposit'
                      ? `Add ${CURRENCY_CONFIG.symbol} (Demo)`
                      : `Request Withdrawal (Demo)`}
              </button>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
