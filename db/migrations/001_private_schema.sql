-- Dedicated testnet database only. Applied by the non-superuser migration owner.
CREATE SCHEMA dreamarena AUTHORIZATION dreamarena_migrator;
REVOKE ALL ON SCHEMA dreamarena FROM PUBLIC;
SET LOCAL search_path = dreamarena, pg_catalog;
CREATE TABLE schema_migrations(version text PRIMARY KEY, sha256 text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE users (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 telegram_id bigint NOT NULL UNIQUE CHECK (telegram_id > 0),
 display_name text NOT NULL CHECK (length(display_name) <= 256),
 points integer NOT NULL DEFAULT 0 CHECK(points >= 0),
 group_id integer NOT NULL DEFAULT 1 CHECK(group_id > 0),
 created_at timestamptz NOT NULL DEFAULT now(),
 banned boolean NOT NULL DEFAULT false
);
CREATE TABLE wallets (
 address text PRIMARY KEY CHECK(address ~ '^-?[0-9]+:[0-9a-f]{64}$'),
 user_id bigint NOT NULL UNIQUE REFERENCES users(id),
 verified_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE auth_replays(digest text PRIMARY KEY, expires_at timestamptz NOT NULL);
CREATE TABLE sessions(
 digest text PRIMARY KEY, user_id bigint NOT NULL REFERENCES users(id),
 expires_at timestamptz NOT NULL, revoked_at timestamptz
);
CREATE INDEX sessions_expiry ON sessions(expires_at);
CREATE TABLE wallet_challenges(
 digest text PRIMARY KEY, session_digest text NOT NULL REFERENCES sessions(digest) ON DELETE CASCADE,
 expires_at timestamptz NOT NULL, used_at timestamptz
);
CREATE TABLE admin_roles(user_id bigint REFERENCES users(id), role text CHECK(role IN ('auditor','operator')), PRIMARY KEY(user_id,role));
-- Separate administrative credential, provisioned offline; no admin address allowlist.
CREATE TABLE admin_credentials(user_id bigint PRIMARY KEY REFERENCES users(id), credential_digest text NOT NULL CHECK(length(credential_digest)=64), revoked_at timestamptz);
CREATE TABLE admin_sessions(digest text PRIMARY KEY, session_digest text NOT NULL REFERENCES sessions(digest) ON DELETE CASCADE, expires_at timestamptz NOT NULL, revoked_at timestamptz);
CREATE TABLE audit_logs(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, actor_id bigint REFERENCES users(id), event_type text NOT NULL, entity_id text, created_at timestamptz NOT NULL DEFAULT now());

CREATE TABLE ledger_accounts(
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 user_id bigint REFERENCES users(id),
 kind text NOT NULL CHECK(kind IN ('available','locked','claimable','treasury','clearing','fee')),
 balance_nano bigint NOT NULL DEFAULT 0,
 CHECK ((user_id IS NOT NULL AND kind IN ('available','locked','claimable')) OR (user_id IS NULL AND kind IN ('treasury','clearing','fee'))),
 CHECK (balance_nano >= 0 OR kind = 'clearing')
);
CREATE UNIQUE INDEX ledger_user_kind ON ledger_accounts(user_id,kind) WHERE user_id IS NOT NULL;
CREATE UNIQUE INDEX ledger_system_kind ON ledger_accounts(kind) WHERE user_id IS NULL;
CREATE TABLE ledger_transactions (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, idem_key text NOT NULL UNIQUE CHECK(length(idem_key) BETWEEN 1 AND 160),
 reason text NOT NULL CHECK(length(reason) BETWEEN 1 AND 100), reference_id text NOT NULL CHECK(length(reference_id) BETWEEN 1 AND 160),
 debit_account bigint NOT NULL REFERENCES ledger_accounts(id), credit_account bigint NOT NULL REFERENCES ledger_accounts(id),
 amount_nano bigint NOT NULL CHECK(amount_nano > 0), created_at timestamptz NOT NULL DEFAULT now(),
 CHECK(debit_account <> credit_account)
);
-- One journal row is structurally two postings; direct insertion and balance updates denied to app.
CREATE VIEW ledger_entries AS
 SELECT id AS transaction_id, debit_account AS account_id, -amount_nano AS amount_nano, created_at FROM ledger_transactions
 UNION ALL SELECT id, credit_account, amount_nano, created_at FROM ledger_transactions;
CREATE VIEW balances AS SELECT user_id,
 coalesce(sum(balance_nano) FILTER(WHERE kind='available'),0) AS available_nano,
 coalesce(sum(balance_nano) FILTER(WHERE kind='locked'),0) AS locked_nano,
 coalesce(sum(balance_nano) FILTER(WHERE kind='claimable'),0) AS claimable_nano
 FROM ledger_accounts WHERE user_id IS NOT NULL GROUP BY user_id;
CREATE INDEX ledger_debit ON ledger_transactions(debit_account,created_at);
CREATE INDEX ledger_credit ON ledger_transactions(credit_account,created_at);
CREATE FUNCTION post_transfer(p_key text,p_reason text,p_reference text,p_debit bigint,p_credit bigint,p_amount bigint)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path=dreamarena,pg_catalog AS $$
DECLARE existing ledger_transactions%ROWTYPE; result bigint; n integer;
BEGIN
 IF p_key IS NULL OR p_reason IS NULL OR p_reference IS NULL OR p_amount IS NULL OR p_amount <= 0 OR p_debit IS NULL OR p_credit IS NULL OR p_debit=p_credit THEN RAISE EXCEPTION 'invalid transfer'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_key,0));
 SELECT * INTO existing FROM ledger_transactions WHERE idem_key=p_key;
 IF FOUND THEN
   IF (existing.reason,existing.reference_id,existing.debit_account,existing.credit_account,existing.amount_nano)
       IS DISTINCT FROM (p_reason,p_reference,p_debit,p_credit,p_amount) THEN RAISE EXCEPTION 'idempotency conflict'; END IF;
   RETURN existing.id;
 END IF;
 PERFORM id FROM ledger_accounts WHERE id IN (p_debit,p_credit) ORDER BY id FOR UPDATE;
 GET DIAGNOSTICS n=ROW_COUNT;
 IF n <> 2 THEN RAISE EXCEPTION 'unknown account'; END IF;
 UPDATE ledger_accounts SET balance_nano=balance_nano-p_amount WHERE id=p_debit;
 UPDATE ledger_accounts SET balance_nano=balance_nano+p_amount WHERE id=p_credit;
 INSERT INTO ledger_transactions(idem_key,reason,reference_id,debit_account,credit_account,amount_nano)
 VALUES(p_key,p_reason,p_reference,p_debit,p_credit,p_amount) RETURNING id INTO result;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION post_transfer(text,text,text,bigint,bigint,bigint) FROM PUBLIC;
CREATE TABLE deposits(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, user_id bigint REFERENCES users(id), tx_hash text UNIQUE NOT NULL, amount_nano bigint NOT NULL CHECK(amount_nano > 0), ledger_id bigint UNIQUE REFERENCES ledger_transactions(id), confirmed_at timestamptz);
CREATE TABLE withdrawals(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,user_id bigint NOT NULL REFERENCES users(id), request_key text UNIQUE NOT NULL, amount_nano bigint NOT NULL CHECK(amount_nano > 0), destination text NOT NULL, status text NOT NULL CHECK(status IN ('pending','rejected','confirmed')), ledger_id bigint UNIQUE REFERENCES ledger_transactions(id), created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE tournament_rooms(id text PRIMARY KEY, tier_id text NOT NULL, room_number bigint UNIQUE NOT NULL, status text NOT NULL CHECK(status IN ('active','completed','refunded')), terms_snapshot jsonb NOT NULL, expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX room_lookup ON tournament_rooms(tier_id,status,created_at);
CREATE TABLE tournament_entries(room_id text REFERENCES tournament_rooms(id), user_id bigint REFERENCES users(id), entry_key text UNIQUE NOT NULL, ledger_id bigint UNIQUE REFERENCES ledger_transactions(id), joined_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(room_id,user_id));
CREATE TABLE game_sessions(id text PRIMARY KEY, room_id text NOT NULL,user_id bigint NOT NULL, state jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now(), FOREIGN KEY(room_id,user_id) REFERENCES tournament_entries(room_id,user_id));
CREATE TABLE game_records(room_id text NOT NULL,user_id bigint NOT NULL,score integer NOT NULL CHECK(score>=0),duration_ms bigint NOT NULL CHECK(duration_ms>0),final_rank integer CHECK(final_rank>0), PRIMARY KEY(room_id,user_id), FOREIGN KEY(room_id,user_id) REFERENCES tournament_entries(room_id,user_id));
CREATE VIEW leaderboards AS SELECT g.* FROM game_records g JOIN tournament_rooms r ON r.id=g.room_id WHERE r.status='completed';
CREATE TABLE prizes(room_id text NOT NULL,user_id bigint NOT NULL,amount_nano bigint NOT NULL CHECK(amount_nano>0),ledger_id bigint UNIQUE REFERENCES ledger_transactions(id), PRIMARY KEY(room_id,user_id), FOREIGN KEY(room_id,user_id) REFERENCES tournament_entries(room_id,user_id));
CREATE TABLE referrals(user_id bigint PRIMARY KEY REFERENCES users(id),referrer_id bigint NOT NULL REFERENCES users(id),CHECK(user_id<>referrer_id));
CREATE TABLE partnerships(user_id bigint PRIMARY KEY REFERENCES users(id),partner_code text NOT NULL UNIQUE,status text NOT NULL CHECK(status IN ('active','suspended','revoked')));
CREATE TABLE claims(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,user_id bigint NOT NULL REFERENCES users(id),request_key text UNIQUE NOT NULL,ledger_id bigint UNIQUE NOT NULL REFERENCES ledger_transactions(id));
CREATE TABLE refunds(room_id text NOT NULL,user_id bigint NOT NULL,ledger_id bigint UNIQUE NOT NULL REFERENCES ledger_transactions(id),PRIMARY KEY(room_id,user_id),FOREIGN KEY(room_id,user_id) REFERENCES tournament_entries(room_id,user_id));
CREATE TABLE scanner_cursors(scanner_name text PRIMARY KEY,last_lt numeric(20,0),last_tx_hash text,updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE transaction_queue(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,request_key text UNIQUE NOT NULL,kind text NOT NULL,status text NOT NULL CHECK(status IN ('pending','blocked','completed','failed')),created_at timestamptz NOT NULL DEFAULT now());
-- No mainnet configuration or signing material in this schema.
GRANT USAGE ON SCHEMA dreamarena TO dreamarena_app;
GRANT SELECT ON schema_migrations,users,wallets,balances,ledger_entries,ledger_transactions,ledger_accounts,admin_roles,admin_credentials,admin_sessions,referrals,partnerships,withdrawals,tournament_rooms,tournament_entries,leaderboards TO dreamarena_app;
GRANT INSERT(telegram_id,display_name) ON users TO dreamarena_app;
GRANT INSERT(address,user_id) ON wallets TO dreamarena_app;
GRANT SELECT,INSERT,DELETE ON auth_replays TO dreamarena_app;
GRANT SELECT,INSERT,DELETE ON sessions,wallet_challenges TO dreamarena_app;
GRANT UPDATE(revoked_at) ON sessions TO dreamarena_app;
GRANT UPDATE(used_at) ON wallet_challenges TO dreamarena_app;
GRANT INSERT,SELECT ON admin_sessions TO dreamarena_app;
GRANT UPDATE(revoked_at) ON admin_sessions TO dreamarena_app;
GRANT INSERT(actor_id,event_type,entity_id) ON audit_logs TO dreamarena_app;
GRANT USAGE ON SEQUENCE users_id_seq,audit_logs_id_seq TO dreamarena_app;
