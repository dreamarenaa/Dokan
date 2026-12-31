SET LOCAL search_path=dreamarena,pg_catalog;
ALTER TABLE users ADD COLUMN last_seen_at timestamptz;
GRANT UPDATE(last_seen_at) ON users TO dreamarena_app;
-- Testnet-only evidence. No historical crediting or signer permissions are granted.
CREATE TABLE finance_settings (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 treasury text NOT NULL CHECK(treasury ~ '^0:[0-9a-f]{64}$'),
 deposits_enabled boolean NOT NULL DEFAULT false,
 withdrawals_enabled boolean NOT NULL DEFAULT false
);
CREATE TABLE deposit_invoices (
 id text PRIMARY KEY CHECK(id ~ '^[0-9a-f]{32}$'),
 user_id bigint NOT NULL REFERENCES users(id),
 sender text NOT NULL REFERENCES wallets(address),
 treasury text NOT NULL,
 amount_nano bigint NOT NULL CHECK(amount_nano>0),
 created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL CHECK(expires_at>created_at),
 credited_hash text UNIQUE REFERENCES deposits(tx_hash)
);
CREATE TABLE chain_observations (
 tx_hash text PRIMARY KEY CHECK(tx_hash ~ '^[0-9a-f]{64}$'),
 account text NOT NULL, lt numeric(20,0) NOT NULL,
 master_seqno integer NOT NULL CHECK(master_seqno>0),
 source text, amount_nano bigint, invoice_id text,
 classification text NOT NULL CHECK(classification IN ('ignored','unmatched','credited')),
 observed_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(account,lt)
);
CREATE TABLE scanner_rate (
 service text PRIMARY KEY, next_at timestamptz NOT NULL
);
ALTER TABLE deposits ADD COLUMN invoice_id text UNIQUE REFERENCES deposit_invoices(id);
ALTER TABLE withdrawals DROP CONSTRAINT withdrawals_status_check;
ALTER TABLE withdrawals ADD CONSTRAINT withdrawals_status_check CHECK(status IN ('pending','rejected','submitted','confirmed','failed','unknown'));
ALTER TABLE withdrawals ADD COLUMN fee_nano bigint, ADD COLUMN network_fee_nano bigint,
 ADD COLUMN chain_query_id bigint GENERATED ALWAYS AS IDENTITY,
 ADD COLUMN chain_tx_hash text UNIQUE,
 ADD COLUMN terminal_ledger_id bigint UNIQUE REFERENCES ledger_transactions(id);
ALTER TABLE withdrawals ADD CONSTRAINT new_withdrawal_amount CHECK(fee_nano IS NULL OR (fee_nano=100000000 AND amount_nano BETWEEN 1000000000 AND 1200000000000));
CREATE UNIQUE INDEX withdrawal_query_id ON withdrawals(chain_query_id);
-- Account creation restricted to vetted workflows; never accept arbitrary ledger accounts from client.
CREATE FUNCTION user_ledger_account(p_user bigint,p_kind text) RETURNS bigint LANGUAGE plpgsql SET search_path=dreamarena,pg_catalog AS $$
DECLARE a bigint;
BEGIN
 INSERT INTO ledger_accounts(user_id,kind) VALUES(p_user,p_kind) ON CONFLICT DO NOTHING;
 SELECT id INTO STRICT a FROM ledger_accounts WHERE user_id=p_user AND kind=p_kind;
 RETURN a;
END $$;
CREATE FUNCTION system_ledger_account(p_kind text) RETURNS bigint LANGUAGE plpgsql SET search_path=dreamarena,pg_catalog AS $$
DECLARE a bigint;
BEGIN
 INSERT INTO ledger_accounts(kind) VALUES(p_kind) ON CONFLICT DO NOTHING;
 SELECT id INTO STRICT a FROM ledger_accounts WHERE user_id IS NULL AND kind=p_kind;
 RETURN a;
END $$;
CREATE FUNCTION create_deposit_invoice(p_id text,p_user bigint,p_amount bigint) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=dreamarena,pg_catalog AS $$
DECLARE w text; t text;
BEGIN
 SELECT treasury INTO STRICT t FROM finance_settings WHERE deposits_enabled FOR SHARE;
 SELECT address INTO STRICT w FROM wallets JOIN users ON users.id=wallets.user_id WHERE wallets.user_id=p_user AND NOT users.banned;
 INSERT INTO deposit_invoices(id,user_id,sender,treasury,amount_nano,expires_at) VALUES(p_id,p_user,w,t,p_amount,now()+interval '30 minutes');
 RETURN t;
END $$;
-- Only a separately provisioned scanner may invoke this function after validating finalized chain data.
CREATE FUNCTION credit_verified_deposit(p_hash text,p_lt numeric,p_mc integer,p_account text,p_source text,p_invoice text,p_amount bigint,p_time timestamptz)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=dreamarena,pg_catalog AS $$
DECLARE i deposit_invoices%ROWTYPE; t text; a bigint; c bigint; l bigint;
BEGIN
 SELECT treasury INTO STRICT t FROM finance_settings WHERE deposits_enabled FOR SHARE;
 IF p_account IS DISTINCT FROM t OR p_hash IS NULL OR p_hash !~ '^[0-9a-f]{64}$' OR p_lt IS NULL OR p_lt<=0 OR p_mc IS NULL OR p_mc<=0 OR p_amount IS NULL OR p_amount<=0 OR p_source IS NULL OR p_invoice IS NULL OR p_time IS NULL THEN RAISE EXCEPTION 'invalid chain evidence'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('deposit:'||p_hash,0));
 IF EXISTS(SELECT 1 FROM chain_observations WHERE tx_hash=p_hash) THEN RETURN false; END IF;
 SELECT * INTO i FROM deposit_invoices WHERE id=p_invoice FOR UPDATE;
 IF NOT FOUND OR i.credited_hash IS NOT NULL OR i.sender IS DISTINCT FROM p_source OR i.treasury IS DISTINCT FROM p_account OR i.amount_nano IS DISTINCT FROM p_amount OR p_time<i.created_at-interval '1 second' OR p_time>i.expires_at THEN
  INSERT INTO chain_observations VALUES(p_hash,p_account,p_lt,p_mc,p_source,p_amount,p_invoice,'unmatched',now());
  RETURN false;
 END IF;
 a:=user_ledger_account(i.user_id,'available');
 c:=system_ledger_account('clearing');
 l:=post_transfer('deposit:'||p_hash,'deposit',p_invoice,c,a,p_amount);
 INSERT INTO deposits(user_id,tx_hash,amount_nano,ledger_id,confirmed_at,invoice_id) VALUES(i.user_id,p_hash,p_amount,l,p_time,p_invoice);
 UPDATE deposit_invoices SET credited_hash=p_hash WHERE id=p_invoice;
 INSERT INTO chain_observations VALUES(p_hash,p_account,p_lt,p_mc,p_source,p_amount,p_invoice,'credited',now());
 RETURN true;
END $$;
CREATE FUNCTION reserve_withdrawal(p_key text,p_user bigint,p_amount bigint) RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path=dreamarena,pg_catalog AS $$
DECLARE w withdrawals%ROWTYPE; dest text; a bigint; b bigint; l bigint; n bigint;
BEGIN
 PERFORM 1 FROM finance_settings WHERE withdrawals_enabled FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'withdrawals disabled'; END IF;
 IF p_amount IS NULL OR p_amount<1000000000 OR p_amount>1200000000000 OR p_key !~ '^[0-9a-f]{32}$' THEN RAISE EXCEPTION 'invalid withdrawal'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('withdraw:'||p_key,0));
 SELECT * INTO w FROM withdrawals WHERE request_key=p_key;
 IF FOUND THEN
  IF w.user_id<>p_user OR w.amount_nano<>p_amount OR w.fee_nano IS DISTINCT FROM 100000000 THEN RAISE EXCEPTION 'idempotency conflict'; END IF;
  RETURN w.id;
 END IF;
 SELECT address INTO STRICT dest FROM wallets JOIN users ON users.id=wallets.user_id WHERE wallets.user_id=p_user AND NOT users.banned;
 a:=user_ledger_account(p_user,'available');b:=user_ledger_account(p_user,'locked');
 l:=post_transfer('withdraw:'||p_key,'withdrawal_reserve',p_key,a,b,p_amount+100000000);
 INSERT INTO withdrawals(user_id,request_key,amount_nano,destination,status,ledger_id,fee_nano) VALUES(p_user,p_key,p_amount,dest,'pending',l,100000000) RETURNING id INTO n;
 INSERT INTO transaction_queue(request_key,kind,status) VALUES(p_key,'withdrawal','pending');
 RETURN n;
END $$;
-- This function cannot be called by the app. A trusted reconciler must verify trace evidence first.
CREATE FUNCTION resolve_withdrawal(p_id bigint,p_status text,p_hash text,p_gas bigint) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=dreamarena,pg_catalog AS $$
DECLARE w withdrawals%ROWTYPE; a bigint; b bigint; l bigint;
BEGIN
 SELECT * INTO STRICT w FROM withdrawals WHERE id=p_id FOR UPDATE;
 IF w.fee_nano IS DISTINCT FROM 100000000 THEN RAISE EXCEPTION 'legacy withdrawal requires reconciliation'; END IF;
 IF w.status=p_status THEN
  IF w.chain_tx_hash IS DISTINCT FROM p_hash OR w.network_fee_nano IS DISTINCT FROM p_gas THEN RAISE EXCEPTION 'evidence conflict'; END IF;
  RETURN;
 END IF;
 IF w.status IN ('confirmed','failed','rejected') OR p_status NOT IN ('submitted','unknown','confirmed','failed') THEN RAISE EXCEPTION 'invalid transition'; END IF;
 IF p_status='submitted' AND w.status<>'pending' THEN RAISE EXCEPTION 'no blind retry'; END IF;
 IF p_status IN ('confirmed','failed') AND w.status NOT IN ('submitted','unknown') THEN RAISE EXCEPTION 'terminal status requires submitted evidence'; END IF;
 IF p_status IN ('confirmed','failed') AND (p_hash IS NULL OR p_hash !~ '^[0-9a-f]{64}$' OR p_gas IS NULL OR p_gas<0) THEN RAISE EXCEPTION 'final trace evidence required'; END IF;
 IF p_status='confirmed' THEN
  a:=user_ledger_account(w.user_id,'locked'); b:=system_ledger_account('clearing');
  l:=post_transfer('withdraw-paid:'||w.request_key,'withdrawal_confirmed',w.request_key,a,b,w.amount_nano);
  b:=system_ledger_account('fee');
  PERFORM post_transfer('withdraw-fee:'||w.request_key,'withdrawal_fee',w.request_key,a,b,w.fee_nano);
 ELSIF p_status='failed' THEN
  a:=user_ledger_account(w.user_id,'locked');b:=user_ledger_account(w.user_id,'available');
  l:=post_transfer('withdraw-release:'||w.request_key,'withdrawal_failed',w.request_key,a,b,w.amount_nano+w.fee_nano);
 END IF;
 UPDATE withdrawals SET status=p_status,chain_tx_hash=p_hash,network_fee_nano=p_gas,terminal_ledger_id=l WHERE id=p_id;
 UPDATE transaction_queue SET status=CASE WHEN p_status='confirmed' THEN 'completed' WHEN p_status='failed' THEN 'failed' ELSE 'blocked' END WHERE request_key=w.request_key;
END $$;
REVOKE ALL ON FUNCTION user_ledger_account(bigint,text),system_ledger_account(text),create_deposit_invoice(text,bigint,bigint),credit_verified_deposit(text,numeric,integer,text,text,text,bigint,timestamptz),reserve_withdrawal(text,bigint,bigint),resolve_withdrawal(bigint,text,text,bigint) FROM PUBLIC;
-- Explicitly no GRANT to dreamarena_app for any financial function.
CREATE VIEW finance_reconciliation AS SELECT
 (SELECT coalesce(sum(amount_nano),0) FROM deposits WHERE invoice_id IS NOT NULL) AS credited_deposits_nano,
 (SELECT coalesce(sum(amount_nano),0) FROM withdrawals WHERE status='confirmed' AND fee_nano IS NOT NULL) AS paid_withdrawals_nano,
 (SELECT coalesce(sum(balance_nano),0) FROM ledger_accounts WHERE user_id IS NOT NULL) AS user_liabilities_nano,
 (SELECT count(*) FROM chain_observations WHERE classification='unmatched') AS unmatched_count,
 (SELECT count(*) FROM withdrawals WHERE status IN ('submitted','unknown')) AS uncertain_withdrawals;
