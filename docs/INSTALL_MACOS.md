# Installing Acedra LMS on macOS (Apple Silicon & Intel)

This guide covers installing Acedra LMS on **macOS** for both **Apple Silicon (`arm64`)** and **Intel (`x86_64`)** hardware.

---

## 1. Prerequisites

| Requirement | Recommended Version | Notes |
| :--- | :--- | :--- |
| **macOS** | macOS 13 (Ventura) or newer | Apple Silicon (`arm64`) or Intel (`x86_64`) |
| **Xcode Command Line Tools** | Latest | `xcode-select --install` |
| **Homebrew** | Latest | Package manager |
| **Node.js** | 22 LTS (minimum `>=20.11.0`) | Matches `.nvmrc` |
| **PostgreSQL** | 16+ | Optional for dev; required for production |

---

## 2. Install Prerequisites via Homebrew

Install Xcode Command Line Tools and Homebrew (if not already installed):
```bash
xcode-select --install
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
```

> **Apple Silicon vs Intel PATH:** On Apple Silicon, Homebrew installs into `/opt/homebrew/bin`; on Intel Macs, it installs into `/usr/local/bin`. Ensure Homebrew's `bin` directory is loaded in `~/.zprofile`.

Install Git, Node.js 22 LTS, and PostgreSQL 16:
```bash
brew install git node@22 postgresql@16
brew link --overwrite node@22
brew services start postgresql@16
```

Verify architecture and versions:
```bash
uname -m          # arm64 (Apple Silicon) or x86_64 (Intel)
node -v           # v22.x.x
npm -v            # 10+
git --version
```

*(If you use `nvm` or `fnm`, simply run `nvm install && nvm use` inside the cloned repository to match `.nvmrc`.)*

---

## 3. Create PostgreSQL Database (Optional for Dev, Required for Prod)

```bash
psql postgres -c "CREATE USER acedra WITH PASSWORD 'replace_with_strong_password';"
psql postgres -c "CREATE DATABASE acedra OWNER acedra;"
```
*(For zero-config local development, you can skip PostgreSQL and use embedded PGlite `pglite://./.data/pglite`.)*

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

Generate a strong encryption key and webhook secret:
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Edit `.env`:
- **Local development (PGlite)**:
  ```ini
  NODE_ENV=development
  ACEDRA_MODE=single
  ACEDRA_APP_URL=http://localhost:3000
  DATABASE_URL=pglite://./.data/pglite
  ACEDRA_ENCRYPTION_KEY=<generated-64-char-hex-secret>
  ACEDRA_EMAIL_WEBHOOK_SECRET=<generated-webhook-secret>
  ```
- **Production / PostgreSQL**:
  ```ini
  NODE_ENV=production
  ACEDRA_MODE=single
  ACEDRA_APP_URL=https://learn.your-organization.org
  DATABASE_URL=postgres://acedra:replace_with_strong_password@127.0.0.1:5432/acedra
  ACEDRA_ENCRYPTION_KEY=<generated-64-char-hex-secret>
  ACEDRA_EMAIL_WEBHOOK_SECRET=<generated-webhook-secret>
  ```

---

## 6. Initialize Database & Run Acedra

```bash
npm run db:migrate
```

For development:
```bash
npm run dev
```

For production build verification:
```bash
npm run build
# If testing NODE_ENV=production locally over http://localhost:3000 without TLS:
# ACEDRA_COOKIE_SECURE=false npm run start
npm run start
```

Open **`http://localhost:3000/setup`** in your browser to configure your organization and initial administrator account.

---

## 7. Architecture Notes & Troubleshooting

- **Pure-JS & WASM Dependencies**: Acedra's embedded PGlite, PDF generator, ZIP validator, and TOTP cryptography run without native `node-gyp` C++ compilation, avoiding Apple Silicon vs Intel native addon mismatches.
- **`psql` command not found**: Add PostgreSQL 16 to your PATH:
  ```bash
  echo 'export PATH="$(brew --prefix postgresql@16)/bin:$PATH"' >> ~/.zshrc
  source ~/.zshrc
  ```
- **Clean local dev database reset**: Run `npm run db:clean-dev -- --confirm` to back up `./.data/pglite` and re-initialize an empty database.
