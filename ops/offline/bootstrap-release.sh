#!/usr/bin/env bash
set -euo pipefail

app="${DOKAN_APP_DIR:-$HOME/dokan}"
release_arg="${1:?Usage: bootstrap-release.sh /absolute/path/to/first/release}"
releases="$(realpath -e "$app/releases")"
release="$(realpath -e "$release_arg")"
[[ "$release" == "$releases/"* ]] || { echo "Release must be inside $releases" >&2; exit 2; }
[[ -f "$release/dist/server.js" ]] || { echo "Release is incomplete." >&2; exit 2; }
current="$app/current"
[[ ! -e "$current" && ! -L "$current" ]] || { echo "A current release already exists; use activate-release.sh." >&2; exit 2; }
tmp="$(mktemp -d "$app/.bootstrap.XXXXXX")"
trap 'rm -rf -- "$tmp"' EXIT
ln -s -- "$release" "$tmp/current"
mv -T -- "$tmp/current" "$current"
rmdir "$tmp"
trap - EXIT
echo "Initial release selected: $release. Service was not restarted or enabled."
