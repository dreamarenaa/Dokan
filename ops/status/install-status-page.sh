#!/usr/bin/env bash
set -euo pipefail

if [[ "$(id -u)" -ne 0 ]]; then
  echo "Run this one-time installer as root." >&2
  exit 2
fi
repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
status_dir="${DOKAN_STATUS_DIR:-/var/lib/dokan/status}"
install -d -o root -g www-data -m 0750 "$status_dir"
install -m 0644 "$repo_root/ops/status/maintenance.html" "$status_dir/maintenance.html"
install -m 0644 "$repo_root/ops/status/manage-status.mjs" "$status_dir/manage-status.mjs"
install -m 0644 "$repo_root/public/dokan.svg" "$status_dir/dokan.svg"
install -m 0644 "$repo_root/public/fonts/vazirmatn/Vazirmatn-RD-wght.woff2" "$status_dir/Vazirmatn-RD-wght.woff2"
install -m 0644 "$repo_root/public/fonts/vazirmatn/OFL.txt" "$status_dir/OFL.txt"

if [[ ! -f "$status_dir/status.json" ]]; then
  cat > "$status_dir/status.json" <<'JSON'
{
  "active": false,
  "title": "دکان موقتاً در دسترس نیست",
  "reason": "",
  "message": "در حال بررسی و آماده‌سازی سرویس هستیم. لطفاً کمی بعد دوباره تلاش کنید.",
  "startedAt": null,
  "eta": null,
  "updatedAt": null
}
JSON
  chown root:www-data "$status_dir/status.json"
  chmod 0640 "$status_dir/status.json"
fi
if [[ ! -f "$status_dir/retry-after.conf" ]]; then
  printf '%s\n' '# Retry-After omitted when no return time is known.' > "$status_dir/retry-after.conf"
  chown root:www-data "$status_dir/retry-after.conf"
  chmod 0640 "$status_dir/retry-after.conf"
fi
install -m 0644 "$repo_root/ops/status/nginx-maintenance.conf" /etc/nginx/snippets/dokan-maintenance.conf
install -m 0644 "$repo_root/ops/status/nginx-maintenance-gate.conf" /etc/nginx/snippets/dokan-maintenance-gate.conf

echo "Static status page installed at $status_dir."
echo "Nginx snippets are in /etc/nginx/snippets; include them in the existing HTTPS server/proxy location, then run nginx -t."
