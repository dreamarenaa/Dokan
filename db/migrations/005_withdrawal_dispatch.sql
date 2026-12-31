SET LOCAL search_path=dreamarena,pg_catalog;
CREATE TABLE withdrawal_dispatch(
 withdrawal_id bigint PRIMARY KEY REFERENCES withdrawals(id),
 message_hash text NOT NULL UNIQUE CHECK(message_hash ~ '^[0-9a-f]{64}$'),
 treasury_anchor_lt numeric(20,0) NOT NULL CHECK(treasury_anchor_lt>=0),
 treasury_address text NOT NULL CHECK(treasury_address ~ '^0:[0-9a-f]{64}$'),
 operator_address text NOT NULL CHECK(operator_address ~ '^0:[0-9a-f]{64}$'),
 created_at timestamptz NOT NULL DEFAULT now()
);
-- Commit UNKNOWN before the network side effect. No automatic replay, even
-- if a crash happened before broadcast. A separate reconciler proves outcome.
CREATE FUNCTION prepare_withdrawal_dispatch(p_id bigint,p_hash text,p_anchor numeric,p_treasury text,p_operator text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=dreamarena,pg_catalog AS $$
DECLARE w withdrawals%ROWTYPE;
BEGIN
 PERFORM pg_advisory_xact_lock(75218398);
 PERFORM 1 FROM finance_settings WHERE singleton AND withdrawals_enabled AND treasury=p_treasury FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'withdrawals disabled'; END IF;
 SELECT * INTO STRICT w FROM withdrawals WHERE id=p_id FOR UPDATE;
 IF w.status<>'pending' OR w.fee_nano IS DISTINCT FROM 100000000 OR EXISTS(SELECT 1 FROM withdrawals WHERE status IN ('unknown','submitted')) OR EXISTS(SELECT 1 FROM withdrawals WHERE status='pending' AND chain_query_id<w.chain_query_id) THEN RAISE EXCEPTION 'withdrawal not dispatchable'; END IF;
 PERFORM 1 FROM users u JOIN wallets a ON a.user_id=u.id WHERE u.id=w.user_id AND NOT u.banned AND a.address=w.destination;
 IF NOT FOUND THEN RAISE EXCEPTION 'verified withdrawal wallet required'; END IF;
 INSERT INTO withdrawal_dispatch VALUES(p_id,p_hash,p_anchor,p_treasury,p_operator,now());
 PERFORM resolve_withdrawal(p_id,'unknown',NULL,NULL);
END $$;
REVOKE ALL ON FUNCTION prepare_withdrawal_dispatch(bigint,text,numeric,text,text) FROM PUBLIC;
-- Explicit grants to separate signer/reconciler roles only after review.
