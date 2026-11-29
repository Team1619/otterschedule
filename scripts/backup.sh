#!/bin/sh
# Nightly database backup, run on the server next to compose.yaml. Writes a PostgreSQL custom-format dump (compressed)
# and keeps 14 days. Fails loudly: a non-zero exit and no new file if the dump fails.
# Run from cron (see the Deployment page in the wiki), e.g.:  30 2 * * *  /opt/otterschedule/scripts/backup.sh
set -eu
umask 077 # dumps hold names and emails: owner-only
cd "$(dirname "$0")/.."
COMPOSE_FILE="${COMPOSE_FILE:-compose.yaml}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/otterschedule}"
KEEP_DAYS="${KEEP_DAYS:-14}"
mkdir -p "$BACKUP_DIR"
file="$BACKUP_DIR/otterschedule-$(date +%Y-%m-%d-%H%M).dump"
tmp="$file.tmp"
trap 'rm -f "$tmp"' EXIT

# No pipe here on purpose: with `pg_dump | gzip` the script would not see pg_dump fail.
if ! docker compose -f "$COMPOSE_FILE" exec -T db pg_dump -U otterschedule -d otterschedule --format=custom --no-owner > "$tmp"; then
  echo "BACKUP FAILED: pg_dump did not succeed. No backup was written." >&2
  exit 1
fi
# A real dump starts with the PGDMP signature and lists the tables.
if [ "$(head -c 5 "$tmp")" != "PGDMP" ] || [ "$(wc -c < "$tmp")" -lt 10000 ]; then
  echo "BACKUP FAILED: the dump is empty or not a PostgreSQL dump. No backup was written." >&2
  exit 1
fi
mv "$tmp" "$file"
find "$BACKUP_DIR" -name 'otterschedule-*.dump' -mtime +"$KEEP_DAYS" -delete
echo "Backup written: $file ($(wc -c < "$file" | tr -d ' ') bytes)"
