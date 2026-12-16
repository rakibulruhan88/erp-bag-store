#!/usr/bin/env bash
# Backs up the database and the uploaded pictures and videos.
#
#   infra/production/scripts/backup.sh
#
# Run it every night from cron (see docs/DEPLOY.md). Each run makes a folder
# in BACKUP_DIR holding db.dump, media/ and SHA256SUMS, and deletes folders
# older than KEEP_DAYS. Copy BACKUP_DIR off the server as well: a backup on
# the same disk is lost with the disk.
#
# Linux only: media is copied from the volume's folder on this machine with
# rsync (Docker Desktop on a Mac keeps volumes inside its own VM).
#
# Space: the database dump is small and made whole every night. Pictures and
# videos are copied with hard links to the previous backup, so a file that
# was already backed up takes no new space; each night costs only the files
# uploaded that day. The run stops before writing anything when the disk has
# less than MIN_FREE_MB free (default 2048) beyond what the backup needs.
#
# Customers' phone numbers in the dump are encrypted with DATA_ENCRYPTION_KEY,
# and two-step secrets with MFA_ENCRYPTION_KEY. Keep a copy of .env somewhere
# safe apart from the backups, or they cannot be fully read back.
set -euo pipefail

here="$(cd "$(dirname "$0")/.." && pwd)"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/bag-erp}"
KEEP_DAYS="${KEEP_DAYS:-14}"
MIN_FREE_MB="${MIN_FREE_MB:-2048}"
compose=(docker compose -f "$here/docker-compose.yml")
if [[ -n "${COMPOSE_PROJECT_NAME:-}" ]]; then
  compose+=(-p "$COMPOSE_PROJECT_NAME")
fi
if [[ -n "${ENV_FILE:-}" ]]; then
  compose+=(--env-file "$ENV_FILE")
fi

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

# Where the media volume lives on this machine.
api_container="$("${compose[@]}" ps -q api)"
[[ -n "$api_container" ]] || { echo "The api container is not running." >&2; exit 1; }
media_source="$(docker inspect "$api_container" \
  --format '{{range .Mounts}}{{if eq .Destination "/data/media"}}{{.Source}}{{end}}{{end}}')"
[[ -d "$media_source" ]] || { echo "Cannot find the media volume." >&2; exit 1; }

# The newest finished backup with a media/ folder: unchanged files link to it.
previous="$(find "$BACKUP_DIR" -mindepth 2 -maxdepth 2 -type d -name media \
  ! -path '*.partial/*' | sort | tail -n 1)"

# Room check: the dump is about a tenth of the database; new media is what
# is not in the previous backup yet. Counted generously.
db_bytes="$("${compose[@]}" exec -T db psql -U postgres -At -d bagerp \
  -c 'SELECT pg_database_size(current_database())')"
if [[ -n "$previous" ]]; then
  probe="$(mktemp -d)"
  new_media_kb="$(rsync -a --dry-run --stats --link-dest="$previous" "$media_source/" "$probe/" \
    | awk -F': ' '/Total transferred file size/ {gsub(/[^0-9]/, "", $2); print int($2 / 1024)}')"
  rmdir "$probe"
else
  new_media_kb="$(du -sk "$media_source" | cut -f1)"
fi
need_mb=$(((db_bytes / 1024 / 1024 / 2) + (${new_media_kb:-0} / 1024) + MIN_FREE_MB))
free_mb="$(df -Pm "$BACKUP_DIR" | awk 'NR == 2 {print $4}')"
if ((free_mb < need_mb)); then
  echo "Not enough disk: ${free_mb} MB free, ${need_mb} MB wanted. Nothing written." >&2
  exit 1
fi

stamp="$(date +%Y-%m-%d_%H%M%S)"
target="$BACKUP_DIR/$stamp"
partial="$target.partial"
mkdir -p "$partial"
chmod 700 "$partial"
trap 'rm -rf "$partial"' ERR

# A consistent snapshot of the whole database, the job queue included.
"${compose[@]}" exec -T db pg_dump -U postgres -d bagerp --format=custom --compress=6 \
  > "$partial/db.dump"

link=()
if [[ -n "$previous" ]]; then
  link=(--link-dest="$previous")
fi
rsync -a "${link[@]}" "$media_source/" "$partial/media/"

(cd "$partial" && find db.dump media -type f -print0 | sort -z \
  | xargs -0 sha256sum > SHA256SUMS)
mv "$partial" "$target"
trap - ERR

find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d -mtime "+$KEEP_DAYS" -exec rm -rf {} +
echo "Backup written to $target: database $(du -sh "$target/db.dump" | cut -f1)," \
  "new media $((${new_media_kb:-0} / 1024)) MB; all backups $(du -sh "$BACKUP_DIR" | cut -f1)," \
  "$(df -h "$BACKUP_DIR" | awk 'NR == 2 {print $4}') free."
