#!/usr/bin/env bash
# Puts a backup made by backup.sh back, replacing everything now in the
# database and the media folder.
#
#   infra/production/scripts/restore.sh /var/backups/bag-erp/2026-12-13_020000
#
# The server's .env must hold the same MFA_ENCRYPTION_KEY and
# DATA_ENCRYPTION_KEY as when the backup was made.
set -euo pipefail

source_dir="${1:?Give the backup folder to restore}"
here="$(cd "$(dirname "$0")/.." && pwd)"
compose=(docker compose -f "$here/docker-compose.yml")
if [[ -n "${COMPOSE_PROJECT_NAME:-}" ]]; then
  compose+=(-p "$COMPOSE_PROJECT_NAME")
fi
if [[ -n "${ENV_FILE:-}" ]]; then
  compose+=(--env-file "$ENV_FILE")
fi

for file in db.dump SHA256SUMS; do
  [[ -f "$source_dir/$file" ]] || { echo "Missing $source_dir/$file" >&2; exit 1; }
done
# Backups hold media/ (a folder); older ones hold media.tar.gz.
if [[ -d "$source_dir/media" ]]; then
  media_format=folder
elif [[ -f "$source_dir/media.tar.gz" ]]; then
  media_format=archive
else
  echo "Missing $source_dir/media" >&2
  exit 1
fi
(cd "$source_dir" && { sha256sum -c SHA256SUMS 2>/dev/null || shasum -a 256 -c SHA256SUMS; })

if [[ "${RESTORE_CONFIRM:-}" != "yes" ]]; then
  echo "This replaces ALL current data with the backup in $source_dir."
  read -r -p "Type RESTORE to go on: " answer
  [[ "$answer" == "RESTORE" ]] || { echo "Stopped; nothing changed."; exit 1; }
fi

echo "Stopping the web app and the API..."
"${compose[@]}" stop web api

echo "Replacing the database..."
"${compose[@]}" exec -T db psql -U postgres -v ON_ERROR_STOP=1 -d postgres <<'SQL'
DROP DATABASE IF EXISTS bagerp WITH (FORCE);
CREATE DATABASE bagerp OWNER bagerp_owner;
SQL
"${compose[@]}" exec -T db psql -U postgres -v ON_ERROR_STOP=1 -d bagerp <<'SQL'
ALTER SCHEMA public OWNER TO bagerp_owner;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO bagerp_app;
GRANT CONNECT, CREATE ON DATABASE bagerp TO bagerp_app;
SQL
"${compose[@]}" exec -T db pg_restore -U postgres -d bagerp --exit-on-error --single-transaction \
  < "$source_dir/db.dump"

echo "Replacing pictures and videos..."
if [[ "$media_format" == folder ]]; then
  tar -C "$source_dir/media" -cf - . | "${compose[@]}" run --rm -T --no-deps --entrypoint sh api \
    -c 'find /data/media -mindepth 1 -delete && tar -C /data/media -xf -'
else
  "${compose[@]}" run --rm -T --no-deps --entrypoint sh api \
    -c 'find /data/media -mindepth 1 -delete && tar -C /data/media -xzf -' \
    < "$source_dir/media.tar.gz"
fi

echo "Starting the API and the web app..."
"${compose[@]}" up -d api web
echo "Restored from $source_dir."
