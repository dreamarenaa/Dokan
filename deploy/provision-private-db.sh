#!/usr/bin/env bash
# Run only on the approved Dream Arena host as root. Never modifies shared PostgreSQL configuration.
set -euo pipefail
umask 077
[[ $(id -u) == 0 ]]
command -v psql >/dev/null
command -v pg_dump >/dev/null
command -v pg_restore >/dev/null
# If a shared instance listens publicly, do not change it: owner must provision an isolated local cluster.
listen=$(runuser -u postgres -- psql -XAt -d postgres -c 'SHOW listen_addresses')
case "$listen" in ''|localhost|127.0.0.1|::1|127.0.0.1,::1) ;; *) echo 'PostgreSQL is not loopback-only; stop and isolate without changing other services.' >&2; exit 1;; esac
# Stop on existing objects rather than silently taking ownership.
runuser -u postgres -- psql -X -v ON_ERROR_STOP=1 -d postgres <<'SQL'
SELECT 'CREATE ROLE dreamarena_migrator LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS'
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='dreamarena_migrator') \gexec
SELECT 'CREATE ROLE dreamarena_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 8'
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='dreamarena_app') \gexec
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname IN ('dreamarena_migrator','dreamarena_app') AND (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls OR NOT rolcanlogin)) THEN RAISE EXCEPTION 'Existing role privileges not acceptable'; END IF;
 IF EXISTS (SELECT 1 FROM pg_auth_members m JOIN pg_roles r ON r.oid=m.member WHERE r.rolname IN ('dreamarena_migrator','dreamarena_app')) THEN RAISE EXCEPTION 'Existing role membership requires review'; END IF;
END $$;
SELECT 'CREATE DATABASE dreamarena_testnet OWNER dreamarena_migrator'
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname='dreamarena_testnet') \gexec
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_database d JOIN pg_roles r ON r.oid=d.datdba WHERE d.datname='dreamarena_testnet' AND r.rolname='dreamarena_migrator') THEN RAISE EXCEPTION 'Existing DB ownership requires review'; END IF;
END $$;
REVOKE ALL ON DATABASE dreamarena_testnet FROM PUBLIC;
GRANT CONNECT ON DATABASE dreamarena_testnet TO dreamarena_app;
SQL
runuser -u postgres -- psql -X -v ON_ERROR_STOP=1 -d dreamarena_testnet -c 'REVOKE CREATE ON SCHEMA public FROM PUBLIC'
install -d -o root -g root -m 0700 /etc/dreamarena-private /var/backups/dreamarena-private
echo 'Database and roles checked. Set passwords using psql \password; do not print or paste secrets. See runbook.'
