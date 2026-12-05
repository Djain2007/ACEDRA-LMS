# Acedra LMS

**Learning infrastructure, built for everyone.**

Acedra is a self-hostable, institution-independent Learning Management System built with Next.js (App Router), TypeScript, Tailwind CSS, Drizzle ORM, and PostgreSQL.

> **Release Candidate (`v1.0.0-rc.1`) — Clean-Install Ready:** Every fresh installation starts completely empty with zero fictional university identities, zero sample users, and zero pre-seeded courses. Organizations configure their own identity, administrator, modules, branding, and email settings through the `/setup` wizard.

---

## 1. What Acedra Is

Acedra provides a unified, self-hosted platform for course authoring, learner progression, assessments, weighted gradebooks, attendance tracking, credentialing, and institutional administration without requiring source-code customization.

---

## 2. Primary Features

- **Guided 7-Step Clean Setup (`/setup`)**: Configures single- or multi-organization mode (`installation_config`), organization identity & localization, primary owner account, optional modules, theme palette & logos, optional SMTP verification, and server-side setup locking once initialized.
- **Modular Feature Gating (`/admin/modules`)**: Toggleable institutional modules across 9 categories with dependency validation and presets.
- **Granular RBAC & Role Inheritance (`/admin/roles`, `/admin/users`)**: 20 default role templates across platform, institution, teaching, and learning tiers, custom role authoring, and tenant/course/org-unit scoped assignments.
- **Course Authoring Studio & Learner Player (`/teach`, `/learn`)**: Drag-and-drop curriculum builder, 15 activity/content types, distraction-free player with bookmarks/notes/progress tracking, and public or private course catalogs.
- **Assessments & Weighted Gradebook**: Assignments with rubrics, 11 quiz question formats (including manual essay grading and negative marking), weighted grade categories, override history, and CSV export.
- **Enterprise Email, SMTP & Notification Policies (`/admin/settings/email`)**: Per-organization AES-256-GCM encrypted SMTP credentials, inline handshake testing, 32 notification policies across 8 categories, editable HTML/text templates with variable allowlists, delivery queue/logs, and bounce webhooks.
- **Certificate Studio & Binary PDF Engine (`/admin/certificates`, `/verify/[code]`)**: Customizable certificate templates, automated completion/grade/attendance issuance rules, pure-JS `%PDF-1.4` server PDF generation, Open Badges 3.0 export, and rate-limited public verification.
- **Sandboxed Plugin Ecosystem (`/admin/plugins`)**: `.zip` package upload with traversal/symlink/ZIP-bomb/static scanning, `pending_review` approval workflow, `node:vm` sandbox runner, version upgrades, rollback, and working example plugins (`plugins/examples/`).
- **Security & Compliance (`/admin/security`, `/admin/audit-logs`)**: `scrypt` password hashing, TOTP MFA, HTTP security headers (`CSP`, `X-Frame-Options`, `nosniff`, HSTS), XSS/SVG/SSRF sanitization, audit logs, and audited JSON data exports.

---

## 3. Who Can Use It

Acedra supports any learning organization without university-specific assumptions:

- Universities & Colleges
- K-12 Schools
- Coaching & Test-Prep Institutes
- Corporate Learning & Development Teams
- Professional Training Providers
- Independent Educational Organizations

---

## 4. Application Interface & Visual Preview

Fresh installations launch directly into the neutral `/setup` wizard and adapt all colors, typography, logos, and headlines to your configured organization. To capture or inspect the live UI locally after installation, run `npm run dev` (or `npm run build && npm run start`) and visit `/setup`. *(Screenshots are omitted from this release candidate until final visual assets are captured from a clean branded production build.)*

---

## 5. Technology Stack

| Layer | Technology |
| :--- | :--- |
| **Framework** | Next.js 15 (App Router, Standalone Output), React 19, TypeScript (strict) |
| **Styling & UI** | Tailwind CSS v4, Radix UI primitives, Lucide Icons, `@fontsource/inter` |
| **ORM & Database** | Drizzle ORM (`pg-core`), PostgreSQL 16+ (`pg`) in production, embedded `@electric-sql/pglite` for local dev/testing |
| **Email & Storage** | Nodemailer (SMTP / Console capture), Local filesystem or S3-compatible object storage (AWS S3 / MinIO) |
| **Validation & Testing** | Zod, Vitest, ESLint 9, TypeScript `tsc` |

---

## 6. System Requirements

- **Node.js**: `22 LTS` recommended (`.nvmrc` / `.node-version`; minimum `>=20.11.0`)
- **npm**: `>=10.0.0`
- **Database**:
  - **Production**: PostgreSQL 16+ (required when `NODE_ENV=production`)
  - **Local Development / Testing**: Embedded PGlite (zero-config) or PostgreSQL 16+
- **Operating Systems**: Windows 10/11, Ubuntu 22.04+/Debian 12+ (and other Linux distributions), macOS (Apple Silicon & Intel)
- **Memory**: 2 GB minimum runtime; 4 GB+ recommended during `npm run build`
- **Network Access**: Outbound HTTPS only if connecting to external S3, SMTP, or SSO providers (fonts and PDF generation run self-contained with zero CDN dependencies)

---

## 7. Installation Instructions (Quick Start)

1. **Clone the repository and install dependencies**:
   ```bash
   git clone https://github.com/Djain2007/ACEDRA-LMS acedra-lms
   cd acedra-lms
   npm ci
   ```
   *(On Windows PowerShell, use `npm.cmd ci`; see [Windows Guide](docs/INSTALL_WINDOWS.md).)*

2. **Create your environment file**:
   ```bash
   cp .env.example .env
   ```
   Update `.env` with a strong `ACEDRA_ENCRYPTION_KEY` (32+ random characters) and `ACEDRA_EMAIL_WEBHOOK_SECRET`.

3. **Apply database migrations**:
   ```bash
   npm run db:migrate
   ```

4. **Start Acedra**:
   - **Development**: `npm run dev`
   - **Production**: `npm run build && npm run start`

---

## 8. First-Time Setup (`/setup`)

Open **`http://localhost:3000/setup`** in your browser. The 7-step guided wizard walks you through:

1. **Deployment Mode**: Single Organization (`single`) or Multi-Organization Platform (`multi`).
2. **Organization Identity & Localization**: Name, short name, legal name, slug, organization type, hierarchy preset, country, timezone, locale, currency, date format, website, and contact email.
3. **Administrator Account**: Creates your primary owner account with strong password enforcement.
4. **Modules**: Select a preset or toggle individual LMS modules.
5. **Branding**: Customize colors, font, logo URLs, and portal headlines with a live preview.
6. **Email & SMTP (Optional)**: Configure and test your SMTP server now or configure it later in **Admin -> Settings -> Email**.
7. **Review & Launch**: Confirms settings and initializes a completely clean, demo-free organization, locking `/setup` automatically afterward.

See [docs/SETUP_GUIDE.md](docs/SETUP_GUIDE.md) for full details.

---

## 9. Environment Configuration

All variables are documented in [`.env.example`](.env.example). Critical production variables:

- `NODE_ENV=production`
- `DATABASE_URL=postgres://acedra:<PASSWORD>@<HOST>:5432/acedra`
- `ACEDRA_APP_URL=https://learn.your-organization.org`
- `ACEDRA_ENCRYPTION_KEY=<64-hex-char-random-secret>`
- `ACEDRA_EMAIL_WEBHOOK_SECRET=<random-webhook-secret>`
- `ACEDRA_STORAGE_DRIVER=local` or `s3`

---

## 10. Database Configuration

- **Development & Testing (`pglite://./.data/pglite` or `pglite://memory`)**: Embedded PostgreSQL via PGlite requires zero external services.
- **Production (`postgres://...`)**: External PostgreSQL 16+ is **mandatory** in `NODE_ENV=production` (Acedra throws a startup error rather than silently falling back to PGlite).
- **Development-Only Demo Seed**: Optional sample data for local UI exploration is strictly isolated to `NODE_ENV !== 'production'` via `npm run db:seed -- --confirm-dev` and can be removed safely with `npm run db:reset-demo -- --confirm` or `npm run db:clean-dev -- --confirm`.

---

## 11. Docker Deployment

```bash
cp .env.example .env
# Set POSTGRES_PASSWORD, MINIO_ROOT_USER, MINIO_ROOT_PASSWORD,
# ACEDRA_ENCRYPTION_KEY, and ACEDRA_EMAIL_WEBHOOK_SECRET in .env
docker compose up -d --build
docker compose exec acedra node scripts/migrate-standalone.mjs
```

Open `http://localhost:3000/setup` to initialize your organization. Health check endpoint: `GET /api/v1/health`. See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for reverse proxy, TLS, backups, and upgrades.

---

## 12. Platform-Specific Installation Guides

- **Windows 10 & 11 (PowerShell)**: [docs/INSTALL_WINDOWS.md](docs/INSTALL_WINDOWS.md)
- **Linux (Ubuntu, Debian, RHEL/Fedora, Arch)**: [docs/INSTALL_LINUX.md](docs/INSTALL_LINUX.md)
- **macOS (Apple Silicon & Intel)**: [docs/INSTALL_MACOS.md](docs/INSTALL_MACOS.md)

---

## 13. Testing & Verification

```bash
npm run lint            # ESLint checks
npm run typecheck       # TypeScript strict type verification
npm run test            # Vitest integration & security test suites
npm run verify:release  # Repository, link, and demo-data absence checks
npm run build           # Production Next.js build
node scripts/e2e-clean-install.mjs  # Clean-install HTTP E2E verification against production server
```

---

## 14. Plugin Development

Acedra supports sandboxed `.zip` plugins executed inside `node:vm` with strict manifest permissions and checksum verification. See [docs/PLUGIN_SDK.md](docs/PLUGIN_SDK.md) and [`plugins/examples/`](plugins/examples/custom-learning-activity/README.md).

---

## 15. Customization

- **No-Code Branding Studio (`/admin/branding`)**: Configure logos, favicon, theme colors (with WCAG 2.2 AA contrast validation), font family, login copy, homepage headlines, and sanitized custom CSS.
- **Organizational Hierarchy & Inheritance (`/admin/structure`, `/admin/settings`)**: Define custom organizational levels and override settings across Platform -> Organization -> Unit -> Course scopes.
- **Terminology Labels**: Customize labels such as `Course`, `Student`/`Learner`, and `Instructor` per organization.

---

## 16. API & Architecture Documentation

- [REST API Reference](docs/API.md)
- [System Architecture](docs/ARCHITECTURE.md)
- [Database ERD](docs/DATABASE_ERD.md)
- [Permissions Matrix](docs/PERMISSIONS.md)
- [Navigation & User Journeys](docs/NAVIGATION_AND_JOURNEYS.md)
- [Design System](docs/DESIGN_SYSTEM.md)
- [SMTP & Mail Relay Guide](docs/SMTP_GUIDE.md)
- [Notification Policies & Templates Guide](docs/NOTIFICATIONS_GUIDE.md)
- [Certificates & PDF Verification Guide](docs/CERTIFICATES_GUIDE.md)
- [Performance & Profiling Report](docs/PERFORMANCE.md)
- [Roadmap](docs/ROADMAP.md)

---

## 17. Troubleshooting

- **Setup page locked after initialization**: Once an organization exists, `/setup` locks automatically for security. Sign in at `/login` or reset a local dev database with `npm run db:clean-dev -- --confirm`.
- **Production error: missing `DATABASE_URL` or `ACEDRA_ENCRYPTION_KEY`**: Set a valid `postgres://...` URI and a 32+ character non-placeholder `ACEDRA_ENCRYPTION_KEY`.
- **Windows PowerShell `npm.ps1` execution policy error**: Use `npm.cmd` and `npx.cmd`, or see [docs/INSTALL_WINDOWS.md](docs/INSTALL_WINDOWS.md).

---

## 18. Contribution & Support

- Contribution guidelines: [CONTRIBUTING.md](CONTRIBUTING.md)
- Code of conduct: [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)
- Support channels: [SUPPORT.md](SUPPORT.md)
- Changelog: [CHANGELOG.md](CHANGELOG.md)

---

## 19. Security Reporting

Please **do not** report security vulnerabilities in public GitHub issues. Follow [SECURITY.md](SECURITY.md) and [docs/SECURITY.md](docs/SECURITY.md) for private disclosure.

---

## 20. License Information

A `LICENSE` file is pending final copyright-holder confirmation by the project owner (Apache License 2.0 is recommended). See [docs/LICENSING.md](docs/LICENSING.md) before redistributing.
