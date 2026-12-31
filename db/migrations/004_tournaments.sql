SET LOCAL search_path=dreamarena,pg_catalog;
-- Additive, isolated testnet engine. Legacy rooms are not converted or settled.
CREATE TABLE tournament_control(singleton boolean PRIMARY KEY CHECK(singleton), enabled boolean NOT NULL DEFAULT false);
INSERT INTO tournament_control VALUES(true,false);
ALTER TABLE tournament_rooms ADD COLUMN engine_version integer, ADD COLUMN extended_once boolean NOT NULL DEFAULT false, ADD COLUMN settled_at timestamptz;
ALTER TABLE tournament_entries ADD COLUMN referrer_id bigint REFERENCES users(id), ADD COLUMN paid_nano bigint CHECK(paid_nano>0);
ALTER TABLE game_records DROP CONSTRAINT game_records_duration_ms_check;
ALTER TABLE game_records ADD CONSTRAINT game_records_duration_ms_check CHECK(duration_ms>=0);
ALTER TABLE game_records ADD COLUMN suspicious boolean NOT NULL DEFAULT false;
ALTER TABLE prizes ADD COLUMN held boolean NOT NULL DEFAULT false;
CREATE SEQUENCE tournament_room_seq;
SELECT setval('tournament_room_seq',greatest(coalesce((SELECT max(room_number) FROM tournament_rooms),0)+1,1),false);
CREATE TABLE tournament_join_requests(request_key text PRIMARY KEY, user_id bigint NOT NULL, tier_id text NOT NULL, room_id text NOT NULL, FOREIGN KEY(room_id,user_id) REFERENCES tournament_entries(room_id,user_id));
CREATE TABLE tournament_rewards(
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 room_id text NOT NULL REFERENCES tournament_rooms(id),
 source_user bigint NOT NULL REFERENCES users(id), beneficiary bigint NOT NULL REFERENCES users(id),
 kind text NOT NULL CHECK(kind IN ('prize','referral')), amount_nano bigint NOT NULL CHECK(amount_nano>0),
 held boolean NOT NULL DEFAULT false, credit_id bigint UNIQUE REFERENCES ledger_transactions(id),
 claim_id bigint UNIQUE REFERENCES ledger_transactions(id), UNIQUE(room_id,source_user,kind),
 CHECK((held AND credit_id IS NULL AND claim_id IS NULL) OR (NOT held AND credit_id IS NOT NULL))
);
CREATE TABLE tournament_platform_due(room_id text PRIMARY KEY REFERENCES tournament_rooms(id),amount_nano bigint NOT NULL CHECK(amount_nano>=0),ledger_id bigint UNIQUE REFERENCES ledger_transactions(id));
CREATE INDEX tournament_rewards_beneficiary ON tournament_rewards(beneficiary,room_id) WHERE claim_id IS NULL;
CREATE FUNCTION tournament_lock() RETURNS void LANGUAGE plpgsql SET search_path=dreamarena,pg_catalog AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(75218397);
 PERFORM 1 FROM tournament_control WHERE singleton AND enabled FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'tournaments disabled'; END IF;
END $$;
CREATE FUNCTION tournament_terms(p_tier text) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path=dreamarena,pg_catalog AS $$
DECLARE b bigint; title text; prizes bigint[];
BEGIN
 CASE p_tier WHEN 'tier_1_20' THEN b:=1000000000; title:='Santa''s Frosty Dash';
 WHEN 'tier_6_00' THEN b:=5000000000; title:='Rudolph''s Blizzard';
 WHEN 'tier_12_00' THEN b:=10000000000; title:='North Pole Mega Cup';
 ELSE RAISE EXCEPTION 'invalid tier'; END CASE;
 prizes:=ARRAY[b*30,b*20,b*15,b*5,b*5,b*5,b*5,b*5,b*5,b*5];
 RETURN jsonb_build_object('title',title,'base_nano',b,'entry_nano',b*12/10,'referral_nano',b/10,'prizes_nano',prizes,'capacity',100);
END $$;
CREATE FUNCTION join_tournament(p_user bigint,p_tier text,p_key text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=dreamarena,pg_catalog AS $$
DECLARE r text; old tournament_join_requests%ROWTYPE; n bigint; terms jsonb; paid bigint; ref bigint; l bigint;
BEGIN
 PERFORM tournament_lock();
 IF p_key IS NULL OR p_key !~ '^[A-Za-z0-9_:-]{1,128}$' THEN RAISE EXCEPTION 'invalid request key'; END IF;
 terms:=tournament_terms(p_tier);
 PERFORM 1 FROM users u JOIN wallets w ON u.id=w.user_id WHERE u.id=p_user AND NOT u.banned;
 IF NOT FOUND THEN RAISE EXCEPTION 'verified wallet required'; END IF;
 SELECT * INTO old FROM tournament_join_requests WHERE request_key=p_key;
 IF FOUND THEN
  IF old.user_id<>p_user OR old.tier_id<>p_tier THEN RAISE EXCEPTION 'idempotency conflict'; END IF;
  RETURN old.room_id;
 END IF;
 SELECT t.id INTO r FROM tournament_rooms t JOIN tournament_entries e ON e.room_id=t.id AND e.user_id=p_user
 WHERE t.engine_version=4 AND t.tier_id=p_tier AND t.status='active' AND NOT EXISTS(SELECT 1 FROM game_records g WHERE g.room_id=t.id AND g.user_id=p_user)
 ORDER BY t.created_at,t.room_number LIMIT 1;
 IF r IS NULL THEN
  SELECT t.id INTO r FROM tournament_rooms t WHERE t.engine_version=4 AND t.tier_id=p_tier AND t.status='active' AND t.expires_at>clock_timestamp()
  AND (SELECT count(*) FROM tournament_entries e WHERE e.room_id=t.id)<100
  AND NOT EXISTS(SELECT 1 FROM tournament_entries e WHERE e.room_id=t.id AND e.user_id=p_user)
  ORDER BY t.created_at,t.room_number LIMIT 1;
  IF r IS NULL THEN
   n:=nextval('tournament_room_seq');r:='da4-'||n;
   INSERT INTO tournament_rooms(id,tier_id,room_number,status,terms_snapshot,expires_at,engine_version)
   VALUES(r,p_tier,n,'active',terms,clock_timestamp()+interval '72 hours',4);
  END IF;
  paid:=(terms->>'entry_nano')::bigint;
  SELECT referrer_id INTO ref FROM referrals WHERE user_id=p_user AND referrer_id<>p_user;
  l:=post_transfer('room-entry:'||r||':'||p_user,'tournament_entry',r,user_ledger_account(p_user,'available'),user_ledger_account(p_user,'locked'),paid);
  INSERT INTO tournament_entries(room_id,user_id,entry_key,ledger_id,referrer_id,paid_nano) VALUES(r,p_user,p_key,l,ref,paid);
 END IF;
 INSERT INTO tournament_join_requests VALUES(p_key,p_user,p_tier,r);
 RETURN r;
END $$;
CREATE FUNCTION settle_tournament(p_room text) RETURNS boolean LANGUAGE plpgsql SET search_path=dreamarena,pg_catalog AS $$
DECLARE r tournament_rooms%ROWTYPE; e record; g record; a bigint; pool bigint; payout bigint; combined bigint; grp bigint; pos bigint; l bigint; fee bigint:=0; refamount bigint; slots bigint[]; expected bigint;
BEGIN
 PERFORM tournament_lock();
 SELECT * INTO STRICT r FROM tournament_rooms WHERE id=p_room AND engine_version=4 FOR UPDATE;
 IF r.status<>'active' THEN RETURN false; END IF;
 IF (SELECT count(*) FROM tournament_entries WHERE room_id=p_room)<>100 OR (SELECT count(*) FROM game_records WHERE room_id=p_room)<>100 THEN RETURN false; END IF;
 IF r.terms_snapshot IS DISTINCT FROM tournament_terms(r.tier_id) THEN RAISE EXCEPTION 'unrecognized room terms'; END IF;
 SELECT array_agg(value::bigint ORDER BY ord) INTO slots FROM jsonb_array_elements_text(r.terms_snapshot->'prizes_nano') WITH ORDINALITY AS x(value,ord);
 expected:=(r.terms_snapshot->>'entry_nano')::bigint; refamount:=(r.terms_snapshot->>'referral_nano')::bigint;
 pool:=system_ledger_account('treasury');
 FOR e IN SELECT * FROM tournament_entries WHERE room_id=p_room ORDER BY user_id LOOP
  IF e.paid_nano IS DISTINCT FROM expected THEN RAISE EXCEPTION 'entry amount mismatch'; END IF;
  PERFORM post_transfer('room-settle:'||p_room||':'||e.user_id,'tournament_settlement',p_room,user_ledger_account(e.user_id,'locked'),pool,e.paid_nano);
  fee:=fee+2*refamount;
  IF e.referrer_id IS NOT NULL THEN
   l:=post_transfer('room-ref:'||p_room||':'||e.user_id,'tournament_referral_reward',p_room,pool,user_ledger_account(e.referrer_id,'claimable'),refamount);
   INSERT INTO tournament_rewards(room_id,source_user,beneficiary,kind,amount_nano,credit_id) VALUES(p_room,e.user_id,e.referrer_id,'referral',refamount,l);
   fee:=fee-refamount;
  END IF;
 END LOOP;
 -- Rank using completed level (score), then floor of elapsed centiseconds; deterministic nano-unit remainder.
 FOR g IN SELECT *,rank() OVER(ORDER BY score DESC,duration_ms/10) AS ranking,
  count(*) OVER(PARTITION BY score,duration_ms/10) AS group_size,
  row_number() OVER(PARTITION BY score,duration_ms/10 ORDER BY user_id) AS group_pos
  FROM game_records WHERE room_id=p_room ORDER BY score DESC,duration_ms/10,user_id LOOP
  UPDATE game_records SET final_rank=g.ranking WHERE room_id=p_room AND user_id=g.user_id;
  combined:=0;
  FOR pos IN SELECT generate_series(g.ranking,least(g.ranking+g.group_size-1,10)) LOOP
   combined:=combined+slots[pos];
  END LOOP;
  payout:=combined/g.group_size+CASE WHEN g.group_pos<=combined%g.group_size THEN 1 ELSE 0 END;
  IF payout>0 THEN
   l:=NULL;
   IF NOT g.suspicious THEN
    l:=post_transfer('room-prize:'||p_room||':'||g.user_id,'tournament_prize',p_room,pool,user_ledger_account(g.user_id,'claimable'),payout);
   END IF;
   INSERT INTO prizes(room_id,user_id,amount_nano,ledger_id,held) VALUES(p_room,g.user_id,payout,l,g.suspicious);
   INSERT INTO tournament_rewards(room_id,source_user,beneficiary,kind,amount_nano,held,credit_id) VALUES(p_room,g.user_id,g.user_id,'prize',payout,g.suspicious,l);
  END IF;
 END LOOP;
 IF (SELECT coalesce(sum(amount_nano),0) FROM prizes WHERE room_id=p_room)<>(r.terms_snapshot->>'base_nano')::bigint*100 THEN RAISE EXCEPTION 'prize discrepancy'; END IF;
 l:=post_transfer('room-fee:'||p_room,'tournament_platform_due',p_room,pool,system_ledger_account('fee'),fee);
 INSERT INTO tournament_platform_due VALUES(p_room,fee,l);
 UPDATE tournament_rooms SET status='completed',settled_at=clock_timestamp() WHERE id=p_room;
 RETURN true;
END $$;
-- Only trusted server engine or migration owner may submit a verified result; no public score endpoint.
CREATE FUNCTION record_tournament_result(p_room text,p_user bigint,p_score integer,p_duration bigint,p_suspicious boolean) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=dreamarena,pg_catalog AS $$
BEGIN
 PERFORM tournament_lock();
 PERFORM 1 FROM tournament_rooms r JOIN tournament_entries e ON e.room_id=r.id WHERE r.id=p_room AND r.engine_version=4 AND r.status='active' AND e.user_id=p_user;
 IF NOT FOUND THEN RAISE EXCEPTION 'active entry required'; END IF;
 INSERT INTO game_records(room_id,user_id,score,duration_ms,suspicious) VALUES(p_room,p_user,p_score,p_duration,p_suspicious);
 RETURN settle_tournament(p_room);
END $$;
CREATE FUNCTION expire_tournament(p_room text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=dreamarena,pg_catalog AS $$
DECLARE r tournament_rooms%ROWTYPE; n integer; e record; l bigint;
BEGIN
 PERFORM tournament_lock();
 SELECT * INTO STRICT r FROM tournament_rooms WHERE id=p_room AND engine_version=4 FOR UPDATE;
 IF r.status<>'active' OR r.expires_at>clock_timestamp() THEN RETURN 'none'; END IF;
 SELECT count(*) INTO n FROM tournament_entries WHERE room_id=p_room;
 IF n=100 THEN RETURN 'owner_review_required'; END IF;
 IF n>=50 AND NOT r.extended_once AND r.expires_at+interval '72 hours'>clock_timestamp() THEN
  UPDATE tournament_rooms SET extended_once=true,expires_at=expires_at+interval '72 hours' WHERE id=p_room;RETURN 'extended';
 END IF;
 FOR e IN SELECT * FROM tournament_entries WHERE room_id=p_room ORDER BY user_id LOOP
  l:=post_transfer('room-refund:'||p_room||':'||e.user_id,'tournament_refund',p_room,user_ledger_account(e.user_id,'locked'),user_ledger_account(e.user_id,'available'),e.paid_nano);
  INSERT INTO refunds VALUES(p_room,e.user_id,l);
 END LOOP;
 UPDATE tournament_rooms SET status='refunded',settled_at=clock_timestamp() WHERE id=p_room;
 RETURN 'refunded';
END $$;
CREATE FUNCTION claim_tournament_rewards(p_user bigint,p_room text DEFAULT NULL,p_kind text DEFAULT NULL) RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path=dreamarena,pg_catalog AS $$
DECLARE e tournament_rewards%ROWTYPE; n bigint:=0; l bigint;
BEGIN
 PERFORM tournament_lock();
 IF p_kind IS NOT NULL AND p_kind NOT IN ('prize','referral') THEN RAISE EXCEPTION 'invalid reward kind'; END IF;
 PERFORM 1 FROM users WHERE id=p_user AND NOT banned;
 IF NOT FOUND THEN RAISE EXCEPTION 'user unavailable'; END IF;
 FOR e IN SELECT * FROM tournament_rewards WHERE beneficiary=p_user AND NOT held AND claim_id IS NULL AND (p_room IS NULL OR room_id=p_room) AND (p_kind IS NULL OR kind=p_kind) ORDER BY id FOR UPDATE LOOP
  l:=post_transfer('room-claim:'||e.id,'tournament_claim',e.room_id,user_ledger_account(p_user,'claimable'),user_ledger_account(p_user,'available'),e.amount_nano);
  UPDATE tournament_rewards SET claim_id=l WHERE id=e.id;
  INSERT INTO claims(user_id,request_key,ledger_id) VALUES(p_user,'room-claim:'||e.id,l);
  n:=n+e.amount_nano;
 END LOOP;
 RETURN n;
END $$;
CREATE VIEW tournament_pending_review AS SELECT r.id,r.expires_at,count(e.user_id) AS participants,count(g.user_id) AS recorded FROM tournament_rooms r JOIN tournament_entries e ON e.room_id=r.id LEFT JOIN game_records g ON g.room_id=e.room_id AND g.user_id=e.user_id WHERE r.engine_version=4 AND r.status='active' AND r.expires_at<=now() GROUP BY r.id HAVING count(e.user_id)=100 AND count(g.user_id)<100;
REVOKE ALL ON FUNCTION tournament_lock(),tournament_terms(text),join_tournament(bigint,text,text),settle_tournament(text),record_tournament_result(text,bigint,integer,bigint,boolean),expire_tournament(text),claim_tournament_rewards(bigint,text,text) FROM PUBLIC;
-- No direct app financial mutation or access to unfinished scores.
GRANT SELECT ON tournament_control,tournament_rewards,tournament_platform_due TO dreamarena_app;
-- The API calls these only with its authenticated session's user id. The raw
-- game state (including shuffle result) never leaves the server.
CREATE FUNCTION tournament_game_load(p_room text,p_user bigint) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=dreamarena,pg_catalog AS $$
DECLARE s jsonb;
BEGIN
 PERFORM tournament_lock();
 PERFORM 1 FROM tournament_rooms r JOIN tournament_entries e ON e.room_id=r.id JOIN users u ON u.id=e.user_id
 WHERE r.id=p_room AND r.engine_version=4 AND r.status='active' AND e.user_id=p_user AND NOT u.banned AND NOT EXISTS(SELECT 1 FROM game_records g WHERE g.room_id=p_room AND g.user_id=p_user);
 IF NOT FOUND THEN RAISE EXCEPTION 'active entry required'; END IF;
 SELECT state INTO s FROM game_sessions WHERE room_id=p_room AND user_id=p_user AND id=p_room||':'||p_user;
 RETURN s;
END $$;
CREATE FUNCTION tournament_game_save(p_room text,p_user bigint,p_state jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=dreamarena,pg_catalog AS $$
BEGIN
 PERFORM tournament_game_load(p_room,p_user);
 IF p_state->>'roomId' IS DISTINCT FROM p_room OR p_state->>'status' NOT IN ('active','interrupted','finalized') THEN RAISE EXCEPTION 'invalid game state'; END IF;
 INSERT INTO game_sessions(id,room_id,user_id,state) VALUES(p_room||':'||p_user,p_room,p_user,p_state)
 ON CONFLICT(id) DO UPDATE SET state=excluded.state,updated_at=clock_timestamp();
 IF p_state->>'status'='finalized' THEN
  PERFORM record_tournament_result(p_room,p_user,(p_state->>'lastCompletedLevel')::integer,(p_state->>'lastValidTimeMs')::bigint,(p_state->>'suspicious')::boolean);
 END IF;
END $$;
CREATE FUNCTION tournament_room_rows(p_room text,p_user bigint) RETURNS TABLE(user_id bigint,address text,submitted boolean,score integer,duration_ms bigint,final_rank integer,suspicious boolean,prize_nano bigint,held boolean,claimed boolean,disconnect_count integer)
LANGUAGE sql SECURITY DEFINER STABLE SET search_path=dreamarena,pg_catalog AS $$
 SELECT e.user_id,w.address,g.user_id IS NOT NULL,
 CASE WHEN r.status='completed' OR e.user_id=p_user THEN g.score END,
 CASE WHEN r.status='completed' OR e.user_id=p_user THEN g.duration_ms END,
 CASE WHEN r.status='completed' THEN g.final_rank END,
 CASE WHEN r.status='completed' OR e.user_id=p_user THEN coalesce(g.suspicious,false) ELSE false END,
 CASE WHEN r.status='completed' THEN coalesce(p.amount_nano,0) ELSE 0 END,
 CASE WHEN r.status='completed' THEN coalesce(p.held,false) ELSE false END,
 CASE WHEN r.status='completed' THEN tr.claim_id IS NOT NULL ELSE false END,
 CASE WHEN e.user_id=p_user THEN coalesce((s.state->>'disconnectCount')::integer,0) ELSE 0 END
 FROM tournament_entries e JOIN tournament_rooms r ON r.id=e.room_id
 JOIN wallets w ON w.user_id=e.user_id
 LEFT JOIN game_records g ON g.room_id=e.room_id AND g.user_id=e.user_id
 LEFT JOIN prizes p ON p.room_id=e.room_id AND p.user_id=e.user_id
 LEFT JOIN tournament_rewards tr ON tr.room_id=e.room_id AND tr.source_user=e.user_id AND tr.kind='prize'
 LEFT JOIN game_sessions s ON s.id=e.room_id||':'||e.user_id
 WHERE e.room_id=p_room AND r.engine_version=4 AND EXISTS(SELECT 1 FROM tournament_entries own WHERE own.room_id=p_room AND own.user_id=p_user)
 ORDER BY CASE WHEN r.status='completed' THEN g.final_rank END NULLS LAST,e.joined_at,e.user_id
$$;
REVOKE ALL ON FUNCTION tournament_game_load(text,bigint),tournament_game_save(text,bigint,jsonb),tournament_room_rows(text,bigint) FROM PUBLIC;
-- Explicitly gated TESTNET routines: tournament_control stays false until owner approval.
GRANT EXECUTE ON FUNCTION join_tournament(bigint,text,text),claim_tournament_rewards(bigint,text,text),tournament_game_load(text,bigint),tournament_game_save(text,bigint,jsonb),tournament_room_rows(text,bigint) TO dreamarena_app;
REVOKE SELECT ON tournament_platform_due FROM dreamarena_app;
