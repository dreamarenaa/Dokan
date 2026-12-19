#!/usr/bin/env bash
set -euo pipefail

case "${PGHOST:-}" in
  127.0.0.1|localhost|::1) ;;
  *) echo "Refusing backup: PGHOST must point to the local Dokan PostgreSQL." >&2; exit 2 ;;
esac
: "${PGDATABASE:?Set PGDATABASE}"
: "${BACKUP_DIR:?Set BACKUP_DIR to a separate local disk or protected directory}"
: "${BACKUP_KEY_FILE:?Set BACKUP_KEY_FILE to a protected file containing a random secret}"
: "${MEDIA_ROOT:=/var/lib/dokan}"
[[ "$BACKUP_DIR" = /* ]] || { echo "BACKUP_DIR must be absolute." >&2; exit 2; }
[[ -r "$BACKUP_KEY_FILE" ]] || { echo "BACKUP_KEY_FILE must be readable." >&2; exit 2; }
install -d -m 0700 "$BACKUP_DIR"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
tmp="$(mktemp -d "$BACKUP_DIR/.dokan-backup.XXXXXX")"
cleanup(){ [[ -z "${tmp:-}" ]] || rm -rf -- "$tmp"; }
trap cleanup EXIT

pg_dump --format=custom --no-owner --no-acl |
  openssl enc -aes-256-cbc -salt -pbkdf2 -iter 250000 -md sha256 -pass "file:$BACKUP_KEY_FILE" -out "$tmp/database.dump.enc"
tar -C "$MEDIA_ROOT" -czf - product-images store-media |
  openssl enc -aes-256-cbc -salt -pbkdf2 -iter 250000 -md sha256 -pass "file:$BACKUP_KEY_FILE" -out "$tmp/media.tar.gz.enc"
(
  cd "$tmp"
  sha256sum database.dump.enc media.tar.gz.enc > SHA256SUMS
)
chmod 0600 "$tmp"/*
dest="$BACKUP_DIR/dokan-$stamp"
[[ ! -e "$dest" ]] || { echo "Backup path already exists: $dest" >&2; exit 1; }
mv -- "$tmp" "$dest"
tmp=""
trap - EXIT
printf 'Encrypted backup saved: %s\n' "$dest"
