#!/usr/bin/env bash
# Backs up the database and the uploaded pictures and videos.
#
#   infra/production/scripts/backup.sh
#
# Run it every night from cron (see docs/DEPLOY.md). Each run makes a folder
# in BACKUP_DIR holding db.dump, media.tar.gz and SHA256SUMS, and deletes
# folders older than KEEP_DAYS. Copy BACKUP_DIR off the server as well: a
# backup on the same disk is lost with the disk.
#
# Customers' phone numbers in the dump are encrypted with DATA_ENCRYPTION_KEY,
# and two-step secrets with MFA_ENCRYPTION_KEY. Keep a copy of .env somewhere
# safe apart from the backups, or they cannot be fully read back.
set -euo pipefail

here="$(cd "$(dirname "$0")/.." && pwd)"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/bag-erp}"
KEEP_DAYS="${KEEP_DAYS:-14}"
compose=(docker compose -f "$here/docker-compose.yml")
if [[ -n "${COMPOSE_PROJECT_NAME:-}" ]]; then
  compose+=(-p "$COMPOSE_PROJECT_NAME")
fi
if [[ -n "${ENV_FILE:-}" ]]; then
  compose+=(--env-file "$ENV_FILE")
fi

stamp="$(date +%Y-%m-%d_%H%M%S)"
target="$BACKUP_DIR/$stamp"
partial="$target.partial"
mkdir -p "$partial"
chmod 700 "$BACKUP_DIR" "$partial"
trap 'rm -rf "$partial"' ERR

# A consistent snapshot of the whole database, the job queue included.
"${compose[@]}" exec -T db pg_dump -U postgres -d bagerp --format=custom --compress=6 \
  > "$partial/db.dump"
"${compose[@]}" exec -T api tar -C /data/media -czf - . > "$partial/media.tar.gz"

(cd "$partial" && sha256sum db.dump media.tar.gz > SHA256SUMS 2>/dev/null \
  || shasum -a 256 db.dump media.tar.gz > SHA256SUMS)
mv "$partial" "$target"
trap - ERR

find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d -mtime "+$KEEP_DAYS" -exec rm -rf {} +
echo "Backup written to $target ($(du -sh "$target" | cut -f1))"
