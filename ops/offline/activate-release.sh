#!/usr/bin/env bash
set -euo pipefail

app="${DOKAN_APP_DIR:-$HOME/dokan}"
release_arg="${1:?Usage: activate-release.sh /absolute/path/to/release}"
releases="$(realpath -e "$app/releases")"
release="$(realpath -e "$release_arg")"
[[ "$release" == "$releases/"* ]] || { echo "Release must be inside $releases" >&2; exit 2; }
[[ -f "$release/dist/server.js" ]] || { echo "Release is incomplete." >&2; exit 2; }
current="$app/current"
previous=""
if [[ -L "$current" ]]; then previous="$(readlink -f "$current")"; fi
[[ -n "$previous" && -f "$previous/dist/server.js" ]] || { echo "No previous healthy release link found." >&2; exit 2; }

switch_release() {
  local target="$1" temp
  temp="$(mktemp -d "$app/.activate.XXXXXX")"
  ln -s -- "$target" "$temp/current"
  mv -Tf -- "$temp/current" "$current"
  rmdir "$temp"
}
switch_release "$release"
if sudo -n /usr/bin/systemctl restart dokan.service &&
   curl -fsS --max-time 5 --retry 10 --retry-connrefused --retry-delay 2 http://127.0.0.1:3000/api/health; then
  echo "Offline release is serving requests: $release"
  exit 0
fi

echo "Offline release failed health check; restoring the previous release." >&2
switch_release "$previous"
sudo -n /usr/bin/systemctl restart dokan.service
curl -fsS --max-time 5 --retry 10 --retry-connrefused --retry-delay 2 http://127.0.0.1:3000/api/health
exit 1
