# Load Test Guide

Only use dedicated staging with disposable PostgreSQL; never target Dokan or https://dreamarena.one. Use k6 from a separate generator. Start at 10 VUs for 10 minutes; advance sequentially to 50, 100, 250, 500, 1000 only after review. Record CPU/RAM, disk/network, p50/p95/p99, RPS, errors, DB connections/locks, queue depth, game throughput and event-loop lag.

Hard stop: CPU >85% for 2 minutes, memory >85%, swap growth, disk >80%, p95 >2s for 3 minutes, 5xx >1%, DB pool exhaustion, queue age >30s, unexpected financial mutation, or production/Dokan hostname. Stop immediately on data corruption.

The included k6 script is health-only smoke load, not a game or financial capacity test. Do not invent endpoints. Adapt only after verifying the staging API contract and test fixtures.