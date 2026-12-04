# Acedra LMS — Notification Policies, Templates & Delivery Queue Guide

Acedra provides a complete per-institution notification governance system managed under **Admin → Settings → Email (`/admin/settings/email`)**.

---

## 1. Notification Policy Catalog (32 Events across 8 Categories)

Every institution receives default policies in `email_notification_policies`:

| Category | Event Keys |
| :--- | :--- |
| **Authentication** | `auth.welcome`, `auth.email_verification` *(mandatory)*, `auth.password_reset` *(mandatory)*, `auth.mfa_changed` *(mandatory)* |
| **Enrollment** | `enrollment.confirmed`, `enrollment.pending_approval`, `enrollment.approved`, `enrollment.dropped` |
| **Courses** | `course.published`, `course.lesson_released`, `course.completed`, `course.instructor_assigned` |
| **Assessments** | `assessment.assignment_published`, `assessment.assignment_due_reminder`, `assessment.submission_received`, `assessment.quiz_available`, `assessment.quiz_submitted` |
| **Grading** | `grading.assignment_graded`, `grading.quiz_graded`, `grading.gradebook_updated`, `grading.attendance_alert` |
| **Communication** | `communication.announcement_posted`, `communication.discussion_reply`, `communication.direct_message`, `communication.live_session_scheduled` |
| **Certificates** | `certificate.issued`, `certificate.reissued`, `certificate.revoked`, `badge.awarded` |
| **Administration** | `admin.user_invited`, `admin.role_changed`, `admin.export_ready` |

Security-critical authentication events (`isMandatory = true`) cannot have email delivery disabled via `PATCH /api/v1/email/policies`.

---

## 2. Editable Templates & Variable Allowlist

Templates live in `email_templates` (`subject`, `htmlBody`, `textBody`, `language`) and support live preview plus **Restore Default**:
- **Variable Allowlist Validation**: `PUT /api/v1/email/templates` validates every `{{variableName}}` placeholder against the event's approved variable list (`POLICY_DEFINITION_MAP`). Unapproved variables return `400 Bad Request`.
- **XSS Protection**: Variable values substituted into HTML bodies are HTML-escaped (`escapeHtml`), URL placeholders allow only `https://`, `http://`, or relative `/` paths, and custom template HTML strips `<script>`, `<iframe>`, inline `on*` handlers, and `javascript:` URIs.

---

## 3. Background Delivery Queue, Idempotency & Retries

`dispatchNotificationEmail()` (`src/server/email/dispatcher.ts`):
1. Verifies the `email_notifications` module and event policy are active.
2. Checks `idempotencyKey` in `email_delivery_logs` to prevent duplicate emails.
3. Renders the institutional branded HTML/text payload and records a `queued` row in `email_delivery_logs`.
4. Enqueues `email.deliver` in `background_jobs` with up to 3 automatic retry attempts on transient relay failures (`status = 'retrying'`, then `'failed'`).
5. Administrators can inspect error details, filter delivery logs by status, trigger **Process Queue**, or manually **Retry** failed deliveries from the **Delivery Center** tab.
