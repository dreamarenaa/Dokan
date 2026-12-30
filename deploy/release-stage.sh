#!/usr/bin/env bash
set -euo pipefail
umask 027
sha="${1:?verified commit SHA required}"
[[ "$sha" =~ ^[0-9a-f]{40}$ ]]
test "$(id -un)" = dreamarena-runner
test "$(stat -c '%u:%a' /etc/dreamarena-stage/deploy-approved)" = 0:644
test "$(git rev-parse HEAD)" = "$sha"
base=/opt/dreamarena-stage
test "$(readlink "$base/current")" = links/current
test -d "$base/releases" && test -d "$base/links"
exec 9>"$base/links/deploy.lock"; flock -n 9
dest="$base/releases/$sha"
tmp="$(mktemp -d "$base/releases/.incoming-$sha-XXXXXXXX")"
trap 'rm -rf -- "$tmp"' EXIT
# Copy only stage executable, client and runtime dependencies; omit legacy backend.
install -d "$tmp/dist/backend/server" "$tmp/dist/client"
cp -a dist/client/. "$tmp/dist/client/"
install -m 0640 dist/backend/server/stageEntry.cjs "$tmp/dist/backend/server/stageEntry.cjs"
cp package.json package-lock.json "$tmp/"
(cd "$tmp" && npm ci --omit=dev --no-audit --no-fund)
# The program runs unprivileged; app account reads this release via its group.
chmod -R g+rX,o-rwx "$tmp"
if [[ -e "$dest" ]]; then
  # Existing release is immutable; never overwrite it on rerun.
  test -d "$dest" && cmp -s "$dest/dist/backend/server/stageEntry.cjs" "$tmp/dist/backend/server/stageEntry.cjs"
else
  mv "$tmp" "$dest"
fi
previous="$(readlink "$base/links/current" || true)"
if [[ -n "$previous" ]]; then [[ "$previous" =~ ^\.\./releases/[0-9a-f]{40}$ ]] && test -d "$base/links/$previous"; fi
switch() { ln -s "$1" "$base/links/.current-$$"; mv -Tf "$base/links/.current-$$" "$base/links/current"; }
health() {
  for attempt in {1..20}; do
    if curl -fsS --max-time 8 http://127.0.0.1:4317/api/health-check | node -e 'let s="";process.stdin.on("data",d=>s+=d);process.stdin.on("end",()=>{let j=JSON.parse(s);if(!j.ok||!j.databaseReady||j.financialOperationsEnabled!==false)process.exit(1)})' &&
       curl -fsS --max-time 5 http://127.0.0.1:4317/ >/dev/null; then return 0; fi
    sleep 2
  done
  return 1
}
switch "../releases/$sha"
if sudo -n systemctl restart dreamarena-stage.service && health; then
  if [[ -n "$previous" && "$previous" != "../releases/$sha" ]]; then
    ln -s "$previous" "$base/links/.previous-$$"; mv -Tf "$base/links/.previous-$$" "$base/links/previous"
  fi
  echo "Verified stage release: $sha"
else
  echo 'New release failed readiness. Rolling back.' >&2
  if [[ -n "$previous" ]]; then
    switch "$previous"
    sudo -n systemctl restart dreamarena-stage.service
    health || { echo 'Previous release also failed readiness; manual intervention required.' >&2; exit 1; }
  else
    sudo -n systemctl stop dreamarena-stage.service
    rm -f "$base/links/current"
  fi
  exit 1
fi
