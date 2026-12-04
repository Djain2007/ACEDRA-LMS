# Installing Acedra LMS on Windows (10 & 11)

This guide uses standard **Windows PowerShell** on Windows 10 and Windows 11. Git Bash and WSL are **not** required.

---

## 1. Prerequisites

| Requirement | Recommended Version | Purpose |
| :--- | :--- | :--- |
| **Operating System** | Windows 10 (64-bit) or Windows 11 | Host OS |
| **Node.js** | 22 LTS (minimum `>=20.11.0`) | Application runtime |
| **npm** | 10+ (bundled with Node.js 22) | Dependency management |
| **Git** | Latest Git for Windows | Cloning and updates |
| **PostgreSQL** | 16+ (optional for dev, **required for production**) | Relational database |
| **Memory** | 4 GB RAM minimum (8 GB recommended for builds) | Next.js build & runtime |

---

## 2. Install Required Tools

### Install Node.js 22 LTS
Using `winget` in PowerShell:
```powershell
winget install OpenJS.NodeJS.LTS
```
Or download the official Windows Installer (`.msi`) from [nodejs.org](https://nodejs.org/).

Restart PowerShell and verify:
```powershell
node -v
npm.cmd -v
```

> **Note on PowerShell Execution Policy:** If running `npm` fails with `npm.ps1 cannot be loaded because running scripts is disabled on this system`, either use `npm.cmd` and `npx.cmd` instead of `npm` and `npx`, or allow local user scripts once:
> ```powershell
> Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned
> ```

### Install Git for Windows
```powershell
winget install Git.Git
```
Restart PowerShell and verify:
```powershell
git --version
```

### Install PostgreSQL 16 (Required for Production)
For local evaluation and development, Acedra can run zero-config with embedded **PGlite** (`pglite://./.data/pglite`). For production deployments on Windows, install PostgreSQL 16+:
```powershell
winget install PostgreSQL.PostgreSQL.16
```
After installation, create a database and role in `psql` (or pgAdmin):
```sql
CREATE USER acedra WITH PASSWORD 'your_strong_password_here';
CREATE DATABASE acedra OWNER acedra;
```

---

## 3. Download and Install Acedra LMS

```powershell
git clone <YOUR_REPOSITORY_URL> acedra-lms
cd acedra-lms
npm.cmd ci
```

---

## 4. Configure Environment Variables

Copy `.env.example` to `.env`:
```powershell
Copy-Item .env.example .env
```

Generate a strong 32-byte encryption key and webhook secret in PowerShell:
```powershell
[Convert]::ToHexString((1..32 | ForEach-Object { Get-Random -Maximum 256 }) -as [byte[]]).ToLower()
```
*(Or using Node.js: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`)*

Edit `.env` in your editor:
- For **local development** (embedded PGlite):
  ```ini
  NODE_ENV=development
  ACEDRA_MODE=single
  ACEDRA_APP_URL=http://localhost:3000
  DATABASE_URL=pglite://./.data/pglite
  ACEDRA_ENCRYPTION_KEY=<generated-64-char-hex-secret>
  ACEDRA_EMAIL_WEBHOOK_SECRET=<generated-webhook-secret>
  ```
- For **production** (PostgreSQL required):
  ```ini
  NODE_ENV=production
  ACEDRA_MODE=single
  ACEDRA_APP_URL=https://learn.your-organization.org
  DATABASE_URL=postgres://acedra:your_strong_password_here@localhost:5432/acedra
  ACEDRA_ENCRYPTION_KEY=<generated-64-char-hex-secret>
  ACEDRA_EMAIL_WEBHOOK_SECRET=<generated-webhook-secret>
  ```

---

## 5. Run Database Migrations

```powershell
npm.cmd run db:migrate
```
Expected output: `Migrations applied: 0001_initial_schema.sql, 0002_phase2_production_hardening.sql` (or `already up to date`).

---

## 6. Start Acedra & Complete First-Time Setup

### Development Startup
```powershell
npm.cmd run dev
```

### Production Build & Startup
```powershell
npm.cmd run build
npm.cmd run start
```
> Note: When testing `NODE_ENV=production` locally over plain `http://localhost:3000` (without HTTPS), temporarily set `ACEDRA_COOKIE_SECURE=false` in `.env`. Always keep `ACEDRA_COOKIE_SECURE=true` behind HTTPS in real production.

Open **`http://localhost:3000/setup`** in your browser and complete the 7-step setup wizard to configure your organization, create your administrator account, select modules, customize branding, and optionally configure SMTP.

---

## 7. Backups & Restore on Windows

Create a backup:
```powershell
.\scripts\backup.ps1
```
Restore from a backup:
```powershell
.\scripts\restore.ps1 -DumpFile .\backups\acedra-db-YYYYMMDDTHHMMSSZ.dump
```
*(For PGlite ZIP backups, pass `-DumpFile .\backups\acedra-pglite-YYYYMMDDTHHMMSSZ.zip`.)*

---

## 8. Troubleshooting

- **`npm.ps1 cannot be loaded`**: Use `npm.cmd` and `npx.cmd`, or run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`.
- **Port 3000 already in use**: Start on another port with `$env:PORT = "3005"; npm.cmd run start`.
- **Production refuses to start without `DATABASE_URL` or `ACEDRA_ENCRYPTION_KEY`**: Set a PostgreSQL `DATABASE_URL` and a 32+ character `ACEDRA_ENCRYPTION_KEY` in `.env` (or pass `ACEDRA_ALLOW_PGLITE_IN_PROD=true` only for single-node evaluation).
- **Clean local dev reset**: Run `npm.cmd run db:clean-dev -- --confirm` to back up `./.data/pglite` and re-initialize an empty database.
