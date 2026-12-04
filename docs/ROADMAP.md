# Acedra LMS — Implementation Roadmap

## Release Milestone Summary

| Milestone | Scope | Status |
| :--- | :--- | :--- |
| **Phase 1–2** | Architecture, ERD, Permissions, Design System, Accessible UI Component Library & App Shell | **Completed** |
| **Phase 3–5** | PostgreSQL/Drizzle Schema & Migrations, Auth/MFA/RBAC, Multi-Tenancy, Courses, Assessments, Gradebook, Attendance, Certificates & PDF Engine, Analytics, Branding, Plugins, Standards | **Completed** |
| **Phase 6 & Hardening** | Clean `/setup`, Module Gating, Encrypted SMTP + Policies + Templates, ZIP Plugin Sandbox, Security Middleware, Essay Grading & Profiling | **Completed** |
| **Release Candidate (`v1.0.0-rc.1`)** | Demo Identity Removal, Safe Backed-Up Cleanup, RBAC/IDOR/XSS Hardening, Cross-Platform Guides/Scripts, GitHub Governance & CI/CD Workflows | **Completed** |

---

## Post-`v1.0.0-rc.1` Roadmap

The following secondary extensibility items have schema/UI foundations in place and are scoped for upcoming releases:

- [ ] **SSO OIDC / SAML Callback Completion**: Complete `/api/v1/auth/sso/[providerId]/callback` token exchange and persisted PKCE/state verification alongside the existing initiation route and provider registry.
- [ ] **REST API Key Bearer Authentication**: Add bearer API key (`acd_...`) authentication and scope enforcement middleware for external integrations.
- [ ] **Outbound Webhook Delivery Worker**: Background job processor dispatching HMAC-signed payloads to registered `webhooks` endpoints on enrollment, grading, and certificate events.
- [ ] **LTI 1.3 Full Launch & AGS**: Encrypt and persist LTI tool private keys and implement OIDC login/launch and Assignment & Grade Services endpoints complementing `/api/v1/lti/jwks`.
- [ ] **ISO-18004 Standard QR Code Matrix**: Upgrade certificate PDF verification matrices from deterministic SHA-256 visual grids to standard scannable ISO-18004 QR codes and full Unicode/non-Latin PDF font embedding.
- [ ] **Playwright Browser E2E Suite in CI**: Expand HTTP E2E verification with full Chromium/WebKit desktop & mobile Playwright specs.
