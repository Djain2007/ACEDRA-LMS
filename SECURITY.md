# Security Policy

## Reporting a Vulnerability

**Do not open a public GitHub issue for security vulnerabilities.**

Please report suspected vulnerabilities privately using GitHub's **Private Vulnerability Reporting** feature under the repository's **Security** tab (**Security -> Advisories -> Report a vulnerability**).

When reporting an issue, please include:

1. A clear description of the vulnerability and its potential impact (e.g., tenant isolation bypass, RBAC escalation, XSS, SSRF, secret exposure).
2. Step-by-step reproduction instructions or a minimal proof of concept.
3. Affected version or commit hash and deployment configuration (`single` vs `multi` mode, PostgreSQL vs PGlite).

## Supported Versions

Security updates are applied to the latest release line (`1.0.x`).

## Production Hardening Baseline

Before exposing Acedra LMS to untrusted traffic:

- Set `NODE_ENV=production` and configure an external PostgreSQL 16+ database via `DATABASE_URL`.
- Set a unique, high-entropy `ACEDRA_ENCRYPTION_KEY` (at least 32 characters) and a separate `ACEDRA_EMAIL_WEBHOOK_SECRET`.
- Serve the application strictly over HTTPS behind a TLS-terminating reverse proxy.
- Review [docs/SECURITY.md](docs/SECURITY.md) and [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) before launch.
