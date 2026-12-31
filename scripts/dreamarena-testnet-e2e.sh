#!/usr/bin/env bash
# Safe validation harness. It does NOT perform real deposits or withdrawals.
# Real-chain financial tests require a separately approved, deployed Testnet treasury.
set -Eeuo pipefail
umask 077

[[ "${TON_NETWORK:-}" == "testnet" ]] || {
  echo "Refusing: set TON_NETWORK=testnet explicitly." >&2; exit 2;
}
[[ "${DA_E2E_APPROVED:-}" == "yes" ]] || {
  echo "Refusing: set DA_E2E_APPROVED=yes after confirming isolated staging." >&2; exit 2;
}
: "${DA_E2E_BASE_URL:?Set DA_E2E_BASE_URL to dedicated staging HTTPS URL}"
[[ "$DA_E2E_BASE_URL" == https://* ]] || { echo "HTTPS staging URL required." >&2; exit 2; }
case "$DA_E2E_BASE_URL" in
  *dreamarena.one*|*dokan.one*|*localhost*|*127.0.0.1*)
    echo "Refusing production, Dokan, or local target. Use a dedicated isolated staging host." >&2
    exit 2 ;;
esac
command -v node >/dev/null || { echo "Node.js is required." >&2; exit 2; }
command -v npm >/dev/null || { echo "npm is required." >&2; exit 2; }
command -v curl >/dev/null || { echo "curl is required." >&2; exit 2; }

ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
OUT="${DA_E2E_EVIDENCE_DIR:-$ROOT/artifacts/e2e-$(date -u +%Y%m%dT%H%M%SZ)}"
mkdir -p "$OUT"
chmod 700 "$OUT"
exec > >(tee -a "$OUT/run.log") 2>&1

echo "Dream Arena isolated validation"
echo "UTC: $(date -u +%FT%TZ)"
echo "Commit: $(git -C "$ROOT" rev-parse HEAD 2>/dev/null || echo unknown)"
echo "Target: $DA_E2E_BASE_URL"
echo "Network: TON Testnet only"
echo "Evidence directory: $OUT"

echo "== Staging health endpoint =="
HTTP_CODE="$(curl --silent --show-error --max-time 15 --output "$OUT/health.json" --write-out '%{http_code}' "$DA_E2E_BASE_URL/api/health-check")"
[[ "$HTTP_CODE" == "200" ]] || { echo "Health endpoint returned HTTP $HTTP_CODE"; exit 1; }
node --input-type=module - "$OUT/health.json" <<'NODE'
import { readFile } from 'node:fs/promises';
const p = process.argv[2];
const body = await readFile(p, 'utf8');
try { JSON.parse(body); } catch { throw new Error('Health endpoint did not return valid JSON.'); }
console.log('HTTP 200 and valid JSON. Review health.json for readiness fields; schema is not assumed.');
NODE

cd "$ROOT"
if [[ "${DA_E2E_INSTALL_DEPS:-no}" == "yes" ]]; then
  [[ -f package-lock.json ]] || { echo "package-lock.json missing; refusing npm ci."; exit 1; }
  echo "== npm ci =="
  npm ci --no-audit --no-fund 2>&1 | tee "$OUT/npm-ci.log"
fi

[[ -d node_modules ]] || { echo "node_modules missing. Run npm ci, or set DA_E2E_INSTALL_DEPS=yes."; exit 1; }

echo "== Bash syntax =="
bash -n scripts/dreamarena-testnet-wallet.sh
bash -n scripts/dreamarena-testnet-e2e.sh

echo "== TypeScript =="
npm run lint 2>&1 | tee "$OUT/typescript.log"

echo "== Application tests =="
npm test 2>&1 | tee "$OUT/application-tests.log"

echo "== Contract build and Sandbox tests (not Testnet) =="
npm run contract:test 2>&1 | tee "$OUT/contract-sandbox.log"

echo "== Production build =="
npm run build 2>&1 | tee "$OUT/production-build.log"

echo "== Dependency audit =="
npm audit --audit-level=high 2>&1 | tee "$OUT/npm-audit.log"

echo "== TON Testnet RPC identity/reachability =="
node --input-type=module <<'NODE' | tee "$OUT/testnet-rpc.log"
import { TonClient } from '@ton/ton';
const client = new TonClient({
  endpoint: 'https://testnet.toncenter.com/api/v2/',
  apiKey: process.env.TESTNET_TONCENTER_API_KEY || undefined
});
const info = await client.getMasterchainInfo();
if (!Number.isInteger(info?.last?.seqno) || info.last.seqno < 1) {
  throw new Error('No valid Testnet masterchain response.');
}
console.log(JSON.stringify({
  network: 'TON Testnet',
  endpoint: 'https://testnet.toncenter.com/api/v2/',
  latest_masterchain_seqno: info.last.seqno,
  observed_at: new Date().toISOString()
}, null, 2));
NODE

cat > "$OUT/RESULT.txt" <<'RESULT'
Local application tests, contract Sandbox tests, build, dependency audit and Testnet RPC reachability were invoked by this harness.
This harness DOES NOT deploy a contract and DOES NOT send real Testnet deposits or withdrawals.
Do not label financial E2E as passed until separately approved chain transactions, scanner ingestion,
ledger reconciliation, signer execution and finalizer confirmation are evidenced.
TON Sandbox results are not Testnet evidence.
RESULT

echo "Validation harness completed. Evidence: $OUT"
echo "IMPORTANT: Real Deposit/Withdrawal E2E is NOT RUN by this script."
