#!/usr/bin/env bash
set -euo pipefail

case "${PGHOST:-}" in
  127.0.0.1|localhost|::1) ;;
  *) echo "Refusing backup: PGHOST must point to the local Dokan PostgreSQL." >&2; exit 2 ;;
esac
: "${PGDATABASE:?Set PGDATABASE}"
: "${BACKUP_DIR:?Set BACKUP_DIR to a separate local disk or protected directory}"
: "${MEDIA_ROOT:=/var/lib/dokan}"
[[ "$BACKUP_DIR" = /* ]] || { echo "BACKUP_DIR must be absolute." >&2; exit 2; }
install -d -m 0700 "$BACKUP_DIR"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
tmp="$(mktemp -d "$BACKUP_DIR/.dokan-backup.XXXXXX")"
cleanup(){ [[ -z "${tmp:-}" ]] || rm -rf -- "$tmp"; }
trap cleanup EXIT

pg_dump --format=custom --no-owner --no-acl --file "$tmp/database.dump"
tar -C "$MEDIA_ROOT" -czf "$tmp/media.tar.gz" product-images store-media
(
  cd "$tmp"
  sha256sum database.dump media.tar.gz > SHA256SUMS
)
chmod 0600 "$tmp"/*
dest="$BACKUP_DIR/dokan-$stamp"
[[ ! -e "$dest" ]] || { echo "Backup path already exists: $dest" >&2; exit 1; }
mv -- "$tmp" "$dest"
tmp=""
trap - EXIT
printf 'Backup saved: %s\n' "$dest"
