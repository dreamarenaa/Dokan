# Dream Arena testnet deployment

The staging workflow builds and copies a release to /var/www/dreamarena/staged/<commit>. It does not activate it. The API explicitly supports TON testnet only. Do not send real funds.

An administrator must provision a dedicated testnet treasury, a TON Center API key, a service user and a writable /var/lib/dreamarena directory. Configure /etc/dreamarena/arena.env with TON_NETWORK=testnet, PAYMENT_WORKER_ENABLED=true, ARENA_ORIGIN=https://dreamarena.one, PAYMENT_LEDGER_PATH=/var/lib/dreamarena/ledger.sqlite, PAYMENT_TREASURY_ADDRESS and TONCENTER_API_KEY. Keep this file readable only by the service administrator. Withdrawals require a separately configured private Bicycle processor and are disabled by default.

Use Node 24 or newer at /usr/bin/node, or adjust the service executable path. Link the selected staged release at /var/www/dreamarena/api-current. Install dreamarena-api.service in /etc/systemd/system, reload systemd and start it. Confirm the local /api/health and /api/arena-v1/tournaments endpoints before changing Nginx. Merge nginx-proxy.conf into the existing domain HTTPS server, preserving certificate configuration, and ensure the origin accepts HTTPS on 443. Run nginx -t before reloading. Check the public HTTPS page and API. Retain the previous config and release for rollback.

This is a testnet deployment. Mainnet activation requires separate implementation and review. A successful build alone does not establish wallet connectivity or payment settlement.
