# Dream Arena — Phase 03/04 protected stage
Isolated private PostgreSQL testnet foundation. Never merge into Dokan. Node
>=22.13, npm lockfile authoritative. GitHub Actions deployment is disabled.
Build: `npm ci && npm run lint && npm test && npm run clean && npm run build`.
Validate: `python3 deploy/check-release.py && npm audit --omit=dev --audit-level=high`.
Direct deployment and remaining acceptance gates: [owner runbook](deploy/PRIVATE-STAGE.md).
Database integration: [db/tests/README.md](db/tests/README.md).
The legacy backend and Supabase migration SQL are retained for audit only and
are not compiled or run by the protected stage. No financial operation or
public release is authorized. Live migration is not complete.
