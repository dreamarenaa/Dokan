# Phase 07/08 protected Testnet release — not a financial launch

Use the exact new SHA in the release report. Follow PRIVATE-STAGE.md and
FINANCE-TESTNET.md for the already installed isolated service. No GitHub Actions,
no changes to Dokan, no Mainnet or real-user balance conversion.

## Build, backup, migration, atomic deployment
In the dedicated Dream Arena checkout, as the unprivileged build user:
```bash
git fetch origin dreamarena-production-phase01-02
git checkout --detach <reviewed-sha>
npm ci
npm run lint
npm test
npm run contract:test
npm run clean
npm run build
python3 deploy/check-release.py
npm audit --omit=dev --audit-level=high
sudo bash deploy/backup-private-db.sh
# Identify the exact new archive and restore-test it to a separate database:
sudo bash deploy/restore-test-private-db.sh /var/backups/dreamarena-private/<exact-backup-name>.dump
sudo bash -c 'set -a; . /etc/dreamarena-private/migration.env; set +a; node db/migrate.mjs'
sudo bash -c 'set -a; . /etc/dreamarena-private/migration.env; set +a; node db/migrate.mjs'
npm prune --omit=dev
sudo bash deploy/release-private.sh "$(git rev-parse HEAD)"
curl -fsS http://127.0.0.1:4327/api/health-check
sudo systemctl is-active dreamarena-private.service
```
004/005 additive; do not activate tournament or finance switches or import
legacy JSON balances. Existing releases remain. Follow FINANCE-TESTNET.md for
atomic rollback to previous symlink and real health check; disable financial
and tournament gates before rollback, never delete migrations or restore over
live data. The test scripts use synthetic users and must never run on owner DB.

## Manifest accessibility
The owner's supplied SVG was rasterized as a 180x180 PNG for TON Connect only.
The app logo and theme remain unchanged. The manifest has stable HTTPS URL.
Wallets need to fetch both manifest and PNG without a Basic challenge. In the
**existing dreamarena.one vhost only**, after verifying it points at port 4327,
add two exact static proxy locations, leaving all other URLs protected:
```nginx
location = /tonconnect-manifest.json {
    auth_basic off;
    proxy_pass http://127.0.0.1:4327;
    proxy_set_header Host dreamarena.one;
}
location = /tonconnect-logo.png {
    auth_basic off;
    proxy_pass http://127.0.0.1:4327;
    proxy_set_header Host dreamarena.one;
}
```
Back up the active vhost and run `sudo nginx -t` before reload. Verify only
these two paths return 200 without credentials, correct content type, correct
domain, and the protected homepage still returns Basic challenge. No broad
auth bypass; no change to SSL/SSH/Dokan. Telegram WebView/session behavior
requires a real authorized wallet and browser test.

## Tournament lab (separately reviewed disposable database only)
Migration 004 snapshots the three approved rank arrays and fee terms, locks
entry funds atomically, records exactly one validated result, allocates prize
and referral liabilities, fee due and claim events, and records refund once.
The global transaction lock deliberately serializes tournament writes on the
small host; load/latency tests are still required. Shared winners receive
integer nanoGRAM shares, with any indivisible last nanoGRAM assigned by stable
user id consistent with existing deterministic remainder treatment.
Suspicious prizes remain reserved and cannot be claimed. No new Golden
Partnership rate; only existing verified referrals are snapshotted. Full
incomplete expired rooms remain active and appear in tournament_pending_review:
owner decision is still required for their terminal policy. No synthetic
record, arbitrary settlement or premature release is performed.

Do not set tournament_control.enabled=true on actual user DB. For explicit
disposable Testnet lab only, review schema/gates and enable in owner SQL, then
run the authenticated app and only fund synthetic/verified test accounts.
The migration has no public raw score endpoint. Live disconnection detection
without delivered browser beacon is not guaranteed; reconcile interrupted
sessions before allowing live stakes. Bot scripts can simulate visible cup
moves; no perfect bot or multi-account detection is claimed.

For expiry maintenance, owner provisions a dedicated non-superuser
dreamarena_maintenance login, grants USAGE on dreamarena, SELECT on
tournament_rooms, EXECUTE on expire_tournament(text). Keep password and URL
in protected environment, then controlled single-run:
```bash
TON_NETWORK=testnet DA_TOURNAMENT_MAINTENANCE=yes node --import tsx server/runTournamentMaintenance.ts
```
Only after reviewing timing and resource use should a dedicated systemd timer
schedule it. No timer is installed automatically.

## Contract and real Testnet trial (manual owner approval first)
Compile in an isolated checkout with dev dependencies. Use two distinct
Testnet-only friendly addresses, never Owner secret or recovery phrase:
```bash
npm run contract:build
TON_NETWORK=testnet node --import tsx contracts/tools/prepare-testnet.mjs "$TESTNET_OWNER_ADDRESS" "$TESTNET_OPERATOR_ADDRESS"
```
This produces **unsigned** stateInit and the contract address/code hash.
Review generated code/hash and use owner's separate Testnet wallet to deploy
with stateInit and an empty body; verify address and state on chain. It is
paused by default. No automatic contract deployment or owner seed handling.
Owner manually sets experimental budget and unpauses only after review,
funds treasury and separately funds operator gas. V1 budget stays as previous
temporary safeguard, not a permanent user rule. V2 independent co-signer
must independently validate exact network, contract, destination, amount,
idempotency id, outstanding liabilities and policy, and approve the identical
message before signing; this contract does not yet enforce dual signatures.

Test deposit: owner creates a disposable test invoice with
create_deposit_invoice(id,user_id,amount_nano) using migration role, captures
the returned verified treasury, and sends exact Testnet native GRAM from the
verified test wallet with comment DA1:<invoice-id>. Use the approved scanner
role and actual Testnet anchor described in FINANCE-TESTNET.md. Check
chain_observations, deposits, journal, balances and reconciliation before
any withdrawal. No public deposit/reserve endpoint was enabled.

Test withdrawal: after reconciled test deposit and manual review, owner
reserves with reserve_withdrawal(request_key,user_id,amount_nano) on the
disposable database. No real user balance. Provision separate non-superuser
dreamarena_signer and dreamarena_reconciler (no owner/migration credentials)
with only the following grants, after reviewing role prerequisites:
```sql
GRANT USAGE ON SCHEMA dreamarena TO dreamarena_signer,dreamarena_reconciler;
GRANT SELECT ON dreamarena.finance_settings,dreamarena.withdrawals TO dreamarena_signer,dreamarena_reconciler;
GRANT SELECT,INSERT,UPDATE ON dreamarena.scanner_rate TO dreamarena_signer,dreamarena_reconciler;
GRANT SELECT ON dreamarena.withdrawal_dispatch TO dreamarena_reconciler;
GRANT EXECUTE ON FUNCTION dreamarena.prepare_withdrawal_dispatch(bigint,text,numeric,text,text) TO dreamarena_signer;
GRANT EXECUTE ON FUNCTION dreamarena.resolve_withdrawal(bigint,text,text,bigint) TO dreamarena_reconciler;
```
Use separately protected service environment and own withdrawal API key
(not the deposit key). Set DA_WITHDRAW_DATABASE_URL with respective restricted
role. Signer requires DA_OPERATOR_SEED_FILE (raw 32-byte operator-only key
seed, regular protected file under /etc/dreamarena-private with mode 0600 or
0400, owner of the file is the dedicated signer OS account),
DA_OPERATOR_ADDRESS (raw operator address) and DA_TREASURY_CODE_HASH (verified
compiled code hash). **Do not copy the Owner key onto the server.**
Only with explicit owner approval, independently verified deployed Testnet
contract, and verified disposable test balance:
```bash
TON_NETWORK=testnet DA_TESTNET_WITHDRAWAL_LAB=yes DA_TESTNET_BROADCAST_APPROVED=yes node --import tsx server/finance/runWithdrawalWorker.ts sign
# Separate environment/DB role, no seed:
TON_NETWORK=testnet DA_TESTNET_WITHDRAWAL_LAB=yes node --import tsx server/finance/runWithdrawalWorker.ts reconcile
```
The signer commits UNKNOWN and message hash before any send, and never
automatically retries a failed/ambiguous call. Reconciler checks matching
contract message and recipient or returned bounce; unknown stays reserved.
The bounded history search needs owner investigation if no trace is found.
Reported gas is the observed treasury/recipient/bounce fees, not necessarily
the full operator-to-recipient cost. Never deduct it silently from users.
No operator auto-funding; no periodic signer installed. Real provider schema,
address/network, actual API quota, code hash, gas, failure/recovery and
full chain-vs-ledger reconciliation need real Testnet confirmation. These
commands are prepared, not executed on the live server or chain.
