# Dream Arena

Source based on the December 25 archive. The August archive was compared for wallet and TonConnect functionality. The newer Hot Wallet implementation is retained.

## Run locally

Requires Node.js 22+ and npm.

```bash
npm ci
npm run dev
```

Open http://localhost:3000. The Christmas interface is a local demo.

```bash
npm run lint
npm run test -- --run
npm run build
npm start
```

## Tournament rules

- Capacity is 100. The server allocation endpoint accepts `next` with a tier and reuses the oldest open room for that tier. A new room is created when there is no open room and the account has sufficient balance.
- Each player has one entry per room. A full room waits for the last submitted record. The existing 24-hour record window is retained as a fallback for abandoned attempts. Unfilled rooms are refunded after 40 days.
- Entry fees are 1.20 and 6 units, with prize pools of 100 and 500 units respectively.
- Withdrawals deduct 0.10 units from the requested amount. Deposits have no platform fee. Network fees may still apply.
- Standard and Gold Partnership links differ by a membership marker. Only the server-assigned role determines membership. Both use the configured per-entry referral rates.

## Release status

**This build is a demo and is not ready to accept real funds.** The Christmas API in the running server deliberately rejects live account and financial operations. The underlying tournament engine contains the proposed accounting and payout logic for development and testing. Its existing JSON storage and client-submitted scores are not suitable for real funds.

Before enabling real funds, implement and verify wallet ownership authentication, server-authoritative game records, transactional durable accounting, chain reconciliation and payout idempotency, and connect the live UI to the engine. Resolve the asset denomination explicitly. The current TON transfer code sends native TON, while the interface labels units GRAM. Test the complete deposit-to-withdrawal flow on testnet.

Do not put a seed phrase in the client or commit it to source control. The legacy Telegram bot is disabled unless explicitly enabled with `ENABLE_LEGACY_TELEGRAM_BOT=true`.

## Appearance

Use the palette button in the header to choose Christmas Test or Super Sport. Super Sport uses cyan and plum with gold accents. Auto switches at 07:00 and 19:00 using the device's local clock. Light, dark and snow preferences are stored on that device. Reduced-motion settings disable snowfall.

## Native Gram payment development

The app labels the native TON network currency **Gram**. The Bicycle API calls this currency `TON`. No Jetton or other token is used. Amounts are stored in nanograms (1 Gram = 1,000,000,000 units). A withdrawal of 1.20 Gram reserves 1.20 and sends 1.10 after the 0.10 Gram platform fee. Network fees are separate.

The development worker in `server/paymentWorker.ts` scans a configured treasury through TON Center, validates successful incoming messages and matches unique invoices. Its SQLite ledger stores credits and the scan cursor atomically. It also contains a Bicycle withdrawal client using stable request IDs. Bicycle must have its own funded hot wallet. Do not send funds out of a Bicycle-controlled wallet outside Bicycle. The worker is disabled by default and has not been tested against a live node or Bicycle instance.

The worker and ledger are not connected to authenticated game accounts yet. The public application remains a demo. Integrating wallet proof, server-verified game results, a single transactional game/payment ledger and recovery of uncertain withdrawals is necessary before accepting funds. Never enable the worker against a funded mainnet treasury during development. Test on testnet first. A scanner initializes at the latest transaction and does not credit earlier history. A missing cursor or transaction gap requires reconciliation.

## TON Center keys

Set `TONCENTER_API_KEY` and optionally `TONCENTER_API_KEY_SECONDARY` in server secrets. Both must be for the same network. Set `TONCENTER_REQUESTS_PER_SECOND` to the quota assigned to the account, with a default of 1. Both keys share a single rate limiter and 429 backoff. The official Free plan allows one key per network and 10 requests/second with a key. Paid plans have different quotas. Multiple keys do not multiply the account quota.

Official references

- https://docs.ton.org/api/rate-limit
- https://docs.ton.org/applications/ton-connect/how-to/ton-proof
- https://docs.ton.org/applications/payments/gram
- https://docs.ton.org/applications/payments/setup
- https://docs.ton.org/contracts/standard/wallets/v5
