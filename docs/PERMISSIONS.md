# Acedra LMS — Permission Matrix & RBAC Model

## 1. RBAC Architecture

Acedra implements **multi-role, multi-scope, inheritable RBAC**:
- **Role Templates**: 20 default role templates are provisioned for each institution upon creation (and platform roles at global level). Administrators can create custom roles, duplicate existing roles, edit permissions, and configure single-parent role inheritance (`inherits_from_id` with cycle validation).
- **Scopes**:
  1. `platform` — Global multi-tenant administration (`institution_id IS NULL`)
  2. `institution` — Entire institution
  3. `org_unit` — Specific organizational unit (and optionally its descendants)
  4. `course` — Specific course instance
- **Server-Side Enforcement**: Every API route calls `requirePermission(req, permissionKey, { institutionId, orgUnitId, courseId })`. UI visibility never substitutes for server authorization.

---

## 2. Granular Permission Catalog

| Domain | Permission Keys |
| :--- | :--- |
| **Courses** | `courses.view`, `courses.create`, `courses.edit`, `courses.publish`, `courses.delete`, `courses.templates.manage` |
| **Enrollments** | `enrollments.view`, `enrollments.manage`, `enrollments.self` |
| **Users & Groups** | `users.view`, `users.invite`, `users.manage`, `users.suspend`, `users.delete`, `users.import` |
| **Roles & RBAC** | `roles.view`, `roles.manage`, `roles.assign` |
| **Org Structure** | `org.view`, `org.manage`, `org.admins.assign` |
| **Academics** | `academic.view`, `academic.manage`, `schedules.manage` |
| **Assignments** | `assignments.view`, `assignments.create`, `assignments.submit`, `assignments.grade` |
| **Quizzes & Banks** | `quizzes.view`, `quizzes.manage`, `quizzes.attempt`, `quizzes.grade`, `question_banks.manage` |
| **Grades** | `grades.view_own`, `grades.view`, `grades.edit`, `grades.export`, `grading_scales.manage` |
| **Communication** | `discussions.view`, `discussions.post`, `discussions.moderate`, `announcements.manage`, `messages.send` |
| **Attendance** | `attendance.view_own`, `attendance.view`, `attendance.manage` |
| **Certificates** | `certificates.view_own`, `certificates.manage`, `certificates.issue`, `certificates.revoke` |
| **Analytics & Reports** | `analytics.view_own`, `analytics.view_course`, `analytics.view_institution`, `reports.view`, `reports.export` |
| **Config & Branding** | `branding.manage`, `settings.view`, `settings.manage`, `customization.manage` |
| **Integrations & Plugins** | `integrations.manage`, `plugins.manage`, `api_keys.manage`, `webhooks.manage` |
| **Security & Audit** | `security.manage`, `audit.view`, `backups.manage` |
| **Platform** | `platform.institutions.manage`, `platform.users.manage`, `platform.settings.manage`, `platform.health.view`, `platform.audit.view` |

---

## 3. Default Role Templates (20 Roles across 4 Tiers)

### A. Platform Level
| Role Key | Scope | Primary Capabilities |
| :--- | :--- | :--- |
| `platform_super_admin` | `platform` | Full platform control (`platform.*`, tenant lifecycle, global settings, global audit) |
| `platform_admin` | `platform` | Manage institutions, tenants, platform users, health, global config |
| `platform_support_operator` | `platform` | Read-only platform health, tenant inspection, global audit logs |

### B. Institution Level
| Role Key | Scope | Primary Capabilities |
| :--- | :--- | :--- |
| `institution_owner` | `institution` | All institution-level permissions including billing/security/deletion |
| `institution_admin` | `institution` | Full institutional management (users, roles, orgs, academics, courses, branding, plugins, settings, audit) |
| `academic_admin` | `institution` | Academic years/terms, programs, cohorts, courses, enrollments, grading scales, certificates, analytics |
| `department_admin` | `org_unit` | Scoped unit management: unit users, unit courses, enrollments, reports |
| `faculty_admin` | `org_unit` | Faculty-level academic oversight, course approvals, instructor allocation, analytics |
| `registrar` | `institution` | User directory, bulk import, enrollments, academic terms, grades export, transcripts/certificates |
| `examination_controller` | `institution` | Quizzes, question banks, exam policies, grade verification, grading scales, audit |
| `finance_admin` | `institution` | Enrollment approvals, payment plugin settings, institutional reports |
| `it_admin` | `institution` | Auth/SSO providers, SMTP, storage, integrations, plugins, API keys, webhooks, security, system health |

### C. Teaching Level
| Role Key | Scope | Primary Capabilities |
| :--- | :--- | :--- |
| `instructor` | `course` / `institution` | Create/edit/publish courses, author lessons, manage assignments/quizzes, grade, moderate discussions, attendance, course analytics |
| `co_instructor` | `course` | Edit/publish assigned course content, manage assessments, grade, attendance, discussions |
| `teaching_assistant` | `course` | Grade assignments/quizzes, moderate discussions, take attendance, view participants |
| `course_designer` | `course` / `institution` | Author & structure courses, lessons, reusable blocks, templates, question banks (no student grade edits) |
| `grader` | `course` | View submissions/attempts, enter grades & rubric feedback |

### D. Learning Level
| Role Key | Scope | Primary Capabilities |
| :--- | :--- | :--- |
| `student` | `institution` / `course` | View enrolled courses, complete lessons, submit assignments, attempt quizzes, view own grades/attendance/certificates, discussions, messages |
| `guest_learner` | `course` | Read public/preview course content and public discussions (no graded submissions) |
| `parent_guardian` | `institution` | View linked learner progress, attendance, schedules, announcements, and grades (policy-controlled) |
| `external_reviewer` | `course` | Read-only audit of course curriculum, rubrics, and anonymized/summary quality metrics |
