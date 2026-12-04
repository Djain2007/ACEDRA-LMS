# Release Notes — Acedra LMS `v1.0.0-rc.1`

**Release Date:** 2026-12-04  
**Release Status:** Release Candidate 1 (`1.0.0-rc.1`)

## Overview

`v1.0.0-rc.1` prepares Acedra LMS for public GitHub distribution as an institution-independent, self-hostable Learning Management System. Every fresh installation now starts completely neutral and clean, guided through a 7-step setup wizard at `/setup`.

## Highlights

- **Zero Demonstration Branding on Fresh Installs**: Removed all fictional university branding and sample accounts from default setup and UI previews. Development-only seeding (`npm run db:seed -- --confirm-dev`) is explicitly isolated and blocked in production.
- **Hardened First-Time Setup (`/setup`)**: Server-side lock prevents wizard flash once initialized, supports 7 organization types, 25+ timezones, branding preview, optional SMTP verification, and clean single- or multi-institution initialization.
- **Security & Multi-Tenant Isolation Hardening**: Closed RBAC privilege escalation paths, cross-tenant IDOR endpoints, SVG/HTML/CSV export injection vectors, secret fallback risks, and PostgreSQL pooled-transaction migration edge cases.
- **Cross-Platform Operations**: Added dedicated Windows, Linux, and macOS installation guides, `.nvmrc` / `.node-version`, `scripts/restore.ps1`, `scripts/clean-dev.mjs`, `scripts/migrate-standalone.mjs`, and `scripts/verify-release.mjs`.
- **CI/CD & Production Docker**: Added multi-OS GitHub Actions matrix (`ubuntu-latest`, `windows-latest`, `macos-latest`), PostgreSQL 16 service integration testing, CodeQL/audit security workflow, and hardened `docker-compose.yml` requiring explicit environment secrets.

## Upgrade & Verification Checklist

1. Ensure Node.js 22 LTS (or >= 20.11.0) and npm >= 10.0.0.
2. Copy `.env.example` to `.env` and configure strong `ACEDRA_ENCRYPTION_KEY` and `ACEDRA_EMAIL_WEBHOOK_SECRET` values.
3. Run `npm ci`, `npm run db:migrate`, `npm run build`, and `npm run start`.
4. Open `/setup` to initialize your organization.

## Known Limitations in `v1.0.0-rc.1`

- Repository `LICENSE` file requires project owner confirmation (see [docs/LICENSING.md](LICENSING.md)).
- External PostgreSQL, Docker, Linux, and macOS runtime verification are configured in GitHub Actions CI for execution when pushed to GitHub.
- Secondary enterprise connectors (OIDC SSO callback completion, LTI 1.3 launch flow, REST API key bearer middleware, and outbound webhook worker) remain on the [Roadmap](ROADMAP.md).
