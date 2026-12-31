# Actual PostgreSQL integration tests (disposable only)
Use a dedicated disposable PostgreSQL >=15 cluster listening only on 127.0.0.1
on a non-production port. Create empty dreamarena_testnet with separate login
roles dreamarena_migrator and dreamarena_app; no shared credentials. Do not use
the actual application DB: tests insert synthetic data. Provision as described
in deploy/PRIVATE-STAGE.md, with secure local test credentials, then:
```bash
node db/migrate.mjs
node db/migrate.mjs
DREAMARENA_TEST_DISPOSABLE=yes node db/tests/integration.mjs
DREAMARENA_TEST_DISPOSABLE=yes node --import tsx db/tests/api.ts
```
Set DREAMARENA_MIGRATION_URL and DREAMARENA_DATABASE_URL via private environment.
The first test refuses non-empty users or ledger accounts. Test suite uses
synthetic Telegram and wallet keys, not live wallet or chain transactions.
Destroy only the disposable test cluster afterwards. These tests are separate
from npm test so no implicit DB mutation occurs.

For 004/005, after the above tests, run in the same **disposable cluster**:
```bash
node --import tsx db/tests/finance56.ts
node --import tsx db/tests/scanner56.ts
node --import tsx db/tests/tournaments78.ts
node --import tsx db/tests/withdrawal78.ts
```
The last test uses simulated provider responses; signed messages use a synthetic
key and are never transmitted to TON. The PostgreSQL database is real.
