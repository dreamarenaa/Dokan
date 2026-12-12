#!/usr/bin/env bash
set -euo pipefail

[[ "$EUID" -eq 0 ]] || { echo "Run this installer as root." >&2; exit 2; }
: "${APP_HOME:=/home/dokan-runner/dokan}"
: "${APP_USER:=dokan-runner}"
[[ "$APP_HOME" = /* && "$APP_HOME" != *" "* ]] || { echo "APP_HOME must be absolute and contain no spaces." >&2; exit 2; }
id "$APP_USER" >/dev/null 2>&1 || { echo "System user does not exist: $APP_USER" >&2; exit 2; }
APP_GROUP="$(id -gn "$APP_USER")"
NODE_BIN="${NODE_BIN:-$(command -v node || true)}"
[[ -x "$NODE_BIN" ]] || { echo "Node.js is missing; install the verified local Node 24 runtime first." >&2; exit 2; }
[[ -d "$(dirname "$APP_HOME")" ]] || { echo "Parent directory for APP_HOME does not exist." >&2; exit 2; }
unit=/etc/systemd/system/dokan.service
[[ ! -e "$unit" ]] || { echo "Refusing to overwrite existing $unit." >&2; exit 2; }

install -d -o "$APP_USER" -g "$APP_GROUP" -m 0750 "$APP_HOME/releases" "$APP_HOME/offline"
install -d -o "$APP_USER" -g "$APP_GROUP" -m 0750 /var/lib/dokan/product-images /var/lib/dokan/store-media
tmp="$(mktemp)"
trap 'rm -f "$tmp"' EXIT
cat > "$tmp" <<EOF
[Unit]
Description=Dokan storefront and API
After=network.target postgresql.service

[Service]
Type=simple
User=$APP_USER
Group=$APP_GROUP
WorkingDirectory=$APP_HOME/current
Environment=NODE_ENV=production
Environment=PORT=3000
Environment=PRODUCT_IMAGE_DIR=/var/lib/dokan/product-images
Environment=STORE_MEDIA_DIR=/var/lib/dokan/store-media
EnvironmentFile=-$APP_HOME/.env
ExecStart=$NODE_BIN $APP_HOME/current/dist/server.js
Restart=on-failure
RestartSec=5
TimeoutStopSec=20
KillSignal=SIGTERM
UMask=0027
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=read-only
ReadWritePaths=/var/lib/dokan
LimitNOFILE=8192

[Install]
WantedBy=multi-user.target
EOF
install -o root -g root -m 0644 "$tmp" "$unit"
systemctl daemon-reload
echo "Runtime unit installed. It was not enabled or started. Place a reviewed .env outside Git, build a release, then enable/start only on the approved target."
