#!/usr/bin/env bash
set -euo pipefail
umask 077
[[ $(id -u) == 0 ]]
base=/var/backups/dreamarena-private
install -d -o root -g root -m 0700 "$base"
exec 9>"$base/.lock"; flock -n 9
tmp=$(mktemp "$base/.unverified-XXXXXXXX")
trap 'rm -f -- "$tmp"' EXIT
runuser -u postgres -- pg_dump --format=custom --no-owner --no-acl --dbname=dreamarena_testnet > "$tmp"
pg_restore --list "$tmp" >/dev/null
dest="$base/testnet-$(date -u +%Y%m%dT%H%M%SZ).dump"
[[ ! -e "$dest" ]]
mv "$tmp" "$dest"
sha256sum "$dest" > "$dest.sha256"
echo 'Verified archive catalog and checksum; restore verification is a separate required step.'
