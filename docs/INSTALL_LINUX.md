# Installing Acedra LMS on Linux (Ubuntu, Debian & Other Distributions)

This guide covers installing Acedra LMS on **Ubuntu 22.04/24.04 LTS** and **Debian 12**, with notes for Fedora/RHEL/Rocky and Arch Linux.

---

## 1. Prerequisites

| Requirement | Recommended Version | Notes |
| :--- | :--- | :--- |
| **OS** | Ubuntu 22.04+ / Debian 12+ | Also works on Fedora 39+, RHEL 9+, Arch |
| **Node.js** | 22 LTS (minimum `>=20.11.0`) | Matches `.nvmrc` |
| **npm** | 10+ | Bundled with Node.js |
| **PostgreSQL** | 16+ | Required for production |
| **Git** | 2.30+ | Repository checkout |
| **Memory** | 2 GB minimum (4 GB recommended for `next build`) | Add swap on small VPS instances |

---

## 2. Install System Dependencies

### Ubuntu / Debian
```bash
sudo apt-get update
sudo apt-get install -y curl git ca-certificates gnupg build-essential

# Install Node.js 22 LTS via NodeSource
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs

# Install PostgreSQL 16 (recommended for production)
sudo apt-get install -y postgresql postgresql-contrib
```

### Fedora / RHEL / Rocky Linux
```bash
sudo dnf install -y git curl gcc-c++ make postgresql-server postgresql-contrib
curl -fsSL https://rpm.nodesource.com/setup_22.x | sudo bash -
sudo dnf install -y nodejs
sudo postgresql-setup --initdb
sudo systemctl enable --now postgresql
```

### Arch Linux
```bash
sudo pacman -Syu --needed git nodejs npm postgresql base-devel
sudo -iu postgres initdb -D /var/lib/postgres/data
sudo systemctl enable --now postgresql
```

Verify tool versions:
```bash
node -v
npm -v
git --version
```

---

## 3. Provision PostgreSQL Database (Production)

```bash
sudo -u postgres psql -c "CREATE USER acedra WITH PASSWORD 'replace_with_strong_password';"
sudo -u postgres psql -c "CREATE DATABASE acedra OWNER acedra;"
```

---

## 4. Clone & Install Acedra LMS

```bash
git clone <YOUR_REPOSITORY_URL> acedra-lms
cd acedra-lms
npm ci
```

---

## 5. Configure Environment Variables

```bash
cp .env.example .env
```

Generate strong secrets:
```bash
node -e "console.log('ACEDRA_ENCRYPTION_KEY=' + require('crypto').randomBytes(32).toString('hex'))"
node -e "console.log('ACEDRA_EMAIL_WEBHOOK_SECRET=' + require('crypto').randomBytes(24).toString('hex'))"
```

Edit `.env` for production:
```ini
NODE_ENV=production
ACEDRA_MODE=single
ACEDRA_APP_URL=https://learn.your-organization.org
DATABASE_URL=postgres://acedra:replace_with_strong_password@127.0.0.1:5432/acedra
ACEDRA_ENCRYPTION_KEY=<generated-64-char-hex-secret>
ACEDRA_EMAIL_WEBHOOK_SECRET=<generated-webhook-secret>
ACEDRA_STORAGE_DRIVER=local
ACEDRA_STORAGE_LOCAL_PATH=/var/lib/acedra/uploads
```

For quick local development using embedded PGlite instead of PostgreSQL, keep `NODE_ENV=development` and `DATABASE_URL=pglite://./.data/pglite`.

---

## 6. Run Migrations, Build & Start

```bash
npm run db:migrate
npm run build
npm run start
```

Open `https://your-domain/setup` (or `http://localhost:3000/setup` in local dev) to complete the 7-step setup wizard.

---

## 7. Run as a `systemd` Service & Reverse Proxy

Create `/etc/systemd/system/acedra.service`:
```ini
[Unit]
Description=Acedra LMS
After=network.target postgresql.service

[Service]
Type=simple
User=acedra
WorkingDirectory=/opt/acedra-lms
EnvironmentFile=/opt/acedra-lms/.env
ExecStart=/usr/bin/npm run start
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
```

Enable and start:
```bash
sudo systemctl daemon-reload
sudo systemctl enable --now acedra
sudo journalctl -u acedra -f
```

Place **Nginx** or **Caddy** in front of port `3000` with TLS certificates (Let's Encrypt) and forward `Host`, `X-Forwarded-Host`, `X-Forwarded-For`, and `X-Forwarded-Proto`.

---

## 8. Troubleshooting

- **`next build` killed on low-memory VPS (`SIGKILL`)**: Ensure at least 2–4 GB RAM + swap (`fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile`).
- **PostgreSQL `peer` authentication failure**: Use `127.0.0.1` (`postgres://acedra:...@127.0.0.1:5432/acedra`) instead of Unix socket peer auth, or configure `scram-sha-256` in `pg_hba.conf`.
- **Login cookie not persisted over HTTP**: In `NODE_ENV=production`, session cookies require HTTPS (`Secure` flag). Use HTTPS via Caddy/Nginx, or set `ACEDRA_COOKIE_SECURE=false` strictly for local HTTP testing.
