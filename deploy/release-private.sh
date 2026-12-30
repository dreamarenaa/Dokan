#!/usr/bin/env bash
# Owner runs as root from verified, non-root-built checkout. Does not use GitHub Actions.
set -euo pipefail
umask 027
[[ $(id -u) == 0 ]]
sha=${1:?verified commit SHA}
[[ "$sha" =~ ^[0-9a-f]{40}$ && $(git -c safe.directory="$PWD" rev-parse HEAD) == "$sha" ]]
git -c safe.directory="$PWD" diff --quiet && git -c safe.directory="$PWD" diff --cached --quiet
test "$(stat -c '%u:%a' /etc/dreamarena-private/app.env)" = 0:600
test -f dist/client/index.html && test -f dist/backend/server/stageEntry.cjs
test -d node_modules/pg
test ! -d node_modules/@supabase/supabase-js
test ! -d node_modules/@ton/ton
base=/opt/dreamarena-private
getent passwd dreamarena-private >/dev/null || useradd --system --user-group --no-create-home --shell /usr/sbin/nologin dreamarena-private
install -d -o root -g dreamarena-private -m 0750 "$base" "$base/releases"
exec 9>"$base/.release.lock"; flock -n 9
if ss -H -ltn 'sport = :4327' | grep -q . && ! systemctl is-active --quiet dreamarena-private.service; then echo 'Private stage port already occupied' >&2; exit 1; fi
unit=/etc/systemd/system/dreamarena-private.service
if [[ -f "$unit" ]] && ! cmp -s deploy/dreamarena-private.service "$unit"; then echo 'Existing unit differs; review before changing' >&2; exit 1; fi
install -m 0644 deploy/dreamarena-private.service "$unit"
systemctl daemon-reload
dest="$base/releases/$sha"
if [[ ! -e "$dest" ]]; then
 tmp=$(mktemp -d "$base/releases/.incoming-XXXXXX")
 trap 'rm -rf -- "$tmp"' EXIT
 install -d "$tmp/dist/backend/server"
 cp -a dist/client "$tmp/dist/"
 cp dist/backend/server/stageEntry.cjs "$tmp/dist/backend/server/"
 cp -a node_modules "$tmp/"
 cp package.json package-lock.json "$tmp/"
 chown -R root:dreamarena-private "$tmp"
 chmod -R g+rX,o-rwx "$tmp"; chmod 0750 "$tmp"
 mv "$tmp" "$dest"
else
 cmp -s dist/backend/server/stageEntry.cjs "$dest/dist/backend/server/stageEntry.cjs"
 diff -qr dist/client "$dest/dist/client" >/dev/null
fi
previous=$(readlink "$base/current" || true)
[[ -z "$previous" || "$previous" =~ ^releases/[0-9a-f]{40}$ ]]
switch(){ ln -s "$1" "$base/.current-$$"; mv -Tf "$base/.current-$$" "$base/current"; }
health(){ for i in {1..15}; do if curl -fsS --max-time 6 http://127.0.0.1:4327/api/health-check | node -e 'let s="";process.stdin.on("data",d=>s+=d);process.stdin.on("end",()=>{const j=JSON.parse(s);if(!j.ok||!j.databaseReady||j.financialOperationsEnabled!==false)process.exit(1)})' && curl -fsS http://127.0.0.1:4327/ >/dev/null; then return;fi;sleep 2;done;return 1; }
switch "releases/$sha"
if systemctl restart dreamarena-private.service && health; then
 [[ -z "$previous" || "$previous" == "releases/$sha" ]] || ln -sfn "$previous" "$base/previous"
 systemctl enable dreamarena-private.service
 echo "Verified local stage release: $sha"
else
 if [[ -n "$previous" ]];then switch "$previous";systemctl restart dreamarena-private.service;health || echo 'Previous release unhealthy; manual review required' >&2;else systemctl stop dreamarena-private.service;rm -f "$base/current";fi
 exit 1
fi
