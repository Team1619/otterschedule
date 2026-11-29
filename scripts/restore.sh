#!/bin/sh
# Restores a backup made by backup.sh, replacing the current database. Stops the app first.
#   scripts/restore.sh /var/backups/otterschedule/otterschedule-2027-01-20-0230.dump
set -eu
cd "$(dirname "$0")/.."
COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.prod.yml}"
backup="${1:-}"
[ -f "$backup" ] || { echo "Usage: $0 <backup.dump>"; exit 1; }
[ "$(head -c 5 "$backup")" = "PGDMP" ] || { echo "Not a backup made by backup.sh: $backup"; exit 1; }
printf "This replaces the whole database with %s. Type RESTORE to continue: " "$backup"
read answer
[ "$answer" = "RESTORE" ] || { echo "Cancelled."; exit 1; }
dc() { docker compose -f "$COMPOSE_FILE" "$@"; }
dc stop app
dc exec -T db psql -U otterschedule -d postgres -v ON_ERROR_STOP=1 -q \
  -c "DROP DATABASE IF EXISTS otterschedule WITH (FORCE);" -c "CREATE DATABASE otterschedule OWNER otterschedule;"
dc exec -T db pg_restore -U otterschedule -d otterschedule --no-owner --exit-on-error < "$backup"
dc start app
echo "Restored from $backup."
