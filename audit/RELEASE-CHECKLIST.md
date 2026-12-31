# Release Checklist

## Free Play
- [ ] Telegram iOS/Android/Desktop and browser mobile/desktop regression
- [ ] Free Play without financial account or wallet
- [ ] Auth/session/API regression
- [ ] Staging deploy, restart and rollback evidence
- [ ] Owner approval

## Testnet Financial
- [ ] global_id -3 independently verified
- [ ] Treasury deployed from reviewed source; address/tx/code hash recorded
- [ ] Deposit observed after finality and credited once
- [ ] Duplicate, aborted, bounce, malformed and unknown paths tested
- [ ] Withdrawal reserve, signer, outbox and finalizer verified with real chain hashes
- [ ] Ledger/treasury/user liabilities reconciled
- [ ] Independent security review and owner approval

## Mainnet Financial
- [ ] BLOCKED: no activation or transaction allowed by this mission
