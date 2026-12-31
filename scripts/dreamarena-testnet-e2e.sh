#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
[[ "${TON_NETWORK:-}" == testnet && "${DA_E2E_APPROVED:-}" == yes ]] || { echo "Explicit isolated Testnet approval required." >&2; exit 2; }
[[ "${DA_E2E_BASE_URL:-}" == https://* && "${DA_E2E_BASE_URL}" != https://dreamarena.one ]] || { echo "Dedicated staging HTTPS URL required; production is refused." >&2; exit 2; }
ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
OUT="${DA_E2E_EVIDENCE_DIR:-$ROOT/artifacts/e2e-$(date -u +%Y%m%dT%H%M%SZ)}"; mkdir -p "$OUT"; chmod 700 "$OUT"
curl --fail --silent --show-error --max-time 10 "$DA_E2E_BASE_URL/api/health-check" > "$OUT/health.json"
node -e "const x=require('$OUT/health.json');if(x.ok!==true||x.databaseReady!==true||x.financialOperationsEnabled!==false)process.exit(1)"
cd "$ROOT"
npm test 2>&1 | tee "$OUT/tests.log"
npm run contract:test 2>&1 | tee "$OUT/contract-sandbox.log"
echo "Local tests passed. Sandbox is not real-chain evidence." | tee "$OUT/result.txt"
echo "Real deposit/withdraw requires owner-approved Testnet treasury, wallets, isolated DB and independently verified code hash. Invoke scanner/signer manually per deploy/TESTNET-DEPLOYMENT.md; never retry UNKNOWN blindly."
