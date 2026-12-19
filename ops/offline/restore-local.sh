#!/usr/bin/env bash
set -euo pipefail

[[ "${RESTORE_CONFIRM:-}" == "EMPTY_LOCAL_DATABASE" ]] || { echo "Set RESTORE_CONFIRM=EMPTY_LOCAL_DATABASE to restore only into a new empty local database." >&2; exit 2; }
case "${PGHOST:-}" in
  127.0.0.1|localhost|::1) ;;
  *) echo "Refusing restore: PGHOST must be local." >&2; exit 2 ;;
esac
: "${PGDATABASE:?Set PGDATABASE to the new empty restore database}"
: "${BACKUP_PATH:?Set BACKUP_PATH to a backup directory}"
: "${BACKUP_KEY_FILE:?Set BACKUP_KEY_FILE to the protected backup key file}"
: "${RESTORE_MEDIA_ROOT:?Set RESTORE_MEDIA_ROOT to a new empty media directory}"
[[ -r "$BACKUP_KEY_FILE" ]] || { echo "BACKUP_KEY_FILE must be readable." >&2; exit 2; }
[[ -f "$BACKUP_PATH/database.dump.enc" && -f "$BACKUP_PATH/media.tar.gz.enc" && -f "$BACKUP_PATH/SHA256SUMS" ]] || { echo "Encrypted backup is incomplete." >&2; exit 1; }
(
  cd "$BACKUP_PATH"
  sha256sum -c SHA256SUMS
)
tables="$(psql -X -At -v ON_ERROR_STOP=1 -c "SELECT count(*) FROM pg_tables WHERE schemaname='public' AND tablename NOT LIKE 'pg_%' AND tablename NOT LIKE 'sql_%'")"
[[ "$tables" == "0" ]] || { echo "Target database is not empty; restore refused." >&2; exit 1; }
for dir in product-images store-media; do
  if [[ -e "$RESTORE_MEDIA_ROOT/$dir" ]] && find "$RESTORE_MEDIA_ROOT/$dir" -mindepth 1 -print -quit | grep -q .; then
    echo "Target media directory is not empty: $RESTORE_MEDIA_ROOT/$dir" >&2; exit 1
  fi
done
mkdir -p "$RESTORE_MEDIA_ROOT"
openssl enc -d -aes-256-cbc -pbkdf2 -iter 250000 -md sha256 -pass "file:$BACKUP_KEY_FILE" -in "$BACKUP_PATH/media.tar.gz.enc" |
  tar -C "$RESTORE_MEDIA_ROOT" --no-same-owner -xzf -
openssl enc -d -aes-256-cbc -pbkdf2 -iter 250000 -md sha256 -pass "file:$BACKUP_KEY_FILE" -in "$BACKUP_PATH/database.dump.enc" |
  pg_restore --exit-on-error --no-owner --no-acl --dbname="$PGDATABASE"
echo "Restore completed to the new local target. Source backup and source database were not modified."
