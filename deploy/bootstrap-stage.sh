#!/usr/bin/env bash
# Run as root from the verified branch checkout, only after checking the existing server.
set -euo pipefail
umask 077
test "$(id -u)" = 0
test "$(id -un dreamarena-runner)" = dreamarena-runner
command -v nginx >/dev/null
command -v visudo >/dev/null
command -v openssl >/dev/null
test -x /usr/bin/node
/usr/bin/node -e 'if (Number(process.versions.node.split(".")[0]) < 22) process.exit(1)'
base=/opt/dreamarena-stage
conf=/etc/dreamarena-stage
svc=/etc/systemd/system/dreamarena-stage.service
rule=/etc/sudoers.d/dreamarena-stage-deploy
here="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
# Do not overwrite existing units/rules or interfere with previous deployment.
if [[ -e "$svc" ]] && ! cmp -s "$here/dreamarena-stage.service" "$svc"; then
  echo 'Existing stage service differs; inspect and back it up before proceeding.' >&2; exit 1
fi
if [[ ! -e "$svc" ]] && systemctl is-active --quiet dreamarena-stage.service; then
  echo 'Existing active stage service requires manual review.' >&2; exit 1
fi
if ss -H -ltn 'sport = :4317' | grep -q . && ! systemctl is-active --quiet dreamarena-stage.service; then
  echo 'Stage port 4317 is already occupied.' >&2; exit 1
fi
if ! getent passwd dreamarena-stage >/dev/null; then
  useradd --system --user-group --no-create-home --shell /usr/sbin/nologin dreamarena-stage
fi
test "$(id -u dreamarena-stage)" != 0
test "$(id -gn dreamarena-stage)" = dreamarena-stage
install -d -o root -g root -m 0755 "$conf" "$base"
install -d -o dreamarena-runner -g dreamarena-stage -m 2750 "$base/releases"
# Separate mutable deployment pointers from system-owned configuration.
install -d -o dreamarena-runner -g dreamarena-stage -m 2750 "$base/links"
# current always points through runner-owned links; never root-write into a release.
if [[ ! -L "$base/current" && ! -e "$base/current" ]]; then ln -s links/current "$base/current"; fi
test "$(readlink "$base/current")" = links/current
if [[ ! -e "$conf/stage.env" ]]; then
  install -m 0600 -o root -g root /dev/null "$conf/stage.env"
  cat > "$conf/stage.env" <<'ENV'
NODE_ENV=production
TON_NETWORK=testnet
AUTO_WITHDRAW_ENABLED=false
DREAMARENA_STAGE_SUPABASE_URL=
DREAMARENA_STAGE_SUPABASE_ANON_KEY=
ENV
fi
test "$(stat -c '%u:%a' "$conf/stage.env")" = 0:600
tmp="$(mktemp)"; trap 'rm -f "$tmp"' EXIT
systemctl_bin="$(command -v systemctl)"
printf 'dreamarena-runner ALL=(root) NOPASSWD: %s restart dreamarena-stage.service, %s stop dreamarena-stage.service\n' "$systemctl_bin" "$systemctl_bin" > "$tmp"
visudo -cf "$tmp" >/dev/null
if [[ -e "$rule" ]] && ! cmp -s "$tmp" "$rule"; then echo 'Existing stage sudoers rule differs; review required.' >&2; exit 1; fi
install -o root -g root -m 0440 "$tmp" "$rule"
install -o root -g root -m 0644 "$here/dreamarena-stage.service" "$svc"
systemctl daemon-reload
# Do not enable or start until a verified release and configured stage are available.
echo 'Stage account, isolated paths and unit provisioned. Configure the existing isolated stage DB and approve deployment separately.'
