# Dream Arena phase 03/04 — owner-operated isolated test stage

**Not a public/financial release.** GitHub Actions are removed from the Dream Arena
branch. This stage uses private PostgreSQL and never starts the legacy backend,
wallet signer, scanner, or tournament mutation handlers. The original source
remains for review and migration, not for execution. Do not merge into Dokan.
Live data migration, wallet compatibility and public release are separate gates.

## 1. Inspect before modifying anything

On the Dream Arena Ubuntu host only, as the owner:

```bash
nproc; free -h; df -h /; swapon --show=SIZE,USED
node -v; npm -v; nginx -v; psql --version
systemctl is-active postgresql nginx
sudo ss -ltnp | grep -E ':(5432|4327|443|80)\b' || true
sudo -u postgres psql -X -d postgres -c 'SHOW listen_addresses'
sudo -u postgres psql -X -d postgres -c 'SHOW password_encryption'
```

If PostgreSQL is shared/public, stop. Do not alter its listen address, firewall,
HBA, SSH, existing databases or Dokan configuration. Provision an isolated
loopback-only cluster with owner approval instead. Install PostgreSQL/client
packages only if verified absent and compatible with the host's apt sources.

## 2. Checkout and build as unprivileged user

Use a verified private checkout of the exact reviewed commit, not a zip from an
unknown source. Existing checkout and releases must not be overwritten. Use
an existing authorized GitHub credential or deploy key; never paste credentials
into the URL or shell history. Run in the **Dream Arena** checkout as its
unprivileged build user (not as root):

```bash
git fetch origin dreamarena-production-phase01-02
git checkout --detach <reviewed-commit-sha>
git status --short
npm ci
npm run lint
npm test
npm run clean
npm run build
python3 deploy/check-release.py
npm audit --omit=dev --audit-level=high
npm prune --omit=dev
```

Replace the indicated SHA with the exact report SHA; stop on any error or dirty
tracked files. Build/test before pruning; the runtime only needs prod packages.
The real PostgreSQL integration scripts are **destructive to their empty
synthetic fixture DB** and must never be pointed at the server's real database.
See db/tests/README.md.

## 3. Dedicated local database and credentials

As root, from the reviewed checkout:

```bash
sudo bash deploy/provision-private-db.sh
sudo -u postgres psql -X -d postgres -c "SELECT type,database,user_name,address,auth_method FROM pg_hba_file_rules WHERE type LIKE 'host%'"
sudo -u postgres psql -X -d postgres
```

Inside psql: inspect existing roles, ensure SCRAM authentication for both roles,
then use the interactive password commands (never put passwords into SQL
arguments, Git or command history):

```text
\password dreamarena_migrator
\password dreamarena_app
\q
```

Use a password manager to create two independent high-entropy passwords.
Do not rotate existing credentials without checking their current consumers.
Root-only files, created with `install -m 0600 /dev/null` only if absent:

* `/etc/dreamarena-private/migration.env`: DREAMARENA_MIGRATION_URL with
  username dreamarena_migrator, loopback host, actual cluster port, DB
  dreamarena_testnet. URL-encode password if necessary.
* `/etc/dreamarena-private/app.env`: variables in .env.example; use a different
  URL with dreamarena_app. Use a valid dedicated Telegram bot token, never a
  treasury key or mnemonic. Both files owned by root, mode 0600. No secrets in
  client bundle, command line, terminal output or Git.

Check the HBA rule order, SCRAM and loopback binding locally, including IPv6.
Do not use trust authentication outside disposable test fixtures. Ensure app
and migration roles are not superusers and belong to no other roles.

Before migrations, if any existing data is present, snapshot it and confirm
the archive can be restored. Do not run any migration on a shared database.
Apply migrations using non-superuser DB credentials. To avoid running Node
with root privileges, run from a separate controlled migration account via a
root-to-unprivileged environment handoff approved by the owner; alternatively
execute as the root owner from the reviewed checkout only (DB connection uses
dreamarena_migrator, not postgres; app never runs with root). Root shell:

```bash
set -a
. /etc/dreamarena-private/migration.env
set +a
node db/migrate.mjs
node db/migrate.mjs
unset DREAMARENA_MIGRATION_URL
```

The migration runner verifies checksums, locks concurrent migrations and
rolls back on error. Exact testnet data exports can be archived privately:
`DREAMARENA_SOURCE_NETWORK=testnet node db/archive-legacy.mjs users /secure/path/users.json`
(with migration URL available). Repeat for reviewed source table exports and
tournament state. This preserves bytes and counts only; **not a live balance
migration**. Do not mix mainnet and testnet exports. Preserve Supabase dump,
tournament JSON, transaction records, reconciliation and owner-approved
identity mapping before any operational import. The source schema uses cents
and legacy balances inconsistently; no automatic conversion without evidence.
No data is fabricated or imported as spendable.

## 4. Backup, restore and direct release

After migrations and before any data import:
```bash
sudo bash deploy/backup-private-db.sh
sudo ls -1 /var/backups/dreamarena-private/testnet-*.dump
sudo bash deploy/restore-test-private-db.sh /var/backups/dreamarena-private/<exact-backup-name>.dump
```
Restore is into a new isolated temporary database and validates journal
balance; no original DB is overwritten. Retain at least daily 30 days and
weekly 12 weeks; copy encrypted archives to an owner-controlled off-host backup
location. Until successful restore and off-host retention are confirmed, do
not delete any backup. Install timer only after a successful manual test:
```bash
sudo install -m 0750 deploy/backup-private-db.sh /usr/local/sbin/dreamarena-private-backup
sudo install -m 0644 deploy/dreamarena-private-backup.{service,timer} /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now dreamarena-private-backup.timer
sudo systemctl list-timers dreamarena-private-backup.timer
```

Use direct deployment (not Actions). Run the reviewed script from the built,
pruned checkout. Root-owned release, unprivileged app, separate port 4327,
previous release retained; rollback on failed readiness:
```bash
sudo bash deploy/release-private.sh "$(git rev-parse HEAD)"
sudo systemctl is-active dreamarena-private.service
curl -fsS http://127.0.0.1:4327/api/health-check
sudo ss -ltnp | grep -E ':(4327|5432)\b'
```

Do not expose an unauthenticated public stage. Compare existing dreamarena.one
Nginx server blocks before any change, make root-only config backup, verify
certificate with openssl (never read/copy private key), use the existing
protected-stage template as reference (change upstream to 4327 and retain
Basic Auth). Do not alter Dokan server blocks. Only after owner approval and
`nginx -t`, reload; validate HTTPS hostname and redirect externally, then
retest authentication via actual Telegram and TON Connect. Validate view and
game practice regressions without modifying appearance. No server reboot
without owner approval; verify enablement and planned restart independently.

## 5. Remaining gates

The protected stage deliberately blocks deposit credit, withdrawal, tournament
entry/settlement, game record mutations, claim/refund, privileged admin changes,
and any legacy JSON/Supabase path. Admin audit status/metrics require both
Telegram and a separately provisioned high-entropy admin credential; no public
admin login UI has been added. Only V4R2 wallet state-init proofs accepted.
No live Telegram/wallet, real data migration, SSL, backup restore, server
resource or restart evidence is available from the local build environment.
Do not publish publicly or claim phases 03/04 accepted until these are verified.
