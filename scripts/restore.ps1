param(
  [Parameter(Mandatory = $true)]
  [string]$DumpFile,
  [string]$UploadsArchive = ""
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path $DumpFile)) {
  Write-Error "Backup file not found: $DumpFile"
  exit 1
}

if ($DumpFile.EndsWith(".dump")) {
  if (-not $env:DATABASE_URL) {
    Write-Error "DATABASE_URL must be set to restore a PostgreSQL .dump archive."
    exit 1
  }
  Write-Output "Restoring PostgreSQL dump into DATABASE_URL..."
  & pg_restore --clean --if-exists --dbname="$($env:DATABASE_URL)" "$DumpFile"
  if ($LASTEXITCODE -ne 0) {
    exit $LASTEXITCODE
  }
} elseif ($DumpFile.EndsWith(".zip")) {
  Write-Output "Restoring local PGlite data directory from ZIP archive..."
  New-Item -ItemType Directory -Force -Path ".\.data" | Out-Null
  Expand-Archive -Path $DumpFile -DestinationPath ".\.data" -Force
} else {
  Write-Error "Unsupported backup archive format: $DumpFile (expected .dump or .zip)"
  exit 1
}

if ($UploadsArchive -and (Test-Path $UploadsArchive)) {
  Write-Output "Restoring uploaded assets from ZIP archive..."
  New-Item -ItemType Directory -Force -Path ".\.data" | Out-Null
  Expand-Archive -Path $UploadsArchive -DestinationPath ".\.data" -Force
}

Write-Output "Restore completed."
