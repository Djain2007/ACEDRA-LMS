#!/usr/bin/env bash
set -euo pipefail

DUMP_FILE="${1:?Usage: restore.sh <db-dump-or-pglite-tar-or-zip> [uploads-archive]}"
UPLOADS_ARCHIVE="${2:-}"

if [[ ! -f "$DUMP_FILE" ]]; then
  echo "Error: Backup file not found: $DUMP_FILE" >&2
  exit 1
fi

if [[ "$DUMP_FILE" == *.dump ]]; then
  : "${DATABASE_URL:?DATABASE_URL must be set to restore a PostgreSQL dump}"
  echo "Restoring PostgreSQL dump into DATABASE_URL..."
  pg_restore --clean --if-exists --dbname="$DATABASE_URL" "$DUMP_FILE"
elif [[ "$DUMP_FILE" == *.tar.gz || "$DUMP_FILE" == *.tgz ]]; then
  echo "Restoring local PGlite data directory..."
  mkdir -p ./.data
  tar -xzf "$DUMP_FILE" -C ./.data
elif [[ "$DUMP_FILE" == *.zip ]]; then
  echo "Restoring local PGlite data directory from ZIP archive..."
  mkdir -p ./.data
  unzip -o "$DUMP_FILE" -d ./.data
else
  echo "Error: Unsupported archive format: $DUMP_FILE (expected .dump, .tar.gz, or .zip)" >&2
  exit 1
fi

if [[ -n "$UPLOADS_ARCHIVE" && -f "$UPLOADS_ARCHIVE" ]]; then
  echo "Restoring uploaded assets..."
  mkdir -p ./.data
  if [[ "$UPLOADS_ARCHIVE" == *.zip ]]; then
    unzip -o "$UPLOADS_ARCHIVE" -d ./.data
  else
    tar -xzf "$UPLOADS_ARCHIVE" -C ./.data
  fi
fi

echo "Restore completed."
