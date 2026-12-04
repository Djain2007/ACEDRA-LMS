# Acedra LMS — Performance Optimization & Profiling Report

This document summarizes the architectural performance optimizations implemented in Phase 2 and the real timings measured in this repository environment.

---

## 1. Key Phase 2 Optimizations Implemented

1. **Bounded TTL In-Memory Caching (`src/server/cache/index.ts`)**:
   - Caches persisted `installation_config` (`15s` TTL), resolved `institutions` + `branding_configs` (`15s` TTL), `institution_modules` maps (`20s` TTL), and resolved RBAC role permission sets (`10s` TTL).
   - Automatic prefix invalidation on mutations (`invalidateInstallationCache`, `invalidateInstitutionCache`, `invalidateRbacCache`, `cacheInvalidatePrefix('modules:...')`).
2. **Elimination of N+1 Recursive RBAC Queries (`src/server/auth/rbac.ts`)**:
   - Replaced per-user recursive database roundtrips for role inheritance with batch loading of `roles` and `role_permissions` into an in-memory map (`resolveRolePermissionMap()`).
3. **API Pagination (`users`, `audit-logs`, `email/logs`)**:
   - Added `limit` and `offset` parameters and bounded query sizes with structured `pagination` metadata.
4. **Zero-Browser Binary PDF Rendering (`src/server/certificates/pdf-generator.ts`)**:
   - Generates official `%PDF-1.4` binary files natively in Node without launching headless Chromium/Puppeteer workers.

---

## 2. Measured Execution Timings (PGlite In-Memory Benchmark)

Measured on Windows using `npx tsx` with `DATABASE_URL=pglite://memory`:

| Operation | Measured Timing | Notes |
| :--- | :--- | :--- |
| Schema Migrations (`runMigrations()`, `0001` + `0002`) | `825 ms` | Cold in-memory database initialization |
| Full Clean Setup (`POST /api/v1/setup`) | `369 ms` | Provisions institution, 20 roles, 32 email policies, 32 templates, modules, owner user (`scrypt`), and session |
| Admin Dashboard API (`GET /api/v1/admin/dashboard`) — Cold | `22 ms` | First uncached tenant + RBAC + metrics query |
| Admin Dashboard API (`GET /api/v1/admin/dashboard`) — Warm Avg (5 runs) | `8.16 ms` | **~63% reduction** via TTL RBAC & tenant caches |
| Binary Certificate PDF (`generateCertificatePdf`) | `0.79 ms` | `7,899` bytes `%PDF-1.4` output with vector SHA-256 QR matrix |
| Plugin ZIP Validation (`validatePluginZip`) | `1.11 ms` | Pure-JS inflate + manifest Zod check + static AST/pattern scan |
| Plugin Sandbox Hook (`runPluginHookInSandbox`) | `0.88 ms` | Isolated `node:vm` script compilation & hook execution |

---

## 3. Production Build Metrics (`next build`)

Measured via `npm run build` (`Next.js 15.5.29`):

- **Compilation**: `5.9s`
- **Shared First Load JS**: `103 kB`
- **Edge Security Middleware (`src/middleware.ts`)**: `34.4 kB`
- **Representative Route Bundle Sizes**:
  - `/` (Home): `309 B` page (`119 kB` First Load JS)
  - `/setup` (8-Step Wizard): `10.9 kB` page (`172 kB` First Load JS)
  - `/admin`: `5.33 kB` page (`163 kB` First Load JS)
  - `/admin/settings/email`: `6.54 kB` page (`164 kB` First Load JS)
  - `/admin/certificates`: `7.35 kB` page (`165 kB` First Load JS)
  - `/admin/plugins`: `4.68 kB` page (`162 kB` First Load JS)
  - `/teach/courses/[courseId]/builder`: `20.8 kB` page (`179 kB` First Load JS)
