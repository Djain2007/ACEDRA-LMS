# Acedra LMS — Certificates Studio & Verification Guide

Acedra's Certificate System (`/admin/certificates`, `/learn/certificates`, `/verify/[code]`) provides template design, automated rule-based credentialing, pure-JS binary PDF generation, and audited public verification.

---

## 1. Certificate Studio (`/admin/certificates`)

1. **Overview**: Live counts of total issued, active, revoked, expired credentials, and public verification lookups.
2. **Template Studio**: Author custom templates (`certificate_templates`) with `A4` or `LETTER` page size, `landscape` or `portrait` orientation, accent colors, title/subtitle/body placeholders (`{{courseTitle}}`, `{{studentName}}`, `{{issuedDate}}`), signatory name/title, seal badge text, live visual canvas preview, and one-click **Download Sample PDF**.
3. **Issued Certificates**: Filter issued records, perform **Bulk Issue** for completed learners in a course, **Reissue** (generating a fresh verification code & certificate number), **Revoke** with reason, or download official PDFs.
4. **Issuance Rules (`certificate_issuance_rules`)**: Define course-specific or institution-default automation rules supporting:
   - `autoIssue` toggle (`requireAdminApproval` override)
   - Minimum weighted grade percentage (`minGradePercent`)
   - Minimum attendance percentage (`minAttendancePercent`)
   - Credential expiration window (`expiryDays`)
5. **Verification Logs**: Audit every lookup performed via `/verify/[code]` (`valid`, `revoked`, `expired`, `not_found`, client IP, timestamp).
6. **Settings & Badges**: Configure default revocation reason and manage Open Badges 3.0 badge definitions.

---

## 2. Server-Side Binary PDF Engine (`src/server/certificates/pdf-generator.ts`)

`GET /api/v1/certificates/[certificateId]/pdf` generates a valid `%PDF-1.4` binary stream natively in Node.js (requiring zero headless browser or Puppeteer runtime):
- Institutional frame & header colors mapped from `branding_configs` + template `accentColor`
- Signatory block, official seal emblem, credential number, and expiration date (or prominent `REVOKED` watermark when revoked)
- Deterministic 21x21 SHA-256 verification matrix rendered as native PDF vector rectangles (`re f`)
- Strict authorization: allowed only for the credential owner (`cert.userId === session.userId`) or administrators with `certificates.manage` / `certificates.issue` in the same institution.

---

## 3. Public Verification (`/verify/[code]`)

`GET /api/v1/certificates/verify/[code]` enforces per-IP rate limiting (`checkRateLimit`), evaluates active/revoked/expired status, logs every check to `certificate_verification_logs`, and returns minimal public credential proof (never exposing learner email addresses or internal account IDs).
