#!/usr/bin/env bash
set -euo pipefail

BACKUP_DIR="${1:-./backups}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$BACKUP_DIR"

if [[ -n "${DATABASE_URL:-}" && "$DATABASE_URL" == postgres* ]]; then
  echo "Backing up PostgreSQL database..."
  pg_dump "$DATABASE_URL" -Fc -f "$BACKUP_DIR/acedra-db-$TIMESTAMP.dump"
elif [[ -d "./.data/pglite" ]]; then
  echo "Backing up local PGlite data directory..."
  tar -czf "$BACKUP_DIR/acedra-pglite-$TIMESTAMP.tar.gz" -C ./.data pglite
else
  echo "Warning: No PostgreSQL DATABASE_URL or ./.data/pglite directory found to back up."
fi

if [[ -d "./.data/uploads" ]]; then
  echo "Backing up local uploaded assets..."
  tar -czf "$BACKUP_DIR/acedra-uploads-$TIMESTAMP.tar.gz" -C ./.data uploads
fi

echo "Backup completed in $BACKUP_DIR ($TIMESTAMP)"
