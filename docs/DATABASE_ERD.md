# Acedra LMS — Database Entity-Relationship Design (PostgreSQL)

All tables use `uuid` primary keys, `created_at` / `updated_at` (`timestamptz`) audit timestamps, explicit foreign keys with appropriate `ON DELETE` rules, and composite indexes beginning with `institution_id` on all tenant-scoped tables.

## 1. Tenancy, Branding, Org Hierarchy & Configuration

```mermaid
erDiagram
    institutions ||--o| branding_configs : "has branding"
    institutions ||--o{ institution_settings : "configures"
    institutions ||--o{ org_level_definitions : "defines levels"
    institutions ||--o{ org_units : "contains"
    org_level_definitions ||--o{ org_units : "types"
    org_units ||--o{ org_units : "parent_id"
    org_units ||--o{ org_unit_admins : "administered by"
    users ||--o{ org_unit_admins : "administers"
    setting_definitions ||--o{ institution_settings : "typed by"
```

## 2. Identity, RBAC & User Groups

```mermaid
erDiagram
    institutions ||--o{ users : "scoping"
    users ||--o| user_profiles : "profile"
    users ||--o| user_mfa : "TOTP MFA"
    users ||--o{ sessions : "active sessions"
    users ||--o{ role_assignments : "assigned"
    institutions ||--o{ roles : "defines"
    roles ||--o| roles : "inherits_from_id"
    roles ||--o{ role_permissions : "grants"
    permissions ||--o{ role_permissions : "referenced by"
    roles ||--o{ role_assignments : "assigned via"
    institutions ||--o{ user_groups : "groups"
    user_groups ||--o{ user_group_members : "members"
    users ||--o{ user_group_members : "belongs to"
```

## 3. Academics, Courses & Learning Progress

```mermaid
erDiagram
    institutions ||--o{ academic_years : "years"
    academic_years ||--o{ academic_terms : "terms"
    institutions ||--o{ programs : "programs"
    programs ||--o{ cohorts : "cohorts"
    institutions ||--o{ courses : "courses"
    org_units ||--o{ courses : "belongs to unit"
    academic_terms ||--o{ courses : "offered in"
    courses ||--o{ course_instructors : "taught by"
    courses ||--o{ course_sections : "modules"
    course_sections ||--o{ lessons : "contains"
    lessons ||--o{ lesson_versions : "versioned"
    courses ||--o{ enrollments : "enrolls"
    users ||--o{ enrollments : "enrolled"
    lessons ||--o{ lesson_progress : "tracked"
    lessons ||--o{ lesson_notes : "notes"
    lessons ||--o{ lesson_bookmarks : "bookmarks"
```

## 4. Assessments, Question Banks & Gradebook

```mermaid
erDiagram
    courses ||--o{ assignments : "assignments"
    assignments ||--o| rubrics : "uses"
    rubrics ||--o{ rubric_criteria : "criteria"
    assignments ||--o{ assignment_submissions : "submissions"
    institutions ||--o{ question_banks : "banks"
    question_banks ||--o{ questions : "items"
    courses ||--o{ quizzes : "quizzes"
    quizzes ||--o{ quiz_questions : "links"
    questions ||--o{ quiz_questions : "included in"
    quizzes ||--o{ quiz_attempts : "attempts"
    quiz_attempts ||--o{ quiz_answers : "responses"
    courses ||--o{ grade_categories : "weighted categories"
    courses ||--o{ grade_items : "grade columns"
    grade_items ||--o{ grades : "student grades"
    grades ||--o{ grade_history : "audit trail"
```

## 5. Communication, Attendance, Certificates & Platform Ops

```mermaid
erDiagram
    courses ||--o{ discussions : "threads"
    discussions ||--o{ discussion_posts : "replies"
    courses ||--o{ announcements : "notices"
    conversations ||--o{ messages : "direct messages"
    users ||--o{ notifications : "in-app alerts"
    courses ||--o{ class_schedules : "timetable"
    class_schedules ||--o{ attendance_sessions : "sessions"
    attendance_sessions ||--o{ attendance_records : "check-ins"
    institutions ||--o{ certificate_templates : "templates"
    courses ||--o{ issued_certificates : "issued"
    institutions ||--o{ badges : "badges"
    badges ||--o{ awarded_badges : "awarded"
    institutions ||--o{ audit_logs : "security audit"
    institutions ||--o{ learning_events : "analytics events"
```

## 6. Phase 2 Extensions (`drizzle/0002_phase2_production_hardening.sql`)

- **Installation & Modules**: `installation_config` (single/multi persistence, `primary_institution_id`, `is_demo_seeded`, `demo_seed_tag`), `institution_modules` (`module_key`, `enabled`, `config_json`), and `institutions` identity/demo tracking columns.
- **Email & Notifications**: `email_configs` (encrypted SMTP settings), `email_notification_policies` (32 categorized policies with `is_mandatory` protection), `email_templates`, and `email_delivery_logs` (idempotency keys, attempt counts, relay IDs, error traces).
- **Plugins Ecosystem**: `plugin_packages` (manifest, SHA-256 checksum, `pending_review` validation report, `storage_key`), `plugin_install_history`, and extended `plugins` / `institution_plugins` lifecycle columns.
- **Certificates Studio**: Extended `certificate_templates` (`page_size`, `orientation`, `seal_text`), `certificate_issuance_rules` (completion/grade/attendance thresholds, expiry days), extended `issued_certificates` (`certificate_number`, `expires_at`, `reissued_from_id`), and `certificate_verification_logs`.

## 7. Indexing & Integrity Conventions

- **Tenant Scoping Index**: Every tenant-owned table includes `(institution_id, ...)` composite indexes (e.g., `(institution_id, email)` unique on `users`, `(institution_id, code)` unique on `courses`).
- **Soft Deletion**: `users`, `courses`, `org_units`, `assignments`, and `quizzes` include `deleted_at` to preserve gradebook, certificate, and audit integrity.
- **JSONB Usage**: Reserved exclusively for genuinely extensible schemas: `branding_configs.theme_tokens`, `institution_settings.value_json`, `questions.config_json`, `quiz_answers.response_json`, `rubric_criteria.levels_json`, `audit_logs.metadata_json`, and `learning_events.payload_json`. Core relationships remain strictly normalized.
