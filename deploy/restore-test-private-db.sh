#!/usr/bin/env bash
set -euo pipefail
umask 077
[[ $(id -u) == 0 ]]
file=$(realpath "${1:?backup path}")
[[ "$file" =~ ^/var/backups/dreamarena-private/testnet-[0-9]{8}T[0-9]{6}Z\.dump$ ]]
sha256sum --status -c "$file.sha256"
# Unique temporary database, never overwrites source or an existing DB.
name="dreamarena_restore_$(date +%s)_$$"
runuser -u postgres -- createdb --template=template0 "$name"
trap 'runuser -u postgres -- dropdb --if-exists "$name"' EXIT
runuser -u postgres -- pg_restore --exit-on-error --no-owner --no-acl --dbname="$name" < "$file"
runuser -u postgres -- psql -X -v ON_ERROR_STOP=1 -d "$name" <<'SQL'
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM dreamarena.schema_migrations WHERE version='001_private_schema.sql') THEN RAISE EXCEPTION 'missing migration'; END IF;
 IF EXISTS(SELECT transaction_id FROM dreamarena.ledger_entries GROUP BY transaction_id HAVING sum(amount_nano)<>0) THEN RAISE EXCEPTION 'unbalanced journal'; END IF;
 IF EXISTS(SELECT a.id FROM dreamarena.ledger_accounts a LEFT JOIN dreamarena.ledger_entries e ON e.account_id=a.id GROUP BY a.id,a.balance_nano HAVING a.balance_nano<>coalesce(sum(e.amount_nano),0)) THEN RAISE EXCEPTION 'balance reconciliation failure'; END IF;
END $$;
SQL
echo 'Isolated restore and ledger consistency passed.'
