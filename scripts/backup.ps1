param(
  [string]$BackupDir = ".\backups"
)

$ErrorActionPreference = "Stop"
$timestamp = (Get-Date).ToUniversalTime().ToString("yyyyMMddTHHmmssZ")
New-Item -ItemType Directory -Force -Path $BackupDir | Out-Null

if ($env:DATABASE_URL -and $env:DATABASE_URL.StartsWith("postgres")) {
  Write-Output "Backing up PostgreSQL database via pg_dump..."
  & pg_dump $env:DATABASE_URL -Fc -f "$BackupDir\acedra-db-$timestamp.dump"
} elseif (Test-Path ".\.data\pglite") {
  Write-Output "Archiving local PGlite database..."
  Compress-Archive -Path ".\.data\pglite" -DestinationPath "$BackupDir\acedra-pglite-$timestamp.zip" -Force
}

if (Test-Path ".\.data\uploads") {
  Write-Output "Archiving local uploaded assets..."
  Compress-Archive -Path ".\.data\uploads" -DestinationPath "$BackupDir\acedra-uploads-$timestamp.zip" -Force
}

Write-Output "Backup complete in $BackupDir ($timestamp)"
