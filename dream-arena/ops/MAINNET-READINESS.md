# Mainnet readiness

## Status

The mainnet entry point is a read-only preview. It serves the catalog and UI and rejects all financial API writes. It does not open a ledger, load a wallet key, connect a signer, or submit transactions. It is not a production payment service. No deployment or real payments are enabled by this change.

Build the preview with Node 24, npm ci, then:
```bash
ARENA_BASE_PATH=/ VITE_ARENA_STATIC_DEMO=false npx vite build
npx esbuild server/arenaMainnetServer.ts --bundle --platform=node --format=cjs --packages=external --outfile=build/arena-mainnet-preview.cjs
```
Set TON_NETWORK=mainnet, MAINNET_ARENA_ORIGIN to an HTTPS origin, and ARENA_DIST_DIR to the built public directory. The listener binds to loopback. Do not expose the legacy server as a production payment service.

## Required before launch

- Run a genuine Testnet deposit, join, play, record, settlement and withdrawal using an authorized test wallet, TON Center key and independently configured private withdrawal processor. Withdrawals are disabled by default.
- Verify chain finality against masterchain inclusion before crediting deposits. The scanner now requires matching masterchain inclusion from the TON Center v3 indexer. This provider-based check still needs live verification and independent review.
- Review an isolated Mainnet ledger and signer design. Persist signed transfers and reconcile chain outcomes after crashes or timeouts before marking paid or retrying. Never infer payment from a broadcast or seqno alone.
- Verify treasury reserves, fee accounting, access controls, key custody, backup and recovery. Keep private keys and API keys in the server secret store, never in client variables or source.
- Validate multi-process concurrency, duplicate requests, refunds, referrals, failure recovery and end-to-end withdrawal on Testnet. Test HTTPS, Telegram WebView, TON Connect and WebSocket routes on the target deployment. The isolated API currently has no WebSocket endpoint.
- Obtain qualified legal review for each target jurisdiction, including paid skill competitions, age restrictions, consumer protection, financial compliance, tax and applicable sanctions. Target jurisdictions and operator details are required for that review.
- Obtain explicit final operator approval before implementing or enabling live transfers. A passing build is not approval.

The preview does not accept a payment-enable flag. Mainnet transaction support remains deliberately unimplemented until the above review. Never reuse Testnet balances or credentials on Mainnet.
