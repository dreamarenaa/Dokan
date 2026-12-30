-- DreamArena Tournament & Double-Entry Financial Architecture
-- Vendor-neutral PostgreSQL DDL (compatible with Supabase / standard PostgreSQL 15+)
-- All monetary amounts stored as BIGINT integer minor units (1 GRAM = 100 cents, or nanoGRAM = 10^9)

CREATE TABLE IF NOT EXISTS ledger_entries (
  id BIGSERIAL PRIMARY KEY,
  idempotency_key TEXT NOT NULL UNIQUE,
  user_uid TEXT NOT NULL,
  entry_type TEXT NOT NULL CHECK (entry_type IN (
    'deposit',
    'tournament_entry',
    'tournament_prize',
    'tournament_referral_reward',
    'tournament_refund',
    'withdrawal',
    'withdrawal_fee',
    'platform_fee'
  )),
  amount_cents BIGINT NOT NULL,
  reference_id TEXT,
  status TEXT NOT NULL CHECK (status IN ('pending', 'completed', 'reversed')),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ledger_user_created ON ledger_entries (user_uid, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ledger_reference ON ledger_entries (reference_id);

CREATE TABLE IF NOT EXISTS tournament_rooms (
  id TEXT PRIMARY KEY,
  room_number INTEGER NOT NULL,
  name TEXT NOT NULL,
  tier_id TEXT NOT NULL CHECK (tier_id IN ('tier_1_20', 'tier_6_00', 'tier_12_00')),
  status TEXT NOT NULL CHECK (status IN ('active', 'completed', 'refunded')),
  max_players INTEGER NOT NULL DEFAULT 100 CHECK (max_players >= 2 AND max_players <= 1000),
  entry_cents BIGINT NOT NULL,
  base_stake_cents BIGINT NOT NULL,
  platform_fee_cents BIGINT NOT NULL,
  referral_reward_cents BIGINT NOT NULL,
  terms_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  extended_once BOOLEAN NOT NULL DEFAULT FALSE,
  expires_at TIMESTAMPTZ NOT NULL,
  settled_at TIMESTAMPTZ,
  platform_net_revenue_cents BIGINT NOT NULL DEFAULT 0,
  total_referral_paid_cents BIGINT NOT NULL DEFAULT 0,
  total_prize_paid_cents BIGINT NOT NULL DEFAULT 0,
  total_refunded_cents BIGINT NOT NULL DEFAULT 0,
  icon_file TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tournament_tier_configs (
  tier_id TEXT PRIMARY KEY CHECK (tier_id IN ('tier_1_20', 'tier_6_00', 'tier_12_00')),
  title TEXT NOT NULL,
  short_label TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  entry_cents BIGINT NOT NULL CHECK (entry_cents >= 0),
  base_stake_cents BIGINT NOT NULL CHECK (base_stake_cents >= 0),
  platform_fee_cents BIGINT NOT NULL CHECK (platform_fee_cents >= 0),
  referral_reward_cents BIGINT NOT NULL CHECK (referral_reward_cents >= 0),
  prize_pool_cents BIGINT NOT NULL CHECK (prize_pool_cents >= 0),
  prize_by_rank_cents JSONB NOT NULL,
  prize_slots JSONB NOT NULL,
  max_players INTEGER NOT NULL DEFAULT 100 CHECK (max_players >= 2 AND max_players <= 1000),
  duration_hours INTEGER NOT NULL DEFAULT 72 CHECK (duration_hours >= 1 AND duration_hours <= 720),
  extension_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  extension_threshold_percent INTEGER NOT NULL DEFAULT 80 CHECK (extension_threshold_percent >= 1 AND extension_threshold_percent <= 100),
  extension_duration_hours INTEGER NOT NULL DEFAULT 72 CHECK (extension_duration_hours >= 1 AND extension_duration_hours <= 720),
  max_total_duration_hours INTEGER NOT NULL DEFAULT 144 CHECK (max_total_duration_hours >= 1 AND max_total_duration_hours <= 1440),
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (entry_cents = base_stake_cents + platform_fee_cents),
  CHECK (referral_reward_cents <= platform_fee_cents)
);

CREATE INDEX IF NOT EXISTS idx_rooms_tier_status_created ON tournament_rooms (tier_id, status, created_at ASC);

CREATE TABLE IF NOT EXISTS tournament_participants (
  room_id TEXT NOT NULL REFERENCES tournament_rooms(id) ON DELETE CASCADE,
  user_uid TEXT NOT NULL,
  display_tag TEXT NOT NULL,
  referrer_uid TEXT,
  entry_idempotency_key TEXT NOT NULL UNIQUE,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (room_id, user_uid),
  CHECK (referrer_uid IS NULL OR referrer_uid <> user_uid)
);

CREATE TABLE IF NOT EXISTS tournament_records (
  room_id TEXT NOT NULL REFERENCES tournament_rooms(id) ON DELETE CASCADE,
  user_uid TEXT NOT NULL,
  score INTEGER NOT NULL CHECK (score >= 0),
  duration_ms INTEGER NOT NULL CHECK (duration_ms > 0),
  final_rank INTEGER,
  prize_cents BIGINT NOT NULL DEFAULT 0,
  referral_paid_cents BIGINT NOT NULL DEFAULT 0,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (room_id, user_uid)
);

CREATE TABLE IF NOT EXISTS tournament_settlements (
  id BIGSERIAL PRIMARY KEY,
  room_id TEXT NOT NULL UNIQUE REFERENCES tournament_rooms(id) ON DELETE CASCADE,
  settlement_type TEXT NOT NULL CHECK (settlement_type IN ('completed', 'refunded')),
  total_prize_cents BIGINT NOT NULL DEFAULT 0,
  total_referral_cents BIGINT NOT NULL DEFAULT 0,
  total_refunded_cents BIGINT NOT NULL DEFAULT 0,
  platform_net_revenue_cents BIGINT NOT NULL DEFAULT 0,
  settled_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS partners (
  user_uid TEXT PRIMARY KEY,
  tier TEXT NOT NULL DEFAULT 'golden' CHECK (tier IN ('golden')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'revoked')),
  partner_code TEXT NOT NULL UNIQUE,
  approved_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS scanner_cursors (
  scanner_name TEXT PRIMARY KEY,
  last_lt TEXT,
  last_tx_hash TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGSERIAL PRIMARY KEY,
  actor_uid TEXT,
  event_type TEXT NOT NULL,
  entity_type TEXT,
  entity_id TEXT,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_logs (entity_type, entity_id);
