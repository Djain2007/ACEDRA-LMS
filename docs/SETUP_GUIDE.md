# Acedra LMS — Setup & Deployment Modes Guide

Acedra supports two deployment models selected during `/setup` and persisted in `installation_config` so runtime behavior remains consistent across restarts.

---

## 1. Single Organization vs. Multi-Organization

| Aspect | Option A — Single Organization | Option B — Multi-Organization Platform |
| :--- | :--- | :--- |
| **Target Use Case** | University, college, school, coaching institute, company, or independent academy | Operator hosting multiple independent organizations |
| **Platform Console (`/platform`)** | Disabled and hidden | Enabled for `platform_super_admin` / `platform_admin` |
| **Creating Additional Tenants** | Blocked (`403 Forbidden`) | Allowed via `/platform` or `POST /api/v1/institutions` |
| **Tenant Resolution** | Automatically bound to `primary_institution_id` | Resolved by custom domain, subdomain slug, or validated `x-acedra-institution` header |
| **Cross-Tenant Headers** | Ignored in single mode | Strictly verified against session permissions |

---

## 2. The 7-Step Clean Installation Wizard (`/setup`)

When starting with an uninitialized database (`institutions` count = 0), Acedra presents `/setup` and locks setup automatically on both the server-rendered page and API (`409 Conflict`) once completed:

1. **Deployment Architecture**: Choose Single Organization or Multi-Organization Platform.
2. **Organization Identity & Localization**: Organization name, short name, legal name, URL slug, organization type (university, college, school, coaching institute, corporate training, professional training provider, or independent organization), structure template, country, timezone, locale, currency, date format, website, official email, and contact info.
3. **Administrator Account**: Creates the primary `institution_owner` account with strong password enforcement (minimum 8 chars, uppercase, lowercase, number, and special character).
4. **Feature & Module Selection**: Select a preset (`Basic LMS`, `University`, `School`, `Corporate Training`, `Full LMS`) or toggle individual modules across 9 categories with automatic dependency handling.
5. **Branding & Appearance**: Customize brand palette colors, typography, logo URLs, favicon URL, homepage headline/subtitle, and login copy with a live preview.
6. **Email & SMTP Configuration (Optional)**: Configure outbound SMTP relay host/port/TLS/auth and run an inline connection handshake test, or defer to configure later in **Admin → Settings → Email**.
7. **Review & Launch**: Confirms the configuration summary and initializes a completely clean, demo-free organization.

Non-sensitive wizard draft fields are preserved locally in browser storage if refreshed mid-setup (passwords and SMTP credentials are never saved to `localStorage`).

---

## 3. Production Database Guard

When `NODE_ENV=production`:
- `DATABASE_URL` must point to PostgreSQL (`postgres://...` or `postgresql://...`).
- Acedra refuses silent fallback to embedded PGlite unless `ACEDRA_ALLOW_PGLITE_IN_PROD=true` is explicitly set (useful only for isolated evaluation previews).

---

## 4. Development-Only Demo Seeding & Safe Cleanup

Fresh installations and Docker deployments **never** run `db:seed` automatically. For local UI exploration in non-production environments only (`NODE_ENV !== 'production'`):

- **Seed optional development sample data**:
  ```bash
  npm run db:seed -- --confirm-dev
  ```
- **Inspect or safely remove demo data (with automatic local PGlite backup)**:
  ```bash
  npm run db:reset-demo            # Dry-run inspection
  npm run db:reset-demo -- --confirm
  ```
- **Reset local PGlite to a completely empty migrated database**:
  ```bash
  npm run db:clean-dev -- --confirm
  ```

Both `db:reset-demo` and **Admin → System Settings → Reset Demo Data** remove **only** explicitly demo-tagged institutions or exact legacy demo fingerprints, preserving any real administrator-created organization data.
