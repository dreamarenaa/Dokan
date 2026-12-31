# Phase 05/06 controlled engineering release (not a financial release)

Official asset: GRAM, native TON coin, previously Toncoin; 1 GRAM = 10^9 nanoGRAM.
See https://ton.org/media and https://docs.ton.org/applications/payments/gram.
Testnet index endpoint only: https://testnet.toncenter.com/api/v3. No mainnet
signer, endpoint, deployment task, treasury secret or auto-withdrawal exists.

## Protected web release

Follow PRIVATE-STAGE.md, not the old runner scripts. Verify the SHA supplied
in the release report, confirm existing root-only environment and backups,
and inspect the actual service and Nginx vhost before applying anything.

```bash
git fetch origin dreamarena-production-phase01-02
git checkout --detach <reviewed-sha>
npm ci
npm run lint
npm test
npx --no-install tact --config tact.config.json
node --import tsx --test contracts/tests/treasury.test.ts
npm run clean
npm run build
python3 deploy/check-release.py
npm audit --omit=dev --audit-level=high
```

As owner, verify database identity and backup before applying additive 003:
```bash
sudo bash deploy/backup-private-db.sh
# Restore-test the exact newly created archive before proceeding.
sudo bash deploy/restore-test-private-db.sh /var/backups/dreamarena-private/<exact-backup-name>.dump
# Use already provisioned root-only migration environment, no echo or shell tracing.
sudo bash -c 'set -a; . /etc/dreamarena-private/migration.env; set +a; node db/migrate.mjs'
sudo bash -c 'set -a; . /etc/dreamarena-private/migration.env; set +a; node db/migrate.mjs'
```

Do not provision finance_settings, enable deposits/withdrawals, or grant
financial functions to dreamarena_app. No source balance is imported. Both
financial switches default false. Existing data remains untouched.
After reviewing the build and dependencies:
```bash
npm prune --omit=dev
sudo bash deploy/release-private.sh "$(git rev-parse HEAD)"
curl -fsS http://127.0.0.1:4327/api/health-check
sudo systemctl is-active dreamarena-private.service
```

The previous release is retained; release-private.sh automatically rolls back
on health failure. For explicit owner rollback (no financial processing):
```bash
sudo bash -c 'set -eu; cd /opt/dreamarena-private; exec 9>.release.lock; flock -n 9; p=$(readlink previous); [[ "$p" =~ ^releases/[0-9a-f]{40}$ && -f "$p/dist/backend/server/stageEntry.cjs" ]]; ln -s "$p" .rollback-$$; mv -Tf .rollback-$$ current; systemctl restart dreamarena-private.service'
curl -fsS http://127.0.0.1:4327/api/health-check
```
Do not drop migration 003 or restore a database over live data. The previous
stage can read the additive schema. Verify release health after rollback.

## Basic Auth, 401/403/503

Browser Basic Auth is enforced by Nginx, not by Telegram session cookies.
Changing the app cannot repair credentials dropped by a Telegram WebView.
To distinguish proxy challenge from backend auth, inspect only status/headers:
```bash
curl -sS -o /dev/null -D - https://dreamarena.one/ | grep -Ei '^(HTTP/|WWW-Authenticate:)'
curl -sS -o /dev/null -D - http://127.0.0.1:4327/api/auth/session | grep -Ei '^(HTTP/|Content-Type:|WWW-Authenticate:)'
sudo nginx -T 2>/dev/null | grep -E 'server_name|auth_basic|proxy_pass'
```
A Basic challenge is an HTTP 401 with WWW-Authenticate: Basic. A missing app
session is JSON SESSION_REQUIRED; origin mismatch is ORIGIN_FORBIDDEN; feature
gate differs from dependency failure. Never embed credentials in JS or URLs.
Keep the existing protected stage Basic Auth; do not disable auth or expose
financial/admin routes to work around WebView behavior. Owner must verify
single canonical HTTPS host/realm, static resources same origin, and whether
the WebView holds credentials. Public guest/free-play access beyond the
protected stage needs an explicit reviewed Nginx routing decision; do not
reuse a Dokan server block.

## Contract and scanner lab only

Contract source is contracts/DreamTreasury.tact; compiled outputs ignored by Git.
Owner/operator are independent, V1 is initially paused, owner controls budget
and operator role only while paused; amount cap 1200 GRAM and monotonic ids.
Cumulative budget is protocol safety, not a daily user limit. No owner key
is stored; no operator funding mechanism. No upgrade/drain shortcut: successor
announcement freezes V1 outflows; V2 migration requires a separately audited
asset/liability transfer plan and owner approval.

Compiler and sandbox run locally, not onchain. Compiler development dependencies
have unresolved audit findings. Generate code hashes only in an audited
isolated build; do not deploy contract or fund it from these instructions.

The central scanner is not started by web service. Its provider checks Testnet
global id, masterchain-finality metadata, account chain continuity, exact
invoice and wallet/destination before crediting. It never uses per-user chain
polling. Durable PostgreSQL cursor and pacing; one run processes up to 100
transactions. For a future approved testnet lab, provision a separate
dreamarena_scanner PostgreSQL role (not migration owner, no superuser); grant
only schema usage, SELECT finance_settings, SELECT/UPDATE scanner_cursors,
SELECT/INSERT/UPDATE scanner_rate, INSERT chain_observations and EXECUTE
credit_verified_deposit. No app-role grants. Set a verified treasury and
genesis/owner-approved exact last transaction hash + LT cursor explicitly.
Do not start from an arbitrary historical timestamp. Review unallocated
transfers, previous transaction hashes and chain finality against live API.
Store deposit key and scanner DB credential in separate root-only service
environment; independent withdrawal key must never be copied into deposit
worker. Run only on a verified testnet contract after independent review:
`DA_TESTNET_SCANNER_ENABLED=yes TON_NETWORK=testnet AUTO_WITHDRAW_ENABLED=false node --import tsx server/finance/runScanner.ts`.
This requires checkout build dependencies; do not use the web service release.
Do not schedule unattended until provider availability and reconciliation are
verified with actual Testnet credentials. The scanner must exit if DB or API
fails rather than advance cursor or assume empty response.

The withdrawal reservation, pending/submitted/unknown/confirmed/failed model,
fee-once and trace parser are implemented with no automatic onchain signer.
The finalizer remains privileged and is not wired to public endpoints. Unknown
transactions cannot be retried blindly. Live trace verification, operator gas
funding and signing/outbox integration remain gates. Contract funds all payout
amounts directly with gas separately funded; no silent user fee deductions.

## Tests

Use disposable private PostgreSQL as in db/tests/README.md. Apply migrations,
run integration.mjs/api.ts, then finance56.ts and scanner56.ts in that order.
The provider in scanner56.ts is a synthetic fixture; the DB is real. Never
run tests against real user data. Sandbox fee is not live Testnet fee.
No public financial readiness claim until actual Testnet, independent audit,
data reconciliation, complete signer/finalizer integration, and owner approval.
