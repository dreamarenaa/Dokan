#!/usr/bin/env bash
set -euo pipefail

app="${DOKAN_APP_DIR:-$HOME/dokan}"
bundle="$app/offline/source.bundle"
cache="$app/offline/npm-cache"
releases="$app/releases"
[[ -r "$bundle" ]] || { echo "Offline source bundle is missing: $bundle" >&2; exit 2; }
[[ -d "$cache" ]] || { echo "Offline npm cache is missing: $cache" >&2; exit 2; }
command -v git >/dev/null
command -v npm >/dev/null
command -v node >/dev/null

work="$(mktemp -d "$app/offline/.build.XXXXXX")"
cleanup() { rm -rf -- "$work"; }
trap cleanup EXIT
git clone --branch main "$bundle" "$work/source"
source="$work/source"
sha="$(git -C "$source" rev-parse HEAD)"
release="$releases/$sha"
if [[ -e "$release" ]]; then
  echo "Release already exists: $release"
  exit 0
fi
mkdir -p "$releases"
(
  cd "$source"
  npm ci --offline --cache "$cache" --no-audit --no-fund
  npm run lint
  npm run build
  npm prune --omit=dev --offline --cache "$cache" --no-audit --no-fund
  test -f dist/server.js
  stage="$(mktemp -d "$releases/.stage.XXXXXX")"
  trap 'rm -rf -- "$stage"' EXIT
  cp -a dist node_modules package.json package-lock.json "$stage/"
  mv -T -- "$stage" "$release"
)
echo "Offline release built (not activated): $release"
