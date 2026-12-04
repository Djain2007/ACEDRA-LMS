# Acedra LMS — System Architecture Document

## 1. Architectural Style

Acedra is built as a **well-modularized full-stack monolith** using **Next.js (App Router)**, **React**, **TypeScript (strict mode)**, and **PostgreSQL**. Rather than introducing premature microservice overhead, domain boundaries are strictly enforced at the module layer (`src/server/*`) and exposed via a versioned REST API (`/api/v1/*`).

```
+-------------------------------------------------------------------+
|                        Client Layer (React)                       |
|  Public | Learner (/learn) | Instructor (/teach) | Admin | Platform|
|  Centralized Design Tokens (--acedra-*) + Accessible Primitives   |
+---------------------------------+---------------------------------+
                                  | HTTPS / JSON / FormData
+---------------------------------v---------------------------------+
|                 API & Server Action Boundary (/api/v1/*)          |
|  CSRF Origin Check | Rate Limiter | Zod Validation | Auth Session |
+---------------------------------+---------------------------------+
                                  |
+---------------------------------v---------------------------------+
|                 Authorization & Tenant Guard Layer                |
|  Tenancy Resolver (single | multi) + RBAC Engine (scope + roles)  |
+---------------------------------+---------------------------------+
                                  |
+---------------------------------v---------------------------------+
|                      Domain Services (src/server)                 |
|  Config Inheritance | Courses | Assessments | Gradebook | Events  |
|  Org Structure | Storage Adapter | Mailer | Job Queue | Standards |
|  Plugin Registry (Manifest-Driven, Zero Arbitrary Code Execution) |
+---------------------------------+---------------------------------+
                                  | Drizzle ORM (pg-core)
+---------------------------------v---------------------------------+
|                        PostgreSQL Database                        |
|   pg (Production PostgreSQL 16+)  |  PGlite (Zero-config Dev/Test)|
+-------------------------------------------------------------------+
```

---

## 2. Deployment & Tenancy Architecture

### Operating Modes (`ACEDRA_MODE` & `installation_config`)
During `/setup`, the chosen deployment mode is persisted in `installation_config.deployment_mode` (`ACEDRA_MODE` provides the initial pre-setup default):
1. **Model A — Single Organization (`single`)**:
   - One primary organization record owns the installation.
   - `/setup` guides initial administrator & organization creation on a fresh database.
   - Tenant resolution binds requests to `primary_institution_id` without tenant selectors or `/platform` access.
2. **Model B — Multi-Organization (`multi`)**:
   - Platform operators manage N independent organizations via `/platform/*`.
   - Tenant resolution determines `institutionId` via:
     1. Authenticated non-platform user's session `institution_id`,
     2. Verified custom domain (`institutions.custom_domain`) or subdomain (`institutions.slug`),
     3. Explicit `x-acedra-institution` header or `?institution=` query parameter (validated against user membership or platform-admin privileges).
   - **Strict Server-Side Isolation**: Every institution-scoped query filters explicitly by `institutionId`. An administrator or user in Organization A receives `403 Forbidden` if attempting to read, mutate, or reference resources belonging to Organization B.

---

## 3. Database Adapter & Migrations

- **ORM**: `drizzle-orm/pg-core` using real PostgreSQL types (`uuid`, `text`, `integer`, `boolean`, `timestamp`, `jsonb`, `numeric`).
- **Dual Driver Selection**:
  - Production / Docker: `DATABASE_URL=postgres://...` → uses `node-postgres` (`pg.Pool`).
  - Local Dev / Automated Tests: `DATABASE_URL=pglite://./.data/pglite` or `pglite://memory` → uses `@electric-sql/pglite` cached on `globalThis` to remain safe under Next.js HMR.
- **Versioned SQL Migrations**: Stored under `drizzle/*.sql`, executed inside transactions, and tracked in `_acedra_migrations`.

---

## 4. Configuration Inheritance Engine

Settings resolve across four ordered tiers:
1. `platform` (Global defaults from `setting_definitions` / platform overrides)
2. `institution` (Institution-level override in `institution_settings`)
3. `org_unit` (Department/Campus/Division override traversing ancestor chain)
4. `course` (Course-specific override)

Each tier may set `is_locked = true` when permitted by the setting definition (`allow_lock`), preventing lower tiers from overriding. The API returns full provenance:
```ts
{
  key: string;
  value: unknown;
  source: 'platform' | 'institution' | 'org_unit' | 'course';
  isOverridden: boolean;
  lockedByParent: boolean;
  inheritedValue: unknown;
}
```

---

## 5. Infrastructure Adapters

| Capability | Interface | Implementations |
| :--- | :--- | :--- |
| **Object Storage** | `StorageAdapter` (`put`, `get`, `delete`, `getSignedUrl`) | `LocalStorageAdapter` (dev/single-node `.data/uploads`), `S3StorageAdapter` (MinIO / AWS S3 via AWS SigV4) |
| **Email Delivery** | `EmailProvider` / `Dispatcher` | `resolveInstitutionSmtpConfig` (`nodemailer` with decrypted AES-256-GCM per-institution SMTP creds or Console capture), queued `email.deliver` jobs with retry/backoff and bounce webhooks |
| **Background Jobs** | `JobQueue` (`enqueue`, `processPending`) | PostgreSQL-backed `background_jobs` table with retry/backoff, status tracking, and admin inspection |
| **Plugin System** | `PackageValidator` + `VmSandboxRunner` | Pure-JS ZIP validator (bounds, traversal, symlink, static code scan), `pending_review` approval flow, and `node:vm` isolated hook execution (`acedra` SDK bridge) |
| **PDF Certificates** | `CertificatePdfGenerator` | Pure-JS vector `%PDF-1.4` engine with institutional branding colors, signatory/seal, SHA-256 verification matrix, and `certificate_issuance_rules` automation |

---

## 6. Security Architecture

- **Password Hashing**: `crypto.scrypt` with per-user 16-byte random salt and `crypto.timingSafeEqual`.
- **Sessions**: Cryptographically random 256-bit bearer tokens stored as SHA-256 digests in `sessions`, delivered via `HttpOnly`, `SameSite=Lax`, `Secure` (in production) cookies. Supports individual & bulk session revocation.
- **Secret Management**: Integration secrets (SMTP passwords, S3 secret keys, OIDC/SAML client secrets, webhook signing secrets) are encrypted at rest with **AES-256-GCM** using `ACEDRA_ENCRYPTION_KEY` and **never** returned in plaintext in API responses (masked as `••••••••` with `hasSecret: true`).
- **MFA**: RFC 6238 TOTP authenticator support with encrypted secret storage and backup recovery codes.
- **CSRF & Rate Limiting**: Origin/Referer validation on state-changing requests (`POST`, `PUT`, `PATCH`, `DELETE`) plus sliding-window rate limiting on login, registration, password reset, and API endpoints.
- **Custom CSS & Rich Text Safety**: CSS sanitization strips `@import`, `expression()`, `javascript:`, `behavior:`, and `<script>` tags; HTML outputs are sanitized/escaped.

---

## 7. Open Standards Interoperability Plan

| Standard | Version | Implementation Strategy | Notes |
| :--- | :--- | :--- | :--- |
| **OneRoster** | 1.2 | CSV bulk import/export (`orgs.csv`, `academicSessions.csv`, `courses.csv`, `classes.csv`, `users.csv`, `enrollments.csv`) | Mapped directly to `org_units`, `academic_terms`, `courses`, `users`, `enrollments` |
| **QTI** | 3.0 | XML assessment item & test bank importer/exporter for core question types | Stored in `question_banks` & `questions` |
| **Common Cartridge** | 1.4 | `imsmanifest.xml` course structure & resource export/import bundle | Preserves sections, lessons, links, and assessments |
| **LTI / Advantage** | 1.3 | Tool registration, RSA keypair JWKS endpoint, OIDC login initiation & signed JWT launch payload, AGS grade line-item hook | Strictly scopes launches to enrolled course & role |
| **SCORM** | 1.2 / 2004 | Client-side `API` / `API_1484_11` runtime bridge persisting `cmi.*` completion & score to `lesson_progress` | Runs inside sandboxed iframe |
| **Open Badges** | 3.0 | W3C Verifiable Credential-aligned JSON-LD serializer for awarded badges + public verification endpoint | Exportable from `/learn/certificates` |
| **Caliper** | 1.2 | Structured `learning_events` schema capturing actor, action, object, course, and institution context | Powers real analytics & future endpoint forwarding |

*Disclaimer: Acedra aligns with 1EdTech specifications in architecture and data format design; formal conformance or certification is not claimed until officially tested against 1EdTech certification suites.*
