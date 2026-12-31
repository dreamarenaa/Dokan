# Testnet Deployment and Owner Gates

The deposit scanner currently targets TON Center v3 Testnet; withdrawal RPC targets v2 Testnet. Verify masterchain global_id -3. Product calls native TON coin `GRAM`; this is a project label, not a separate native asset. Confirm labels/decimals with owner.

Preflight: isolated `dreamarena_testnet` DB and restricted roles; independent Testnet deposit/withdraw keys; Owner and Operator Testnet wallets; Owner seed offline; record compiler version/code hash/state-init hash. Owner reviews unsigned deployment BOC and signs/broadcasts from a separate trusted wallet. Verify contract starts paused, then record deployment tx hash, address, code hash and getters. Set scanner cursor only after independent treasury account-chain verification.

```bash
npm ci
npm run lint
npm test
npm run contract:test
TON_NETWORK=testnet node contracts/tools/prepare-testnet.mjs "$OWNER_TESTNET_ADDRESS" "$OPERATOR_TESTNET_ADDRESS"
```

Last command emits unsigned state-init only; it does not deploy. Keep `AUTO_WITHDRAW_ENABLED=false` until independent verification of contract, code hash, operator role, DB roles, API keys and Testnet funding. Run scanner/signer manually first. UNKNOWN remains reserved pending reconciliation; never retry blindly.

Evidence: Testnet global_id, masterchain seqno, treasury address, deployment tx hash, deployed code hash, public wallet addresses, deposit/withdraw hashes, ledger IDs, redacted API responses, UTC timestamps and reconciliation queries.