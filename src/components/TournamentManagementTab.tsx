import React, { useCallback, useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Trophy,
  Settings,
  Layers,
  DollarSign,
  RefreshCw,
  Database,
  CheckCircle2,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Clock,
  Users,
  ShieldCheck,
  Save,
  RotateCcw,
} from 'lucide-react';
import { getTelegramAuthHeaders } from '../contexts/SupabaseContext';
import { triggerHaptic } from '../lib/haptic';
import { centsToGramString, gramToCents } from '../lib/tournamentEngine';

interface PrizeSlotDTO {
  rankStart: number;
  rankEnd: number;
  label: string;
  amountCents: number;
  amountGram: string;
}

interface TierSettingDTO {
  id: string;
  slug: string;
  title: string;
  shortLabel: string;
  description: string;
  entryCents: number;
  entryGram: string;
  baseStakeCents: number;
  baseStakeGram: string;
  platformFeeCents: number;
  platformFeeGram: string;
  referralRewardCents: number;
  referralRewardGram: string;
  prizePoolCents: number;
  prizePoolGram: string;
  maxPlayers: number;
  prizeSlots: PrizeSlotDTO[];
  accentColor: string;
  lightAccentColor: string;
  enabled: boolean;
  durationHours: number;
  extensionEnabled: boolean;
  extensionThresholdPercent: number;
  extensionDurationHours: number;
  maxTotalDurationHours: number;
}

interface AdminRoomParticipantDTO {
  displayTag: string;
  joinedAt: number;
  submitted: boolean;
  submittedAt: number | null;
  score: number | null;
  durationMs: number | null;
  rank: number | null;
  prizeGram: string;
  hasReferrer: boolean;
}

interface AdminRoomDTO {
  id: string;
  roomNumber: number;
  name: string;
  tierId: string;
  tierSlug: string;
  status: 'active' | 'completed' | 'refunded';
  maxPlayers: number;
  playersJoined: number;
  submittedCount: number;
  pendingCount: number;
  createdAt: number;
  expiresAt: number;
  extendedOnce: boolean;
  settledAt: number | null;
  extensionStatus: string;
  settlementStatus: string;
  refundStatus: string;
  immutableSnapshotUsed: boolean;
  terms: {
    title: string;
    entryGram: string;
    baseStakeGram: string;
    platformFeeGram: string;
    referralRewardGram: string;
    prizePoolGram: string;
    durationHours: number;
    extensionEnabled: boolean;
    extensionThresholdPlayers: number;
    extensionDurationHours: number;
    maxTotalDurationHours: number;
    prizeSlots: PrizeSlotDTO[];
  };
  financials: {
    totalEntryFeesGram: string;
    totalPrizesGram: string;
    totalReferralRewardsGram: string;
    totalRefundsGram: string;
    platformRevenueGram: string;
  };
  participants: AdminRoomParticipantDTO[];
}

interface AdminTxLogDTO {
  id: number;
  type: string;
  userTag: string;
  amountCents: number;
  amountGram: string;
  referenceId: string | null;
  status: string;
  note: string;
  createdAt: number;
}

interface DatabaseStatusDTO {
  activeSource: 'supabase' | 'server_store';
  supabaseConfigured: boolean;
  supabaseServiceRole: boolean;
  tablesReady: Record<string, boolean>;
  missingTables: string[];
  checkedAt: number;
  note: string;
}

interface AdminOverviewDTO {
  ok: boolean;
  databaseStatus: DatabaseStatusDTO;
  tierSettings: TierSettingDTO[];
  roomStats: {
    totalCount: number;
    openCount: number;
    completedCount: number;
    refundedCount: number;
    totalParticipants: number;
    totalSubmittedRecords: number;
  };
  rooms: AdminRoomDTO[];
  financialOverview: {
    totalEntryFeesGram: string;
    totalPrizesGram: string;
    totalReferralRewardsGram: string;
    totalRefundsGram: string;
    platformRevenueGram: string;
    transactionCount: number;
    transactionLogs: AdminTxLogDTO[];
  };
}

interface SettingsFormState {
  title: string;
  description: string;
  entryGram: string;
  baseStakeGram: string;
  platformFeeGram: string;
  referralRewardGram: string;
  prizePoolGram: string;
  slot1Gram: string;
  slot2Gram: string;
  slot3Gram: string;
  slot4To10EachGram: string;
  maxPlayers: string;
  durationHours: string;
  extensionEnabled: boolean;
  extensionThresholdPercent: string;
  extensionDurationHours: string;
  maxTotalDurationHours: string;
  enabled: boolean;
}

function tierToForm(tier: TierSettingDTO): SettingsFormState {
  return {
    title: tier.title,
    description: tier.description,
    entryGram: tier.entryGram,
    baseStakeGram: tier.baseStakeGram,
    platformFeeGram: tier.platformFeeGram,
    referralRewardGram: tier.referralRewardGram,
    prizePoolGram: tier.prizePoolGram,
    slot1Gram: tier.prizeSlots[0]?.amountGram ?? '0.00',
    slot2Gram: tier.prizeSlots[1]?.amountGram ?? '0.00',
    slot3Gram: tier.prizeSlots[2]?.amountGram ?? '0.00',
    slot4To10EachGram: tier.prizeSlots[3]?.amountGram ?? '0.00',
    maxPlayers: String(tier.maxPlayers),
    durationHours: String(tier.durationHours),
    extensionEnabled: tier.extensionEnabled,
    extensionThresholdPercent: String(tier.extensionThresholdPercent),
    extensionDurationHours: String(tier.extensionDurationHours),
    maxTotalDurationHours: String(tier.maxTotalDurationHours),
    enabled: tier.enabled,
  };
}

function formatDateTime(ms: number | null | undefined): string {
  if (!ms) return '—';
  try {
    return new Date(ms).toLocaleString(undefined, {
      month: 'short',
      day: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '—';
  }
}

export default function TournamentManagementTab({
  address,
  onNotify,
}: {
  address: string;
  onNotify: (msg: string) => void;
}) {
  const [subTab, setSubTab] = useState<'settings' | 'rooms' | 'financials'>('settings');
  const [overview, setOverview] = useState<AdminOverviewDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [selectedTierId, setSelectedTierId] = useState<string>('tier_1_20');
  const [form, setForm] = useState<SettingsFormState | null>(null);
  const [saving, setSaving] = useState(false);

  const [roomFilter, setRoomFilter] = useState<'all' | 'active' | 'completed' | 'refunded'>('all');
  const [expandedRoomId, setExpandedRoomId] = useState<string | null>(null);
  const [txFilter, setTxFilter] = useState<
    'all' | 'tournament_entry' | 'tournament_prize' | 'tournament_referral_reward' | 'tournament_refund' | 'platform_fee'
  >('all');

  const fetchOverview = useCallback(
    async (silent = false) => {
      if (!address) return;
      if (!silent) setLoading(true);
      try {
        const res = await fetch(
          `/api/admin/tournaments/overview?address=${encodeURIComponent(address)}`,
          { headers: getTelegramAuthHeaders() }
        );
        const data = await res.json();
        if (!res.ok || !data.ok) {
          throw new Error(data.error || `Failed to load tournament overview (HTTP ${res.status})`);
        }
        setOverview(data);
        setLoadError(null);
        const match = (data.tierSettings || []).find((t: TierSettingDTO) => t.id === selectedTierId) || data.tierSettings?.[0];
        if (match && !silent) {
          setForm(tierToForm(match));
        }
      } catch (e: any) {
        setLoadError(e.message || 'Unable to load tournament data from server.');
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [address, selectedTierId]
  );

  useEffect(() => {
    fetchOverview(false);
  }, [address]);

  const handleSelectTier = (tier: TierSettingDTO) => {
    triggerHaptic('light');
    setSelectedTierId(tier.id);
    setForm(tierToForm(tier));
  };

  const handleResetForm = () => {
    if (!overview) return;
    const tier = overview.tierSettings.find((t) => t.id === selectedTierId);
    if (tier) {
      triggerHaptic('light');
      setForm(tierToForm(tier));
    }
  };

  const selectedTier = overview?.tierSettings.find((t) => t.id === selectedTierId) || null;

  const computedEntryCheck = form
    ? {
        entry: gramToCents(form.entryGram),
        stake: gramToCents(form.baseStakeGram),
        fee: gramToCents(form.platformFeeGram),
        ref: gramToCents(form.referralRewardGram),
        pool: gramToCents(form.prizePoolGram),
        distSum:
          gramToCents(form.slot1Gram) +
          gramToCents(form.slot2Gram) +
          gramToCents(form.slot3Gram) +
          gramToCents(form.slot4To10EachGram) * 7,
      }
    : null;

  const handleSaveSettings = async () => {
    if (!form || !selectedTier) return;
    triggerHaptic('medium');

    const entryCents = gramToCents(form.entryGram);
    const baseStakeCents = gramToCents(form.baseStakeGram);
    const platformFeeCents = gramToCents(form.platformFeeGram);
    const referralRewardCents = gramToCents(form.referralRewardGram);
    const slot1 = gramToCents(form.slot1Gram);
    const slot2 = gramToCents(form.slot2Gram);
    const slot3 = gramToCents(form.slot3Gram);
    const slot4to10 = gramToCents(form.slot4To10EachGram);
    const prizePoolCents = gramToCents(form.prizePoolGram);
    const distSum = slot1 + slot2 + slot3 + slot4to10 * 7;

    if (/\d/.test(form.title)) {
      onNotify('TOURNAMENT NAME CANNOT CONTAIN NUMBERS');
      return;
    }
    if (entryCents !== baseStakeCents + platformFeeCents) {
      onNotify('ENTRY FEE MUST EQUAL STAKE + PLATFORM FEE');
      return;
    }
    if (referralRewardCents > platformFeeCents) {
      onNotify('REFERRAL REWARD CANNOT EXCEED PLATFORM FEE');
      return;
    }
    if (prizePoolCents !== distSum) {
      onNotify(`PRIZE POOL MUST MATCH DISTRIBUTION SUM (${centsToGramString(distSum)} GRAM)`);
      return;
    }

    setSaving(true);
    try {
      const res = await fetch('/api/admin/tournaments/settings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getTelegramAuthHeaders(),
        },
        body: JSON.stringify({
          address,
          tierId: selectedTier.id,
          title: form.title.trim(),
          description: form.description.trim(),
          entryCents,
          baseStakeCents,
          platformFeeCents,
          referralRewardCents,
          prizePoolCents,
          prizeSlots: [
            { rankStart: 1, rankEnd: 1, label: '1st Place', amountCents: slot1 },
            { rankStart: 2, rankEnd: 2, label: '2nd Place', amountCents: slot2 },
            { rankStart: 3, rankEnd: 3, label: '3rd Place', amountCents: slot3 },
            { rankStart: 4, rankEnd: 10, label: '4th – 10th', amountCents: slot4to10 },
          ],
          maxPlayers: parseInt(form.maxPlayers, 10),
          durationHours: parseInt(form.durationHours, 10),
          extensionEnabled: form.extensionEnabled,
          extensionThresholdPercent: parseInt(form.extensionThresholdPercent, 10),
          extensionDurationHours: parseInt(form.extensionDurationHours, 10),
          maxTotalDurationHours: parseInt(form.maxTotalDurationHours, 10),
          enabled: form.enabled,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Failed to save tournament settings.');
      }
      if (data.overview) {
        setOverview(data.overview);
      }
      if (data.tier) {
        setForm(tierToForm(data.tier));
      }
      triggerHaptic('soft');
      onNotify(
        data.syncedToSupabase
          ? 'SAVED FOR FUTURE ROOMS (SYNCED TO DB)'
          : 'SAVED FOR FUTURE ROOMS (SERVER STORE)'
      );
    } catch (e: any) {
      triggerHaptic('heavy');
      onNotify(e.message || 'ERROR SAVING SETTINGS');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-[#121211] border border-white/5 rounded-[28px] p-10 flex flex-col items-center justify-center gap-3">
        <RefreshCw className="w-5 h-5 animate-spin text-[#ccff66]" />
        <span className="text-[10px] font-black uppercase tracking-widest text-white/40">
          Loading Tournament Backend Data...
        </span>
      </div>
    );
  }

  if (loadError || !overview) {
    return (
      <div className="bg-[#121211] border border-rose-500/20 rounded-[28px] p-6 text-center space-y-3">
        <AlertTriangle className="w-6 h-6 text-rose-400 mx-auto" />
        <p className="text-xs font-black uppercase tracking-wider text-white">
          Unable to load Tournament Management
        </p>
        <p className="text-[10px] text-white/50">{loadError || 'Unknown server error.'}</p>
        <button
          onClick={() => fetchOverview(false)}
          className="px-4 py-2 rounded-xl bg-white/10 text-white text-[10px] font-black uppercase tracking-wider cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  const filteredRooms = overview.rooms.filter((r) =>
    roomFilter === 'all' ? true : r.status === roomFilter
  );

  const filteredTxLogs = overview.financialOverview.transactionLogs.filter((tx) =>
    txFilter === 'all' ? true : tx.type === txFilter
  );

  const db = overview.databaseStatus;
  const txTypeLabel = (type: string) => {
    switch (type) {
      case 'tournament_entry':
        return { label: 'Entry', color: 'text-cyan-400 bg-cyan-500/10 border-cyan-500/20' };
      case 'tournament_prize':
        return { label: 'Prize', color: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20' };
      case 'tournament_referral_reward':
        return { label: 'Referral', color: 'text-purple-300 bg-purple-500/10 border-purple-500/20' };
      case 'tournament_refund':
        return { label: 'Refund', color: 'text-rose-400 bg-rose-500/10 border-rose-500/20' };
      case 'platform_fee':
        return { label: 'Revenue', color: 'text-[#ccff66] bg-[#ccff66]/10 border-[#ccff66]/20' };
      default:
        return { label: type, color: 'text-white/60 bg-white/5 border-white/10' };
    }
  };

  return (
    <div className="space-y-4 text-left">
      {/* Live Database Connection Status Banner */}
      <div
        className={`rounded-[24px] p-4 border ${
          db.activeSource === 'supabase'
            ? 'bg-[#121211] border-emerald-500/20'
            : 'bg-[#121211] border-amber-500/20'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2.5 min-w-0">
            <Database
              className={`w-4 h-4 shrink-0 mt-0.5 ${
                db.activeSource === 'supabase' ? 'text-emerald-400' : 'text-amber-400'
              }`}
            />
            <div className="min-w-0">
              <div className="text-[10px] font-black uppercase tracking-wider text-white flex items-center gap-1.5 flex-wrap">
                <span>
                  Source: {db.activeSource === 'supabase' ? 'Supabase PostgreSQL' : 'Backend Store (JSON)'}
                </span>
              </div>
              <p className="text-[9.5px] text-white/50 leading-relaxed mt-1">{db.note}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              fetchOverview(false);
            }}
            className="p-2 rounded-xl bg-white/5 border border-white/10 text-white/70 hover:text-white shrink-0 cursor-pointer"
            title="Refresh live data"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5 mt-3 pt-2.5 border-t border-white/[0.04]">
          {Object.entries(db.tablesReady).map(([tbl, ready]) => (
            <span
              key={tbl}
              className={`text-[7.5px] font-mono font-bold px-2 py-0.5 rounded-md border ${
                ready
                  ? 'text-emerald-400 border-emerald-500/25 bg-emerald-500/10'
                  : 'text-white/40 border-white/10 bg-black/30'
              }`}
            >
              {ready ? '✓' : '○'} {tbl}
            </span>
          ))}
        </div>
      </div>

      {/* Sub-navigation Pills */}
      <div className="grid grid-cols-3 gap-1.5 bg-[#121211] p-1 rounded-2xl border border-white/5">
        {[
          { id: 'settings' as const, label: 'Settings', icon: Settings },
          { id: 'rooms' as const, label: `Rooms (${overview.roomStats.totalCount})`, icon: Layers },
          { id: 'financials' as const, label: 'Financials', icon: DollarSign },
        ].map((item) => {
          const Icon = item.icon;
          const active = subTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setSubTab(item.id);
              }}
              className={`py-2 px-2 rounded-xl text-[9.5px] font-black uppercase tracking-wider flex items-center justify-center gap-1 transition-all cursor-pointer border ${
                active
                  ? 'bg-[#ccff66]/15 border-[#ccff66]/30 text-[#ccff66]'
                  : 'border-transparent text-white/40 hover:text-white/70'
              }`}
            >
              <Icon className="w-3 h-3 shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* SUB-TAB 1: TOURNAMENT SETTINGS (FUTURE ROOMS ONLY) */}
      {subTab === 'settings' && form && selectedTier && (
        <div className="space-y-4">
          {/* Immutability Safeguard Banner */}
          <div className="bg-[#121211] border border-cyan-500/20 rounded-[22px] p-3.5 flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
            <p className="text-[10px] text-white/60 leading-relaxed font-medium">
              Changes apply <span className="text-white font-bold">only to future tournament rooms</span> created after saving. Existing rooms keep their immutable entry fees, prize pools, capacities, referral rewards, and expiration rules.
            </p>
          </div>

          {/* Tier Selector */}
          <div className="grid grid-cols-3 gap-2">
            {overview.tierSettings.map((tier) => {
              const active = tier.id === selectedTierId;
              return (
                <button
                  key={tier.id}
                  type="button"
                  onClick={() => handleSelectTier(tier)}
                  className="py-2 px-2 rounded-xl border text-[9.5px] font-black uppercase tracking-wider transition-all cursor-pointer flex flex-col items-center gap-0.5"
                  style={{
                    backgroundColor: active ? `${tier.accentColor}26` : '#121211',
                    borderColor: active ? `${tier.accentColor}4d` : 'rgba(255,255,255,0.06)',
                    color: active ? tier.accentColor : 'rgba(255,255,255,0.55)',
                  }}
                >
                  <span className="truncate max-w-full">{tier.shortLabel || tier.title}</span>
                  <span className="text-[7.5px] opacity-75">
                    {tier.enabled ? 'ACTIVE' : 'PAUSED'}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Settings Card */}
          <div className="bg-[#121211] border border-white/5 rounded-[28px] p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-white/[0.04] pb-3">
              <div className="flex items-center gap-2">
                <Trophy className="w-4 h-4" style={{ color: selectedTier.accentColor }} />
                <h3 className="text-xs font-black uppercase tracking-wider text-white">
                  Tournament Settings
                </h3>
              </div>

              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  setForm({ ...form, enabled: !form.enabled });
                }}
                className={`px-3 py-1 rounded-full text-[9px] font-black uppercase tracking-wider border cursor-pointer transition-all ${
                  form.enabled
                    ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
                    : 'bg-rose-500/15 border-rose-500/30 text-rose-400'
                }`}
              >
                {form.enabled ? 'Available' : 'Paused'}
              </button>
            </div>

            {/* Tournament Name & Description */}
            <div className="space-y-2.5">
              <div>
                <label className="block text-[8px] font-black uppercase tracking-widest text-white/40 mb-1">
                  Tournament Name (No Numbers or Amounts)
                </label>
                <input
                  type="text"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  className="w-full bg-[#080808]/90 border border-white/10 focus:border-[#ccff66] focus:outline-none rounded-xl py-2 px-3 text-xs font-bold text-white"
                  placeholder="Santa's Frosty Dash"
                />
                {/\d/.test(form.title) && (
                  <p className="text-[9px] text-rose-400 font-bold mt-1">
                    Remove numbers and entry amounts from the tournament title.
                  </p>
                )}
              </div>

              <div>
                <label className="block text-[8px] font-black uppercase tracking-widest text-white/40 mb-1">
                  Description
                </label>
                <input
                  type="text"
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="w-full bg-[#080808]/90 border border-white/10 focus:border-[#ccff66] focus:outline-none rounded-xl py-2 px-3 text-[11px] font-medium text-white/85"
                />
              </div>
            </div>

            {/* Entry Fee & Economics */}
            <div className="border-t border-white/[0.04] pt-3 space-y-2.5">
              <div className="text-[9px] font-black uppercase tracking-widest text-white/45">
                Entry Fee &amp; Referral Economics (GRAM)
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[8px] font-black uppercase tracking-wider text-white/40 mb-1">
                    Entry Fee
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={form.entryGram}
                    onChange={(e) => setForm({ ...form, entryGram: e.target.value })}
                    className="w-full bg-[#080808]/90 border border-white/10 focus:border-[#ccff66] focus:outline-none rounded-xl py-2 px-3 text-xs font-mono font-bold text-white"
                  />
                </div>
                <div>
                  <label className="block text-[8px] font-black uppercase tracking-wider text-white/40 mb-1">
                    Base Prize Stake
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={form.baseStakeGram}
                    onChange={(e) => setForm({ ...form, baseStakeGram: e.target.value })}
                    className="w-full bg-[#080808]/90 border border-white/10 focus:border-[#ccff66] focus:outline-none rounded-xl py-2 px-3 text-xs font-mono font-bold text-white"
                  />
                </div>
                <div>
                  <label className="block text-[8px] font-black uppercase tracking-wider text-white/40 mb-1">
                    Platform Fee
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={form.platformFeeGram}
                    onChange={(e) => setForm({ ...form, platformFeeGram: e.target.value })}
                    className="w-full bg-[#080808]/90 border border-white/10 focus:border-[#ccff66] focus:outline-none rounded-xl py-2 px-3 text-xs font-mono font-bold text-white"
                  />
                </div>
                <div>
                  <label className="block text-[8px] font-black uppercase tracking-wider text-white/40 mb-1">
                    Referral Reward
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={form.referralRewardGram}
                    onChange={(e) => setForm({ ...form, referralRewardGram: e.target.value })}
                    className="w-full bg-[#080808]/90 border border-white/10 focus:border-[#ccff66] focus:outline-none rounded-xl py-2 px-3 text-xs font-mono font-bold text-white"
                  />
                </div>
              </div>
              {computedEntryCheck && computedEntryCheck.entry !== computedEntryCheck.stake + computedEntryCheck.fee && (
                <p className="text-[9px] text-rose-400 font-bold">
                  Entry Fee must equal Base Stake + Platform Fee ({centsToGramString(computedEntryCheck.stake + computedEntryCheck.fee)} GRAM).
                </p>
              )}
              {computedEntryCheck && computedEntryCheck.ref > computedEntryCheck.fee && (
                <p className="text-[9px] text-rose-400 font-bold">
                  Referral Reward cannot exceed Platform Fee.
                </p>
              )}
            </div>

            {/* Prize Pool & Prize Distribution */}
            <div className="border-t border-white/[0.04] pt-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[9px] font-black uppercase tracking-widest text-white/45">
                  Prize Pool &amp; Distribution (GRAM)
                </span>
                {computedEntryCheck && (
                  <span
                    className={`text-[8.5px] font-mono font-black ${
                      computedEntryCheck.pool === computedEntryCheck.distSum
                        ? 'text-emerald-400'
                        : 'text-rose-400'
                    }`}
                  >
                    Sum: {centsToGramString(computedEntryCheck.distSum)}
                  </span>
                )}
              </div>

              <div>
                <label className="block text-[8px] font-black uppercase tracking-wider text-white/40 mb-1">
                  Total Prize Pool
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={form.prizePoolGram}
                  onChange={(e) => setForm({ ...form, prizePoolGram: e.target.value })}
                  className="w-full bg-[#080808]/90 border border-white/10 focus:border-[#ccff66] focus:outline-none rounded-xl py-2 px-3 text-xs font-mono font-bold text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[8px] font-black uppercase tracking-wider text-white/40 mb-1">
                    1st Place
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={form.slot1Gram}
                    onChange={(e) => setForm({ ...form, slot1Gram: e.target.value })}
                    className="w-full bg-[#080808]/90 border border-white/10 focus:border-[#ccff66] focus:outline-none rounded-xl py-2 px-3 text-xs font-mono font-bold text-white"
                  />
                </div>
                <div>
                  <label className="block text-[8px] font-black uppercase tracking-wider text-white/40 mb-1">
                    2nd Place
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={form.slot2Gram}
                    onChange={(e) => setForm({ ...form, slot2Gram: e.target.value })}
                    className="w-full bg-[#080808]/90 border border-white/10 focus:border-[#ccff66] focus:outline-none rounded-xl py-2 px-3 text-xs font-mono font-bold text-white"
                  />
                </div>
                <div>
                  <label className="block text-[8px] font-black uppercase tracking-wider text-white/40 mb-1">
                    3rd Place
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={form.slot3Gram}
                    onChange={(e) => setForm({ ...form, slot3Gram: e.target.value })}
                    className="w-full bg-[#080808]/90 border border-white/10 focus:border-[#ccff66] focus:outline-none rounded-xl py-2 px-3 text-xs font-mono font-bold text-white"
                  />
                </div>
                <div>
                  <label className="block text-[8px] font-black uppercase tracking-wider text-white/40 mb-1">
                    4th – 10th (Each)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={form.slot4To10EachGram}
                    onChange={(e) => setForm({ ...form, slot4To10EachGram: e.target.value })}
                    className="w-full bg-[#080808]/90 border border-white/10 focus:border-[#ccff66] focus:outline-none rounded-xl py-2 px-3 text-xs font-mono font-bold text-white"
                  />
                </div>
              </div>
            </div>

            {/* Capacity & Duration */}
            <div className="border-t border-white/[0.04] pt-3 space-y-2.5">
              <div className="text-[9px] font-black uppercase tracking-widest text-white/45">
                Capacity &amp; Duration
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[8px] font-black uppercase tracking-wider text-white/40 mb-1">
                    Room Capacity (Players)
                  </label>
                  <input
                    type="number"
                    min={2}
                    max={1000}
                    value={form.maxPlayers}
                    onChange={(e) => setForm({ ...form, maxPlayers: e.target.value })}
                    className="w-full bg-[#080808]/90 border border-white/10 focus:border-[#ccff66] focus:outline-none rounded-xl py-2 px-3 text-xs font-mono font-bold text-white"
                  />
                </div>
                <div>
                  <label className="block text-[8px] font-black uppercase tracking-wider text-white/40 mb-1">
                    Tournament Duration (Hrs)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={720}
                    value={form.durationHours}
                    onChange={(e) => setForm({ ...form, durationHours: e.target.value })}
                    className="w-full bg-[#080808]/90 border border-white/10 focus:border-[#ccff66] focus:outline-none rounded-xl py-2 px-3 text-xs font-mono font-bold text-white"
                  />
                </div>
              </div>
            </div>

            {/* Extension Rules */}
            <div className="border-t border-white/[0.04] pt-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[9px] font-black uppercase tracking-widest text-white/45">
                  Extension Rules
                </span>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    setForm({ ...form, extensionEnabled: !form.extensionEnabled });
                  }}
                  className={`px-2.5 py-0.5 rounded-full text-[8px] font-black uppercase tracking-wider border cursor-pointer ${
                    form.extensionEnabled
                      ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
                      : 'bg-white/5 border-white/10 text-white/40'
                  }`}
                >
                  {form.extensionEnabled ? 'Enabled' : 'Disabled'}
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[7.5px] font-black uppercase tracking-wider text-white/40 mb-1">
                    Min Fill %
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={form.extensionThresholdPercent}
                    onChange={(e) => setForm({ ...form, extensionThresholdPercent: e.target.value })}
                    className="w-full bg-[#080808]/90 border border-white/10 focus:border-[#ccff66] focus:outline-none rounded-xl py-2 px-2.5 text-xs font-mono font-bold text-white"
                  />
                </div>
                <div>
                  <label className="block text-[7.5px] font-black uppercase tracking-wider text-white/40 mb-1">
                    Extend Hrs
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={720}
                    value={form.extensionDurationHours}
                    onChange={(e) => setForm({ ...form, extensionDurationHours: e.target.value })}
                    className="w-full bg-[#080808]/90 border border-white/10 focus:border-[#ccff66] focus:outline-none rounded-xl py-2 px-2.5 text-xs font-mono font-bold text-white"
                  />
                </div>
                <div>
                  <label className="block text-[7.5px] font-black uppercase tracking-wider text-white/40 mb-1">
                    Max Total Hrs
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={1440}
                    value={form.maxTotalDurationHours}
                    onChange={(e) => setForm({ ...form, maxTotalDurationHours: e.target.value })}
                    className="w-full bg-[#080808]/90 border border-white/10 focus:border-[#ccff66] focus:outline-none rounded-xl py-2 px-2.5 text-xs font-mono font-bold text-white"
                  />
                </div>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={handleResetForm}
                disabled={saving}
                className="px-3.5 py-2.5 rounded-xl bg-white/5 border border-white/10 text-white/70 text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
              <button
                type="button"
                onClick={handleSaveSettings}
                disabled={saving}
                className="flex-1 py-2.5 rounded-xl bg-[#ccff66] text-black text-[10px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? 'Saving Future Settings...' : 'Save Future Settings'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 2: ROOM MANAGEMENT (READ-ONLY LIVE ROOMS) */}
      {subTab === 'rooms' && (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2">
            <div className="bg-[#121211] border border-cyan-500/20 rounded-2xl p-3 text-center">
              <div className="text-[7.5px] font-black uppercase tracking-wider text-cyan-400">Open Rooms</div>
              <div className="text-lg font-black text-white mt-1">{overview.roomStats.openCount}</div>
            </div>
            <div className="bg-[#121211] border border-emerald-500/20 rounded-2xl p-3 text-center">
              <div className="text-[7.5px] font-black uppercase tracking-wider text-emerald-400">Completed</div>
              <div className="text-lg font-black text-white mt-1">{overview.roomStats.completedCount}</div>
            </div>
            <div className="bg-[#121211] border border-rose-500/20 rounded-2xl p-3 text-center">
              <div className="text-[7.5px] font-black uppercase tracking-wider text-rose-400">Refunded</div>
              <div className="text-lg font-black text-white mt-1">{overview.roomStats.refundedCount}</div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="bg-[#121211] border border-white/5 rounded-2xl p-3 flex items-center justify-between">
              <span className="text-[8.5px] font-black uppercase tracking-wider text-white/45">Participants</span>
              <span className="text-sm font-black text-white font-mono">{overview.roomStats.totalParticipants}</span>
            </div>
            <div className="bg-[#121211] border border-white/5 rounded-2xl p-3 flex items-center justify-between">
              <span className="text-[8.5px] font-black uppercase tracking-wider text-white/45">Submitted Records</span>
              <span className="text-sm font-black text-[#ccff66] font-mono">{overview.roomStats.totalSubmittedRecords}</span>
            </div>
          </div>

          {/* Room Status Filters */}
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {[
              { id: 'all' as const, label: `All (${overview.roomStats.totalCount})` },
              { id: 'active' as const, label: `Open (${overview.roomStats.openCount})` },
              { id: 'completed' as const, label: `Completed (${overview.roomStats.completedCount})` },
              { id: 'refunded' as const, label: `Refunded (${overview.roomStats.refundedCount})` },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  setRoomFilter(f.id);
                }}
                className={`px-3 py-1.5 rounded-xl text-[9px] font-black uppercase tracking-wider border shrink-0 cursor-pointer ${
                  roomFilter === f.id
                    ? 'bg-white/10 border-white/25 text-white'
                    : 'bg-[#121211] border-white/5 text-white/40'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {/* Room List */}
          {filteredRooms.length === 0 ? (
            <div className="bg-[#121211] border border-white/5 rounded-[24px] p-8 text-center">
              <Layers className="w-6 h-6 text-white/20 mx-auto mb-2" />
              <p className="text-[11px] font-black uppercase tracking-wider text-white/50">
                No rooms found
              </p>
              <p className="text-[9.5px] text-white/30 mt-1">
                Rooms appear here automatically once players join a tournament.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredRooms.map((room) => {
                const isExpanded = expandedRoomId === room.id;
                const statusBadge =
                  room.status === 'completed'
                    ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
                    : room.status === 'refunded'
                    ? 'bg-rose-500/15 border-rose-500/30 text-rose-400'
                    : 'bg-cyan-500/15 border-cyan-500/30 text-cyan-400';

                return (
                  <div
                    key={room.id}
                    className="bg-[#121211] border border-white/10 rounded-[24px] p-4 space-y-3"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('light');
                        setExpandedRoomId(isExpanded ? null : room.id);
                      }}
                      className="w-full flex items-start justify-between gap-2 text-left cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-black uppercase tracking-tight text-white">
                            {room.name}
                          </span>
                          <span className={`px-2 py-0.5 rounded-full text-[8px] font-black uppercase tracking-wider border ${statusBadge}`}>
                            {room.status}
                          </span>
                        </div>
                        <div className="text-[9px] font-mono text-white/40 mt-1">
                          Room ID: {room.id}
                        </div>
                      </div>
                      {isExpanded ? (
                        <ChevronUp className="w-4 h-4 text-white/40 shrink-0 mt-1" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-white/40 shrink-0 mt-1" />
                      )}
                    </button>

                    {/* Core Room Metrics */}
                    <div className="grid grid-cols-2 gap-2 text-[9.5px]">
                      <div className="bg-black/30 border border-white/[0.04] rounded-xl p-2.5 flex items-center justify-between">
                        <span className="text-white/40 font-bold uppercase text-[8px] flex items-center gap-1">
                          <Users className="w-3 h-3" /> Players
                        </span>
                        <span className="font-mono font-black text-white">
                          {room.playersJoined}/{room.maxPlayers}
                        </span>
                      </div>
                      <div className="bg-black/30 border border-white/[0.04] rounded-xl p-2.5 flex items-center justify-between">
                        <span className="text-white/40 font-bold uppercase text-[8px] flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" /> Records
                        </span>
                        <span className="font-mono font-black text-[#ccff66]">
                          {room.submittedCount}/{room.playersJoined}
                        </span>
                      </div>
                    </div>

                    {/* Dates */}
                    <div className="grid grid-cols-2 gap-2 text-[9px] font-mono">
                      <div className="bg-black/25 border border-white/[0.04] rounded-xl p-2">
                        <div className="text-[7.5px] font-sans font-black uppercase text-white/35 flex items-center gap-1">
                          <Clock className="w-2.5 h-2.5" /> Created
                        </div>
                        <div className="text-white/80 mt-0.5">{formatDateTime(room.createdAt)}</div>
                      </div>
                      <div className="bg-black/25 border border-white/[0.04] rounded-xl p-2">
                        <div className="text-[7.5px] font-sans font-black uppercase text-white/35 flex items-center gap-1">
                          <Clock className="w-2.5 h-2.5" /> Expires
                        </div>
                        <div className="text-white/80 mt-0.5">{formatDateTime(room.expiresAt)}</div>
                      </div>
                    </div>

                    {/* Status Row */}
                    <div className="grid grid-cols-3 gap-1.5 text-center">
                      <div className="bg-black/30 border border-white/[0.04] rounded-xl p-2">
                        <div className="text-[7px] font-black uppercase text-white/35">Extension</div>
                        <div className="text-[9px] font-black text-white/85 mt-0.5">{room.extensionStatus}</div>
                      </div>
                      <div className="bg-black/30 border border-white/[0.04] rounded-xl p-2">
                        <div className="text-[7px] font-black uppercase text-white/35">Settlement</div>
                        <div className="text-[9px] font-black text-white/85 mt-0.5">{room.settlementStatus}</div>
                      </div>
                      <div className="bg-black/30 border border-white/[0.04] rounded-xl p-2">
                        <div className="text-[7px] font-black uppercase text-white/35">Refund</div>
                        <div className="text-[9px] font-black text-white/85 mt-0.5">{room.refundStatus}</div>
                      </div>
                    </div>

                    <AnimatePresence>
                      {isExpanded && (
                        <motion.div
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          exit={{ opacity: 0, height: 0 }}
                          className="overflow-hidden border-t border-white/[0.06] pt-3 space-y-3"
                        >
                          {/* Locked Financial Terms Snapshot */}
                          <div className="bg-black/35 border border-white/[0.05] rounded-2xl p-3 space-y-1.5">
                            <div className="text-[8px] font-black uppercase tracking-widest text-cyan-400">
                              Immutable Room Terms ({room.immutableSnapshotUsed ? 'Locked Snapshot' : 'Default Rules'})
                            </div>
                            <div className="grid grid-cols-3 gap-2 text-[9px] font-mono pt-1">
                              <div>
                                <div className="text-[7px] font-sans uppercase text-white/35">Entry</div>
                                <div className="text-white font-bold">{room.terms.entryGram} GRAM</div>
                              </div>
                              <div>
                                <div className="text-[7px] font-sans uppercase text-white/35">Prize Pool</div>
                                <div className="text-white font-bold">{room.terms.prizePoolGram} GRAM</div>
                              </div>
                              <div>
                                <div className="text-[7px] font-sans uppercase text-white/35">Referral</div>
                                <div className="text-white font-bold">{room.terms.referralRewardGram} GRAM</div>
                              </div>
                            </div>
                          </div>

                          {/* Participants & Records (Read-Only) */}
                          <div>
                            <div className="text-[8.5px] font-black uppercase tracking-widest text-white/40 mb-2">
                              Participants &amp; Submitted Records ({room.participants.length})
                            </div>
                            {room.participants.length === 0 ? (
                              <p className="text-[9.5px] text-white/35">No participants recorded.</p>
                            ) : (
                              <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                                {room.participants.map((p, i) => (
                                  <div
                                    key={`${room.id}-${p.displayTag}-${i}`}
                                    className="bg-black/30 border border-white/[0.04] rounded-xl px-2.5 py-2 flex items-center justify-between text-[9.5px]"
                                  >
                                    <div className="min-w-0">
                                      <div className="font-mono font-bold text-white/90 truncate">
                                        {p.rank ? `#${p.rank} ` : ''}
                                        {p.displayTag}
                                      </div>
                                      <div className="text-[8px] text-white/40">
                                        Joined {formatDateTime(p.joinedAt)}
                                      </div>
                                    </div>
                                    <div className="text-right shrink-0 ml-2 font-mono">
                                      <div className={p.submitted ? 'text-[#ccff66] font-black' : 'text-white/35'}>
                                        {p.submitted ? `${p.score} PTS` : 'Pending'}
                                      </div>
                                      {Number(p.prizeGram) > 0 && (
                                        <div className="text-[8px] text-emerald-400">+{p.prizeGram} GRAM</div>
                                      )}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 3: FINANCIAL OVERVIEW & TRANSACTION LOGS */}
      {subTab === 'financials' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2.5">
            <div className="bg-[#121211] border border-white/5 rounded-[22px] p-4">
              <div className="text-[8px] font-black uppercase tracking-widest text-white/40">Total Entry Fees</div>
              <div className="text-base font-black text-white font-mono mt-2">
                {overview.financialOverview.totalEntryFeesGram} <span className="text-[9px] text-white/45">GRAM</span>
              </div>
            </div>
            <div className="bg-[#121211] border border-emerald-500/20 rounded-[22px] p-4">
              <div className="text-[8px] font-black uppercase tracking-widest text-emerald-400">Total Prizes</div>
              <div className="text-base font-black text-white font-mono mt-2">
                {overview.financialOverview.totalPrizesGram} <span className="text-[9px] text-white/45">GRAM</span>
              </div>
            </div>
            <div className="bg-[#121211] border border-purple-500/20 rounded-[22px] p-4">
              <div className="text-[8px] font-black uppercase tracking-widest text-purple-300">Referral Rewards</div>
              <div className="text-base font-black text-white font-mono mt-2">
                {overview.financialOverview.totalReferralRewardsGram} <span className="text-[9px] text-white/45">GRAM</span>
              </div>
            </div>
            <div className="bg-[#121211] border border-rose-500/20 rounded-[22px] p-4">
              <div className="text-[8px] font-black uppercase tracking-widest text-rose-400">Total Refunds</div>
              <div className="text-base font-black text-white font-mono mt-2">
                {overview.financialOverview.totalRefundsGram} <span className="text-[9px] text-white/45">GRAM</span>
              </div>
            </div>
          </div>

          <div className="bg-[#121211] border border-[#ccff66]/20 rounded-[24px] p-4 flex items-center justify-between">
            <div>
              <div className="text-[8.5px] font-black uppercase tracking-widest text-[#ccff66]">
                Platform Revenue (Tournament Net)
              </div>
              <div className="text-[9px] text-white/40 mt-0.5">
                {overview.financialOverview.transactionCount} recorded ledger entries
              </div>
            </div>
            <div className="text-lg font-black text-[#ccff66] font-mono">
              {overview.financialOverview.platformRevenueGram} <span className="text-[9px]">GRAM</span>
            </div>
          </div>

          {/* Ledger Filter Pills */}
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {[
              { id: 'all' as const, label: 'All' },
              { id: 'tournament_entry' as const, label: 'Entries' },
              { id: 'tournament_prize' as const, label: 'Prizes' },
              { id: 'tournament_referral_reward' as const, label: 'Referrals' },
              { id: 'tournament_refund' as const, label: 'Refunds' },
              { id: 'platform_fee' as const, label: 'Revenue' },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  setTxFilter(f.id);
                }}
                className={`px-2.5 py-1 rounded-lg text-[8.5px] font-black uppercase tracking-wider border shrink-0 cursor-pointer ${
                  txFilter === f.id
                    ? 'bg-white/10 border-white/25 text-white'
                    : 'bg-[#121211] border-white/5 text-white/40'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {/* Tournament Transaction Logs */}
          <div className="bg-[#121211] border border-white/5 rounded-[24px] p-4 space-y-2.5">
            <h3 className="text-[10px] font-black uppercase tracking-widest text-white/60">
              Tournament Transaction Logs
            </h3>
            {filteredTxLogs.length === 0 ? (
              <div className="py-6 text-center text-[10px] text-white/35">
                No tournament transactions recorded yet.
              </div>
            ) : (
              <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                {filteredTxLogs.map((tx) => {
                  const badge = txTypeLabel(tx.type);
                  return (
                    <div
                      key={tx.id}
                      className="bg-black/30 border border-white/[0.04] rounded-xl p-3 flex items-start justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className={`text-[7.5px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded border ${badge.color}`}>
                            {badge.label}
                          </span>
                          <span className="text-[9.5px] font-mono font-bold text-white/85 truncate">
                            {tx.userTag}
                          </span>
                        </div>
                        <p className="text-[9px] text-white/45 mt-1 leading-snug">{tx.note}</p>
                        <div className="text-[8px] font-mono text-white/30 mt-0.5">
                          {tx.referenceId ? `${tx.referenceId} • ` : ''}
                          {formatDateTime(tx.createdAt)}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div
                          className={`text-[10.5px] font-mono font-black ${
                            tx.amountCents < 0 ? 'text-rose-400' : 'text-emerald-400'
                          }`}
                        >
                          {tx.amountCents > 0 ? `+${tx.amountGram}` : tx.amountGram} GRAM
                        </div>
                        <div className="text-[7.5px] uppercase font-bold text-white/35 mt-0.5">
                          {tx.status}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
