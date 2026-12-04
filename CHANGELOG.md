# Changelog

All notable changes to Acedra LMS are documented in this file.

This project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0-rc.1] - 2026-12-04

### Added
- Dedicated cross-platform installation guides for Windows 10/11 ([docs/INSTALL_WINDOWS.md](docs/INSTALL_WINDOWS.md)), Linux ([docs/INSTALL_LINUX.md](docs/INSTALL_LINUX.md)), and macOS ([docs/INSTALL_MACOS.md](docs/INSTALL_MACOS.md)).
- Runtime version pinning (`.nvmrc`, `.node-version`, `package.json#engines`) targeting Node.js 22 LTS (`.engines` `>=20.11.0`) and npm 10+.
- Portable operational scripts: `scripts/restore.ps1` (Windows PowerShell restore), `scripts/clean-dev.mjs` (`npm run db:clean-dev`), `scripts/migrate-standalone.mjs` (zero-tsx production PostgreSQL migrator), `scripts/verify-release.mjs` (`npm run verify:release`), and `scripts/e2e-clean-install.mjs`.
- Real, rate-limited, CSRF-protected public inquiry endpoint (`POST /api/v1/contact`) wired to the `/contact` page.
- GitHub project governance, issue/PR templates, Dependabot configuration, and CI/CD workflows (`.github/workflows/ci.yml`, `security.yml`, `release.yml`).
- Release security & tenant-isolation test suite (`tests/release-security-isolation.test.ts`).

### Changed
- **Institution-Neutral Clean Installation**: `/setup` now initializes strictly clean organizations with zero demonstration institutions, zero demo users, and zero sample courses. Removed Step 7 sample data option from `/setup`, replaced all fictional preview names and university-only UI defaults with neutral text, and locked `/setup` server-side once initialized.
- **Safe Demo Seeding & Reset**: `npm run db:seed` is development-only (`--confirm-dev`) and unconditionally blocked in production. `npm run db:reset-demo` requires `--confirm`, creates an automatic timestamped backup under `backups/`, and uses multi-table composite fingerprinting to remove legacy demo records without affecting real institutional data.
- **Production Configuration & Docker**: `ACEDRA_ENCRYPTION_KEY` is strictly validated in production (rejects missing/short/placeholder values), `ACEDRA_EMAIL_WEBHOOK_SECRET` no longer falls back to the encryption key, `Dockerfile` bundles `scripts/migrate-standalone.mjs`, and `docker-compose.yml` requires explicit environment secrets instead of weak defaults.
- **Branding & Portal Routing**: `src/app/layout.tsx` dynamically generates page title and favicon metadata per organization, `ThemeProvider` and `/login` render configured login branding, `/admin/branding` exposes all branding fields, and authenticated public CTAs/portal layouts route to the user's authorized portal.

### Security
- Fixed RBAC privilege escalation vectors: `platform_super_admin` wildcard (`*`) now requires `tier === 'platform'`, `scopeType === 'platform'`, and `institutionId === null`; reserved platform role keys and cross-tenant role inheritance/assignments are rejected; `course` and `org_unit` scopes no longer leak institution-wide permissions.
- Fixed cross-tenant IDOR vulnerabilities across course enrollments, gradebook reads/writes, scoped settings overrides/clears, question banks, attendance sessions, announcements, discussions, certificate templates, custom profile fields, private file downloads, and plugin catalog overrides.
- Hardened file serving and exports: SVG uploads are sanitized and served with `Content-Disposition: attachment` and `Content-Security-Policy: sandbox`; HTML reports escape dynamic output; CSV exports escape quotes and neutralize spreadsheet formula prefixes; `POST /api/v1/users` omits `passwordHash`; `GET /api/v1/attendance` hides `qrToken` from non-managers; `POST /api/v1/auth/mfa` requires current TOTP verification before rotating active MFA; `LocalStorageAdapter.safeResolve` uses `path.relative`.
- Fixed PostgreSQL migration transaction atomicity in `src/server/db/migrate.ts` using a dedicated `PoolClient`.
