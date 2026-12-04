# Acedra LMS — Security & Data Privacy Architecture

## 1. Threat Controls & OWASP Alignment

1. **HTTP Security Headers (`src/middleware.ts`)**: Applies `Content-Security-Policy`, `X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `X-DNS-Prefetch-Control: off`, and `Strict-Transport-Security` (when `req.nextUrl.protocol === 'https:'` or `x-forwarded-proto === 'https'`).
2. **Server-Side Authorization & Scoped RBAC**:
   - Every API route calls `requireAuth()` / `requirePermission(req, permissionKey, scope)` and `requireModuleEnabled()` for optional institutional modules.
   - `platform_super_admin` wildcard (`*`) is granted strictly when `tier === 'platform'`, `scopeType === 'platform'`, and `institutionId === null`. Reserved platform role keys, cross-tenant role inheritance, and cross-tenant role assignments are rejected.
   - `course` and `org_unit` scoped roles apply only when the matching `courseId` or `orgUnitId` scope is verified.
3. **Tenant & Single-Mode Isolation**:
   - Every tenant-owned query and foreign-key reference (enrollments, gradebook, scoped settings, question banks, attendance, announcements, discussions, certificate templates, custom profile fields, private files) is verified against the caller's `institutionId`.
   - In persisted `single` deployment mode, cross-tenant institution creation and `/platform` operator portals are disabled server-side.
4. **Password Policy, Cryptography & Secret Protection**:
   - Passwords validated by `validatePasswordStrength()` (min 8 chars, upper, lower, digit, special character); hashed with `crypto.scrypt` + 16-byte random salt and verified with `crypto.timingSafeEqual`.
   - In `NODE_ENV=production` runtime, `ACEDRA_ENCRYPTION_KEY` is required to be at least 32 characters and non-placeholder. `ACEDRA_EMAIL_WEBHOOK_SECRET` is required separately for bounce webhooks.
   - Integration & SMTP credentials (`email_configs`, `integrations`, `auth_providers`, `webhooks`) are encrypted at rest with **AES-256-GCM** and masked (`hasPassword` / `hasSecret`) in API responses.
5. **Session Rotation, MFA & CSRF Protection**:
   - Random 256-bit tokens stored as SHA-256 hashes in PostgreSQL `sessions`.
   - `HttpOnly`, `SameSite=Lax`, `Secure` (production default) cookies with old-session revocation on login.
   - Re-enrolling active TOTP MFA requires verifying the current 6-digit TOTP code.
   - Origin/Referer host validation on mutating requests (`verifyCsrf`).
6. **XSS, SVG, File Storage, CSV & SSRF Defense**:
   - HTML/SVG/CSS payloads are sanitized (`sanitizeHtml`, `sanitizeSvg`, `sanitizeCustomCss`); HTML reports and email template variables are HTML-escaped; CSV exports escape quotes and neutralize spreadsheet formula prefixes (`=`, `+`, `-`, `@`, `\t`, `\r`).
   - Uploaded `image/svg+xml`, XML, and HTML files are served with `Content-Disposition: attachment` and `Content-Security-Policy: sandbox`. Private files require uploader or admin ownership. `LocalStorageAdapter` validates keys with `path.relative`.
   - External URLs (SSO, LTI, webhooks, branding assets) block `javascript:`/`data:` schemes and private/loopback/link-local IP destinations (`validateSafeExternalUrl`).
7. **Plugin ZIP & Isolated VM Sandbox (`src/server/plugins/*`)**:
   - Enforces compressed/inflated size bounds (cumulative actual inflated byte tracking), entry limits, path-traversal/symlink/executable rejection, static JS scanning, explicit `pending_review` admin approval, and `node:vm` execution with `codeGeneration: { strings: false, wasm: false }`, execution timeouts, null-prototype frozen SDK wrappers, and zero access to `process`, `require`, or host DB/secrets. *(Because `node:vm` shares a V8 isolate, only administrator-reviewed plugins should be approved.)*
8. **Live Security Center (`/admin/security` & `GET /api/v1/security/assessment`)**: Reports evidence-backed live checks (database engine, encryption key status, MFA enrollment %, active sessions, pending plugin reviews, SMTP credential protection).
9. **Audited Institutional Portability**: `GET /api/v1/admin/export` generates sanitized tenant JSON exports (omitting `passwordHash` and encrypted secrets) and logs an immutable audit entry.
