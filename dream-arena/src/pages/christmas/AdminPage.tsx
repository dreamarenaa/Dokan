import { arenaFetch } from '../../lib/arenaFetch';
import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Lock,
  Plus,
  Power,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Trophy,
  Users,
  Wallet,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  CURRENCY_CONFIG,
  formatCurrency,
  shortAddress,
} from '../../config/tournamentConfig';

interface AdminOverview {
  emergencyPaused: boolean;
  hotWallet: {
    isConfigured: boolean;
    autoEnabled: boolean;
    emergencyPaused: boolean;
    walletAddress: string | null;
    balanceTon: number | null;
    maxAutoLimit: number;
    walletVersion: string;
    hasApiKey: boolean;
    hasMnemonic: boolean;
  };
  financials: {
    totalUserBalancesNano: number;
    lockedRoomFundsNano: number;
    pendingWithdrawalsNano: number;
    platformReserveNano: number;
    totalObligationsNano: number;
  };
  rooms: Array<{
    id: string;
    roomCode: string;
    tierId: 'tier_1' | 'tier_5';
    title: string;
    status: string;
    filledCount: number;
    capacity: number;
    incompleteRecordsCount: number;
  }>;
  withdrawals: Array<{
    id: string;
    userAddress: string;
    amountNano: number;
    status: string;
    txNote?: string;
    createdAt: string;
  }>;
  users: Array<{
    address: string;
    balanceNano: number;
    referralRole: 'standard' | 'partner';
    referralCode: string;
    eligibleEntries: number;
    settledReferralNano: number;
  }>;
}

export default function AdminPage() {
  const navigate = useNavigate();
  // Kept strictly in React memory — never persisted to localStorage
  const [token, setToken] = useState<string | null>(null);
  const [requiresSetup, setRequiresSetup] = useState<boolean>(false);
  const [passcode, setPasscode] = useState('');
  const [authLoading, setAuthLoading] = useState(true);
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [busy, setBusy] = useState(false);

  // Hot wallet controls
  const [limitInput, setLimitInput] = useState('100');
  const [versionInput, setVersionInput] = useState<'w5' | 'v4'>('w5');
  const [ramMnemonic, setRamMnemonic] = useState('');
  const [newRoomTier, setNewRoomTier] = useState<'tier_1' | 'tier_5'>('tier_1');
  const [newRoomTitle, setNewRoomTitle] = useState('');

  useEffect(() => {
    arenaFetch('/api/christmas/admin/auth-status')
      .then((r) => r.json())
      .then((data) => {
        if (data?.ok) setRequiresSetup(Boolean(data.requiresSetup));
      })
      .catch(() => {})
      .finally(() => setAuthLoading(false));
  }, []);

  const loadOverview = useCallback(async (activeToken: string) => {
    try {
      const res = await arenaFetch('/api/christmas/admin/overview', {
        headers: { Authorization: `Bearer ${activeToken}` },
      });
      const data = await res.json();
      if (res.status === 401) {
        setToken(null);
        toast.error('Admin session expired.');
        return;
      }
      if (data?.ok) {
        setOverview(data);
        setLimitInput(String(data.hotWallet?.maxAutoLimit ?? 100));
        setVersionInput(
          String(data.hotWallet?.walletVersion || '').toLowerCase().includes('v4') ? 'v4' : 'w5'
        );
      }
    } catch {
      toast.error('Failed to load admin overview.');
    }
  }, []);

  useEffect(() => {
    if (token) loadOverview(token);
  }, [token, loadOverview]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (passcode.trim().length < 6) {
      toast.error('Passcode must be at least 6 characters.');
      return;
    }
    setBusy(true);
    try {
      const res = await arenaFetch('/api/christmas/admin/setup-or-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: passcode.trim() }),
      });
      const data = await res.json();
      if (data?.ok && data.token) {
        setToken(data.token);
        setPasscode('');
        toast.success(requiresSetup ? 'Admin passcode claimed & signed in.' : 'Signed in.');
      } else {
        toast.error(data?.error || 'Authentication failed.');
      }
    } catch {
      toast.error('Could not reach server.');
    } finally {
      setBusy(false);
    }
  };

  const authedPost = async (url: string, body: Record<string, any>) => {
    if (!token) return null;
    setBusy(true);
    try {
      const res = await arenaFetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (data?.ok) {
        if (data.message) toast.success(data.message);
        await loadOverview(token);
      } else {
        toast.error(data?.error || data?.message || 'Action failed.');
      }
      return data;
    } catch {
      toast.error('Network error.');
      return null;
    } finally {
      setBusy(false);
    }
  };

  if (authLoading) {
    return (
      <div className="max-w-sm mx-auto mt-10 clay-card p-6 text-center text-sm font-bold text-[#5E5470]">
        Loading Admin Control Panel…
      </div>
    );
  }

  if (!token) {
    return (
      <div className="max-w-sm mx-auto space-y-4 mt-4">
        <button
          type="button"
          onClick={() => navigate('/wallet')}
          className="min-h-[42px] px-3.5 rounded-2xl clay-btn-secondary text-xs font-bold flex items-center gap-1.5 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Wallet</span>
        </button>

        <form onSubmit={handleAuthSubmit} className="clay-card p-6 space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-[#DCD1FF]/60 flex items-center justify-center text-[#49319E]">
            <Lock className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h1 className="font-display font-bold text-2xl text-[#2B2438]">
              {requiresSetup ? 'Claim Admin Access' : 'Admin Sign In'}
            </h1>
            <p className="text-xs text-[#5E5470] leading-relaxed">
              {requiresSetup
                ? 'First-run setup: choose a strong passcode (min 6 chars) to secure the Admin Panel. Set ADMIN_PASSCODE in server Secrets to override anytime.'
                : 'Enter your server-verified admin passcode. Session stays in memory only.'}
            </p>
          </div>
          <input
            type="password"
            value={passcode}
            onChange={(e) => setPasscode(e.target.value)}
            placeholder="Admin passcode"
            autoComplete="current-password"
            className="w-full min-h-[48px] px-4 rounded-2xl bg-[#FFFCF8] border border-[#2B2438]/15 text-sm font-bold text-[#2B2438]"
          />
          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[48px] rounded-2xl clay-btn-primary text-sm font-bold cursor-pointer"
          >
            {requiresSetup ? 'Save Passcode & Open Panel' : 'Unlock Admin Panel'}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-5 max-w-4xl mx-auto">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => navigate('/wallet')}
            className="min-h-[42px] px-3.5 rounded-2xl clay-btn-secondary text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>
          <h1 className="font-display font-bold text-2xl text-[#2B2438]">
            Admin Panel
          </h1>
        </div>

        <button
          type="button"
          onClick={() => loadOverview(token)}
          className="min-h-[40px] px-3.5 rounded-2xl clay-btn-secondary text-xs font-bold flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      {/* Emergency Kill Switch */}
      <section
        className={`clay-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-2 ${
          overview?.emergencyPaused
            ? 'bg-[#FFE8EF] border-[#D95D91]/40'
            : 'bg-[#F0FBF6] border-[#4BA880]/30'
        }`}
      >
        <div className="flex items-start gap-3">
          <ShieldAlert
            className={`w-6 h-6 shrink-0 mt-0.5 ${
              overview?.emergencyPaused ? 'text-[#9E2A5C]' : 'text-[#1E8A62]'
            }`}
          />
          <div>
            <h2 className="font-display font-bold text-lg text-[#2B2438]">
              {overview?.emergencyPaused ? 'Emergency Stop ACTIVE' : 'Operations Running'}
            </h2>
            <p className="text-xs text-[#5E5470]">
              Freeze all tournament entries and automatic on-chain payouts instantly if unusual activity is detected.
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={() =>
            authedPost('/api/christmas/admin/kill-switch', {
              paused: !overview?.emergencyPaused,
            })
          }
          className={`min-h-[44px] px-5 rounded-2xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer shrink-0 ${
            overview?.emergencyPaused ? 'clay-btn-mint' : 'clay-btn-primary'
          }`}
        >
          <Power className="w-4 h-4" />
          <span>{overview?.emergencyPaused ? 'Resume Operations' : 'Freeze All Payouts'}</span>
        </button>
      </section>

      {/* Financial Reconciliation */}
      {overview && (
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="clay-soft p-4">
            <span className="text-[11px] font-semibold text-[#5E5470] block">User Balances</span>
            <span className="font-display font-bold text-lg tabular-nums text-[#2B2438]">
              {formatCurrency(overview.financials.totalUserBalancesNano)}
            </span>
          </div>
          <div className="clay-soft p-4">
            <span className="text-[11px] font-semibold text-[#5E5470] block">Locked Room Pools</span>
            <span className="font-display font-bold text-lg tabular-nums text-[#6B52C9]">
              {formatCurrency(overview.financials.lockedRoomFundsNano)}
            </span>
          </div>
          <div className="clay-soft p-4">
            <span className="text-[11px] font-semibold text-[#5E5470] block">Pending Withdrawals</span>
            <span className="font-display font-bold text-lg tabular-nums text-[#8A3B12]">
              {formatCurrency(overview.financials.pendingWithdrawalsNano)}
            </span>
          </div>
          <div className="clay-soft p-4">
            <span className="text-[11px] font-semibold text-[#5E5470] block">Platform Reserve</span>
            <span className="font-display font-bold text-lg tabular-nums text-[#1E8A62]">
              {formatCurrency(overview.financials.platformReserveNano)}
            </span>
          </div>
        </section>
      )}

      {/* Hot Wallet Automatic Payout Engine */}
      {overview && (
        <section className="clay-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Wallet className="w-5 h-5 text-[#6B52C9]" />
              <h2 className="font-display font-bold text-lg text-[#2B2438]">
                TON Auto-Payout Hot Wallet
              </h2>
            </div>
            <span
              className={`text-xs font-bold ${
                overview.hotWallet.isConfigured ? 'text-[#1E8A62]' : 'text-[#8A3B12]'
              }`}
            >
              {overview.hotWallet.isConfigured ? 'Configured (RAM / Env)' : 'Awaiting Seed in Secrets'}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="rounded-xl bg-[#F6F2FF] p-3">
              <span className="text-[#5E5470] block">On-Chain Balance</span>
              <span className="font-mono font-bold text-sm tabular-nums text-[#2B2438]">
                {overview.hotWallet.balanceTon !== null
                  ? `${overview.hotWallet.balanceTon.toFixed(3)} TON`
                  : '—'}
              </span>
            </div>
            <div className="rounded-xl bg-[#F6F2FF] p-3">
              <span className="text-[#5E5470] block">Address</span>
              <span className="font-mono font-bold text-xs text-[#2B2438] truncate block">
                {overview.hotWallet.walletAddress ? shortAddress(overview.hotWallet.walletAddress) : '—'}
              </span>
            </div>
            <div className="rounded-xl bg-[#F6F2FF] p-3">
              <span className="text-[#5E5470] block">Version</span>
              <span className="font-mono font-bold text-sm text-[#2B2438]">
                {overview.hotWallet.walletVersion}
              </span>
            </div>
            <div className="rounded-xl bg-[#F6F2FF] p-3">
              <span className="text-[#5E5470] block">Auto Payout</span>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  authedPost('/api/christmas/admin/hot-wallet/config', {
                    autoEnabled: !overview.hotWallet.autoEnabled,
                  })
                }
                className={`mt-0.5 text-xs font-bold cursor-pointer ${
                  overview.hotWallet.autoEnabled ? 'text-[#1E8A62]' : 'text-[#9E2A5C]'
                }`}
              >
                {overview.hotWallet.autoEnabled ? 'ON (Tap to Pause)' : 'OFF (Tap to Enable)'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
            <div>
              <label className="text-[11px] font-bold text-[#5E5470] block mb-1">
                Max Auto Limit ({CURRENCY_CONFIG.symbol})
              </label>
              <input
                type="number"
                value={limitInput}
                onChange={(e) => setLimitInput(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#FFFCF8] border border-[#2B2438]/15 font-mono text-sm font-bold"
              />
            </div>
            <div>
              <label className="text-[11px] font-bold text-[#5E5470] block mb-1">
                Wallet Version
              </label>
              <select
                value={versionInput}
                onChange={(e) => setVersionInput(e.target.value as 'w5' | 'v4')}
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#FFFCF8] border border-[#2B2438]/15 font-mono text-sm font-bold"
              >
                <option value="w5">W5 (V5R1)</option>
                <option value="v4">V4R2</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] font-bold text-[#5E5470] block mb-1">
                RAM-Only Seed Update (Optional)
              </label>
              <input
                type="password"
                value={ramMnemonic}
                onChange={(e) => setRamMnemonic(e.target.value)}
                placeholder="Never saved to disk"
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#FFFCF8] border border-[#2B2438]/15 font-mono text-xs"
              />
            </div>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              await authedPost('/api/christmas/admin/hot-wallet/config', {
                maxAutoLimit: parseFloat(limitInput) || 100,
                walletVersion: versionInput,
                mnemonic: ramMnemonic.trim() || undefined,
              });
              setRamMnemonic('');
            }}
            className="min-h-[44px] px-5 rounded-2xl clay-btn-lavender text-xs font-bold cursor-pointer"
          >
            Save Hot Wallet Settings
          </button>
          <p className="text-[11px] text-[#5E5470]">
            For permanent setup, add <code>HOT_WALLET_MNEMONIC</code> and <code>WITHDRAW_TONCENTER_API_KEY</code> in server environment Secrets. Keys are never written to disk or returned to the browser.
          </p>
        </section>
      )}

      {/* Pending Withdrawals Queue */}
      {overview && (
        <section className="clay-card overflow-hidden">
          <div className="px-5 py-4 border-b border-[#2B2438]/[0.07] font-display font-bold text-base text-[#2B2438]">
            Withdrawal Queue ({overview.withdrawals.filter((w) => w.status === 'pending').length} pending)
          </div>
          {overview.withdrawals.length === 0 ? (
            <p className="p-5 text-sm text-[#5E5470]">No withdrawal requests yet.</p>
          ) : (
            <div className="divide-y divide-[#2B2438]/[0.06]">
              {overview.withdrawals.map((wd) => (
                <div
                  key={wd.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <p className="font-mono font-bold text-sm tabular-nums text-[#2B2438]">
                      {formatCurrency(wd.amountNano)} ·{' '}
                      <span className="capitalize text-[#6B52C9]">{wd.status}</span>
                    </p>
                    <p className="text-xs text-[#5E5470] font-mono">
                      {shortAddress(wd.userAddress)} · {wd.id}
                    </p>
                    {wd.txNote && (
                      <p className="text-[11px] text-[#8A3B12] mt-0.5">{wd.txNote}</p>
                    )}
                  </div>
                  {(wd.status === 'pending' || wd.status === 'processing') && (
                    <div className="flex gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          authedPost('/api/christmas/admin/withdrawal/action', {
                            withdrawalId: wd.id,
                            action: 'approve',
                          })
                        }
                        className="min-h-[38px] px-3.5 rounded-xl clay-btn-mint text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Pay On-Chain</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          authedPost('/api/christmas/admin/withdrawal/action', {
                            withdrawalId: wd.id,
                            action: 'reject',
                          })
                        }
                        className="min-h-[38px] px-3.5 rounded-xl clay-btn-secondary text-xs font-bold text-[#9E2A5C] flex items-center gap-1 cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Reject</span>
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Tournament Rooms Manager */}
      {overview && (
        <section className="clay-card p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Trophy className="w-5 h-5 text-[#D95D91]" />
            <h2 className="font-display font-bold text-lg text-[#2B2438]">
              Rooms &amp; Prize Distribution
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <select
              value={newRoomTier}
              onChange={(e) => setNewRoomTier(e.target.value as 'tier_1' | 'tier_5')}
              className="min-h-[42px] px-3 rounded-xl bg-[#FFFCF8] border border-[#2B2438]/15 text-xs font-bold"
            >
              <option value="tier_1">1 Gram Tier (1.20 Entry / 100 Pool)</option>
              <option value="tier_5">5 Gram Tier (6.00 Entry / 500 Pool)</option>
            </select>
            <input
              type="text"
              value={newRoomTitle}
              onChange={(e) => setNewRoomTitle(e.target.value)}
              placeholder="Optional room title"
              className="min-h-[42px] px-3 rounded-xl bg-[#FFFCF8] border border-[#2B2438]/15 text-xs font-bold"
            />
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                await authedPost('/api/christmas/admin/room/create', {
                  tierId: newRoomTier,
                  title: newRoomTitle.trim() || undefined,
                });
                setNewRoomTitle('');
              }}
              className="min-h-[42px] px-4 rounded-xl clay-btn-primary text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Create Room</span>
            </button>
          </div>

          <div className="divide-y divide-[#2B2438]/[0.06]">
            {overview.rooms.map((room) => (
              <div
                key={room.id}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
              >
                <div>
                  <p className="font-bold text-sm text-[#2B2438]">
                    {room.title} <span className="text-[#5E5470] font-mono text-xs">({room.roomCode})</span>
                  </p>
                  <p className="text-xs text-[#5E5470] capitalize tabular-nums">
                    {room.status} · {room.filledCount}/{room.capacity} players · {room.incompleteRecordsCount} pending records
                  </p>
                </div>
                {(room.status === 'active' || room.status === 'pending') && (
                  <div className="flex gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        authedPost('/api/christmas/admin/room/finalize', { roomId: room.id })
                      }
                      className="min-h-[36px] px-3 rounded-xl clay-btn-mint text-[11px] font-bold cursor-pointer"
                    >
                      Finalize &amp; Pay
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        authedPost('/api/christmas/admin/room/refund', { roomId: room.id })
                      }
                      className="min-h-[36px] px-3 rounded-xl clay-btn-secondary text-[11px] font-bold text-[#9E2A5C] flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Refund 100%</span>
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Partner / Referral Role Management */}
      {overview && overview.users.length > 0 && (
        <section className="clay-card p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5 text-[#6B52C9]" />
            <h2 className="font-display font-bold text-lg text-[#2B2438]">
              Players &amp; Official Partners
            </h2>
          </div>
          <div className="divide-y divide-[#2B2438]/[0.06] text-xs">
            {overview.users.map((u) => (
              <div key={u.address} className="py-2.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-mono font-bold text-[#2B2438] truncate">
                    {shortAddress(u.address)}
                  </p>
                  <p className="text-[#5E5470]">
                    {formatCurrency(u.balanceNano)} · Code: {u.referralCode} · {u.eligibleEntries} referrals
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    authedPost('/api/christmas/admin/referral/role', {
                      address: u.address,
                      role: u.referralRole === 'partner' ? 'standard' : 'partner',
                    })
                  }
                  className="min-h-[34px] px-3 rounded-xl clay-btn-secondary font-bold capitalize cursor-pointer shrink-0"
                >
                  {u.referralRole}
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
