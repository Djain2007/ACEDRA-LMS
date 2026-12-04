# Acedra LMS — Versioned REST API Reference (`/api/v1`)

All mutating endpoints (`POST`, `PUT`, `PATCH`, `DELETE`) enforce Origin/Referer CSRF validation and Zod payload validation. Protected endpoints enforce session authentication, tenant isolation, RBAC permissions (`requirePermission`), and module enablement (`requireModuleEnabled`).

| Area | Endpoint | Methods | Description |
| :--- | :--- | :--- | :--- |
| **System** | `/api/v1/health` | `GET` | Health status, DB driver, and initialization state |
| **Setup** | `/api/v1/setup` | `GET`, `POST` | First-run clean installation, SMTP test, & owner creation (locks after init) |
| **Contact** | `/api/v1/contact` | `GET`, `POST` | Public organization contact details & rate-limited inquiry submission |
| **Auth** | `/api/v1/auth/login`, `logout`, `register`, `me`, `forgot-password`, `reset-password`, `verify-email`, `mfa`, `sessions` | `GET`, `POST`, `DELETE` | Cookie sessions, TOTP MFA, session revocation, self-registration |
| **SSO** | `/api/v1/auth/sso/[providerId]` | `GET` | Initiates configured OIDC/OAuth2 provider redirect |
| **Users & Profile** | `/api/v1/users`, `/api/v1/users/[userId]`, `/api/v1/users/invite`, `/api/v1/invitations/[token]`, `/api/v1/profile` | `GET`, `POST`, `PATCH`, `DELETE` | Directory, CSV bulk import, invites, personal profile & custom values |
| **RBAC** | `/api/v1/roles`, `/api/v1/roles/[roleId]` | `GET`, `POST`, `PATCH`, `DELETE` | Custom roles, permission matrix, same-tenant inheritance |
| **Structure** | `/api/v1/org-levels`, `/api/v1/org-units` | `GET`, `POST`, `PUT` | Dynamic hierarchy levels, nested units, unit admin assignments |
| **Config & Brand** | `/api/v1/settings`, `/api/v1/branding`, `/api/v1/customization/fields`, `/api/v1/modules` | `GET`, `PUT`, `POST`, `PATCH` | 4-level inheritance, branding tokens, custom fields, module catalog toggles |
| **Files** | `/api/v1/files`, `/api/v1/files/[fileId]` | `GET`, `POST` | Tenant-scoped local or S3 asset upload & access-controlled download |
| **Courses** | `/api/v1/courses`, `/api/v1/courses/[courseId]/{sections,lessons,enrollments,progress}`, `/api/v1/content-blocks` | `GET`, `POST`, `PUT`, `PATCH`, `DELETE` | Course authoring, drag-and-drop reorder, enrollments, progress |
| **Assessments** | `/api/v1/assignments`, `/api/v1/submissions`, `/api/v1/question-banks`, `/api/v1/quizzes`, `/api/v1/quizzes/[quizId]/attempt` | `GET`, `POST`, `PATCH` | Rubrics, submissions, 11 question types, auto/manual quiz grading |
| **Gradebook** | `/api/v1/gradebook`, `/api/v1/grading-scales` | `GET`, `POST` | Weighted calculations, manual overrides, history, escaped CSV export |
| **Comms** | `/api/v1/discussions`, `/api/v1/announcements`, `/api/v1/messages`, `/api/v1/notifications` | `GET`, `POST`, `PATCH` | Forums, moderation, direct messages, in-app notification center |
| **Email & SMTP** | `/api/v1/email/{config,templates,policies,test,logs,webhooks}` | `GET`, `POST`, `PUT`, `PATCH` | Encrypted SMTP config, templates, policies, test mail, logs, bounce webhook |
| **Operations** | `/api/v1/academic`, `/api/v1/attendance`, `/api/v1/certificates`, `/api/v1/certificates/[certificateId]/pdf`, `/api/v1/certificates/verify/[code]` | `GET`, `POST` | Academic periods, QR/manual attendance, certificates, `%PDF-1.4` rendering, public verification |
| **Insights & Admin** | `/api/v1/analytics`, `/api/v1/reports/export`, `/api/v1/audit-logs`, `/api/v1/admin/{dashboard,export,demo-reset}` | `GET`, `POST` | Real event analytics, CSV/HTML reports, audit logs, sanitized export, dev demo reset |
| **Extensibility** | `/api/v1/plugins`, `/api/v1/plugins/upload`, `/api/v1/integrations`, `/api/v1/lti/jwks`, `/api/v1/standards` | `GET`, `POST`, `PATCH` | Built-in & `.zip` plugins, SSO/API keys/Webhooks/LTI registration, OneRoster/QTI/CC |
| **Security** | `/api/v1/security/assessment` | `GET` | Evidence-backed live security posture checks |
| **Platform** | `/api/v1/institutions`, `/api/v1/platform` | `GET`, `POST`, `PATCH` | Multi-tenant lifecycle and platform operator metrics |
