# Acedra LMS — Production Deployment Guide

## 1. Environment Variables

Copy `.env.example` to `.env` and configure all required secrets before starting production services:

| Variable | Description | Example / Requirement |
| :--- | :--- | :--- |
| `NODE_ENV` | Runtime mode | `production` |
| `ACEDRA_MODE` | Initial fallback mode (`single` or `multi`); persisted in `installation_config` at `/setup` | `single` |
| `ACEDRA_APP_URL` | Canonical public URL | `https://learn.your-organization.org` |
| `DATABASE_URL` | PostgreSQL 16+ connection URI (mandatory in production unless `ACEDRA_ALLOW_PGLITE_IN_PROD=true`) | `postgres://acedra:<PASSWORD>@postgres:5432/acedra` |
| `ACEDRA_ALLOW_PGLITE_IN_PROD` | Explicit override (`true`) allowing PGlite in production for isolated single-node evaluation only | `false` |
| `ACEDRA_ENCRYPTION_KEY` | Random 32+ char secret for AES-256-GCM credential encryption (startup rejects missing/placeholder values) | `openssl rand -hex 32` |
| `ACEDRA_EMAIL_WEBHOOK_SECRET` | Dedicated secret authenticating `POST /api/v1/email/webhooks` via `x-acedra-webhook-secret` | `openssl rand -hex 24` |
| `ACEDRA_COOKIE_SECURE` | Sets `Secure` attribute on session cookies (`true` by default in production; set `false` only for local HTTP tests) | `true` |
| `ACEDRA_STORAGE_DRIVER` | `local` or `s3` | `s3` |
| `ACEDRA_S3_ENDPOINT` | S3 / MinIO endpoint URL | `https://s3.your-provider.com` |
| `ACEDRA_S3_BUCKET` | Target bucket name | `acedra-uploads` |
| `ACEDRA_S3_ACCESS_KEY` | Object storage access key | — |
| `ACEDRA_S3_SECRET_KEY` | Object storage secret key | — |

---

## 2. Manual Production Initialization

1. Provision PostgreSQL 16+ and configure `.env` with `DATABASE_URL`, `ACEDRA_ENCRYPTION_KEY`, and `ACEDRA_EMAIL_WEBHOOK_SECRET`.
2. Install dependencies from the committed lockfile:
   ```bash
   npm ci
   ```
3. Run database migrations:
   ```bash
   npm run db:migrate
   ```
4. Build and start Acedra:
   ```bash
   npm run build
   npm run start
   ```
5. Open **`https://your-domain/setup`** and complete the 7-step setup wizard to initialize your organization and owner account.
6. Never run `npm run db:seed` in production (it unconditionally refuses to execute when `NODE_ENV=production`).

---

## 3. Docker Compose Deployment

`docker-compose.yml` provisions PostgreSQL 16, MinIO (S3-compatible object storage), and the Acedra standalone runner with health checks and named persistent volumes (`acedra_pgdata`, `acedra_minio`, `acedra_uploads`), and requires explicit secrets in `.env`:

```bash
cp .env.example .env
# Populate POSTGRES_PASSWORD, MINIO_ROOT_USER, MINIO_ROOT_PASSWORD,
# ACEDRA_ENCRYPTION_KEY, and ACEDRA_EMAIL_WEBHOOK_SECRET in .env
docker compose up -d --build
docker compose exec acedra node scripts/migrate-standalone.mjs
```

Health check endpoint: `GET /api/v1/health` (returns `{ status, version, mode, database, initialized, isDemoSeeded, timestamp }`).

---

## 4. Reverse Proxy & HTTPS

Run Acedra behind **Nginx**, **Caddy**, or a managed load balancer terminating TLS:

- Terminate TLS 1.2/1.3 at the proxy and proxy traffic to `http://127.0.0.1:3000`.
- Forward `Host`, `X-Forwarded-Host`, `X-Forwarded-For`, and `X-Forwarded-Proto: https` (Acedra's middleware emits `Strict-Transport-Security` when `X-Forwarded-Proto` is `https`).
- Increase reverse proxy `client_max_body_size` (e.g., `50m`) to match your configured `storage.max_upload_mb`.

---

## 5. Backup, Restore, Upgrades & Rollback

### Backups
- **Linux/macOS**:
  - Backup: `./scripts/backup.sh ./backups`
  - Restore: `./scripts/restore.sh ./backups/acedra-db-TIMESTAMP.dump ./backups/acedra-uploads-TIMESTAMP.tar.gz`
- **Windows PowerShell**:
  - Backup: `.\scripts\backup.ps1`
  - Restore: `.\scripts\restore.ps1 -DumpFile .\backups\acedra-db-YYYYMMDDTHHMMSSZ.dump`

### Upgrades & Rollback
1. Back up the PostgreSQL database and uploaded assets before upgrading.
2. Pull the target release tag, run `npm ci`, apply pending migrations (`npm run db:migrate`), rebuild (`npm run build`), and restart the service.
3. Verify `GET /api/v1/health` returns `200` with `"status": "healthy"`.
4. To roll back, restore the pre-upgrade database backup (if a migration ran), check out the previous tag, rebuild, and restart.
5. View logs via `journalctl -u acedra -f` (systemd) or `docker compose logs -f acedra` (Docker).
