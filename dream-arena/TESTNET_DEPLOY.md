# Dream Arena testnet integration

This is an experimental, isolated testnet implementation. The existing public
static demo remains unchanged. This branch does not enable mainnet payments.

## Included

- TON Connect proof verification for V3R2, V4R2 and V5R1 wallet code.
- Single-use proof challenges and expiring server sessions.
- Testnet invoice scanning, transactional balances and idempotent withdrawal requests.
- 100-player rooms, server-scored cup answers, settlement and unfilled-room refunds.
- Referral codes and settlement credits, with server-owned membership roles.
- A separate testnet UI and loopback HTTP server.

## Operator setup

Use Node.js 24 and a dedicated testnet treasury with a test-only friendly address.
Keep the ledger on persistent storage, backed up and restricted to the service
account. Never commit secrets, seed phrases or API keys. Do not send mainnet funds.

Install dependencies and build from the dream-arena directory.

```bash
npm ci
npm run test -- --run
npm run lint
VITE_ARENA_TESTNET=true ARENA_BASE_PATH=/ ./node_modules/.bin/vite build
```

Set these variables in the service environment, outside the repository.

```text
TON_NETWORK=testnet
ARENA_ORIGIN=https://dreamarena.one:8443
PORT=3101
PAYMENT_WORKER_ENABLED=true
PAYMENT_TREASURY_ADDRESS=<test-only friendly treasury address>
PAYMENT_LEDGER_PATH=/var/lib/dreamarena-testnet/arena.sqlite
TONCENTER_API_KEY=<testnet key>
TONCENTER_REQUESTS_PER_SECOND=1
BICYCLE_WITHDRAWALS_ENABLED=false
```

Initialize the treasury with a testnet transaction before accepting invoices.
The scanner records the latest transaction as its initial cursor. It will refuse
invoices until that cursor exists. Use a separate funded testnet Bicycle hot
wallet for withdrawals. Configure the private Bicycle API and token only after
verifying it is connected to testnet. Then set BICYCLE_WITHDRAWALS_ENABLED=true.
The application will not broadcast withdrawals without this setting.

Start the server from the dream-arena directory with the environment loaded.

```bash
node --import tsx server/arenaTestnetServer.ts
curl -fsS http://127.0.0.1:3101/api/health
```

Configure a separate HTTPS reverse proxy to 127.0.0.1:3101 for the chosen testnet
origin. Do not replace the existing demo site until the testnet flow is verified.
The origin, including its port, must match ARENA_ORIGIN exactly. The manifest is
served by the application.

## Before production

Mainnet is deliberately blocked. Complete independent security review, test
wallet proofs with supported real wallets, reconcile chain deposits and
withdrawals against ledger balances, test recovery from interrupted submissions,
and verify prize and referral accounting. Configure monitoring, backups and
operator access controls. Verify the applicable competition requirements and
fund custody arrangements before accepting real funds. Testnet success alone is
not a production approval.
