# Dream Arena — Phase 01/02

This branch is an isolated source and protected-stage release branch. It must not
be merged into Dokan or used to enable real transactions. Node.js >=22.13 is
required. npm and its committed package-lock.json are authoritative.

Validation: `npm ci`, `npm run lint`, `npm test`, `npm run build`,
`python3 deploy/check-release.py`.

Production startup is the isolated read-only stage service; it requires an
existing isolated staging Supabase project and explicit testnet configuration.
No secret may be supplied to this stage. See deploy/README.md and .env.example.
The legacy backend remains available for source review only and is not approved
for a public release. Do not run or expose it with real data.
