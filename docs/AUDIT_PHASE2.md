# Acedra LMS — Production Hardening & Release Audit

**Audit Date:** 2026-12-04  
**Release Target:** `v1.0.0-rc.1`

---

## 1. Completed Architecture & Release Hardening Summary

| Area | Baseline Gap | Resolution Implemented | Verification |
| :--- | :--- | :--- | :--- |
| **Installation Wizard** | Single-form `/setup`; pre-seeded local dev DB contained legacy demo records | Built multi-step clean-only `/setup` wizard with server-side initialization lock, `installation_config` persistence, and safe backed-up `reset-demo` / `clean-dev` tooling | `tests/setup-wizard.test.ts` & `scripts/e2e-clean-install.mjs` |
| **Single vs. Multi Mode** | Only read env var; `single` mode allowed extra tenants and didn't guard PGlite in production | Persisted `deployment_mode` in `installation_config`; enforced single-mode limits; blocked silent PGlite fallback in production | `tests/setup-wizard.test.ts` & `tests/release-security-isolation.test.ts` |
| **Institutional Modules** | No modular gating or dependency graph | Implemented `institution_modules` + dependency validation (`src/server/modules/registry.ts`) and dynamic `AppShell` nav filtering | `tests/setup-wizard.test.ts` |
| **SMTP & Email System** | Basic `integrations` lookup without policies, templates, or logs | Built encrypted `email_configs`, 32 policies, templates, delivery queue/logs, inline verify, and dedicated bounce webhook auth | `tests/email-system.test.ts` |
| **Plugins & SDK** | Built-in catalog only | Pure-JS ZIP validator (cumulative inflated byte guard, traversal/symlink/static scan), `pending_review` approval, `node:vm` sandbox with null-prototype SDK, example plugins | `tests/plugins-ecosystem.test.ts` |
| **Certificates & PDF** | Basic template & verification | 6-tab Studio, issuance rules (course-scoped attendance), pure-JS `%PDF-1.4` engine, reissue/revoke, audit logs | `tests/certificates-v2.test.ts` |
| **RBAC & Isolation** | Course/org-unit scope leakage, unchecked cross-tenant FKs, reserved key risk | Restricted `*` to genuine platform roles, tightened scoped permissions, closed cross-tenant IDORs on enrollments, gradebook, settings, files, plugins, attendance, and question banks | `tests/rbac.test.ts`, `tests/tenancy.test.ts`, `tests/release-security-isolation.test.ts` |
| **Security & Exports** | Unescaped HTML report, inline SVG risk, dev key fallback in prod | HTML-escaped reports, formula-neutralized CSVs, attachment/sandbox CSP for SVG/XML, strict production secret validation, CSRF & HSTS hardening | `tests/security-hardening.test.ts`, `tests/release-security-isolation.test.ts` |
| **Cross-Platform & CI** | Missing Windows restore script, lint scanned `.next/`, no CI workflows | Added `.nvmrc`, `.node-version`, `restore.ps1`, `clean-dev.mjs`, `migrate-standalone.mjs`, `verify-release.mjs`, OS install guides, and 3-OS + PostgreSQL CI workflows | `npm run lint`, `typecheck`, `test`, `verify:release`, `build`, `e2e-clean-install.mjs` |
