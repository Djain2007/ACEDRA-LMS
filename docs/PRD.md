# Acedra LMS — Product Requirements Document (PRD)

**Product Name:** Acedra  
**Tagline:** *Learning infrastructure, built for everyone.*  
**License:** Open Source (Apache-2.0 / MIT compatible self-hostable core)  
**Target Release:** v1.0 Production Core  

---

## 1. Executive Summary & Product Vision

**Acedra** is a production-grade, open-source, institution-independent Learning Management System (LMS) designed for universities, K-12 schools, colleges, coaching institutes, corporate L&D teams, and independent educators.

Existing open-source and commercial LMS platforms force an uncomfortable trade-off:
- **Moodle** offers deep extensibility and configurability, yet suffers from dated UI patterns, fragmented navigation, and heavy PHP/plugin maintenance overhead.
- **Open edX** excels at MOOCs and massive-scale self-paced courses, yet is operationally complex (multi-service Python/Django/Mongo/MySQL stack) and awkward for traditional institutional cohorts, attendance, and gradebooks.
- **Canvas LMS** provides strong instructor/student workflows, yet retains a rigid higher-ed academic model and complex Ruby self-hosting.
- **Blackboard Learn** feels heavy, legacy-bound, and proprietary.
- **Google Classroom** is approachable for simple classrooms, yet lacks multi-tier institutional governance, custom RBAC, deep assessment engines, open standards, and self-hosting sovereignty.

**Acedra bridges this gap**: enterprise-grade institutional configurability and data sovereignty combined with a restrained, modern, SaaS-caliber UX (inspired by Linear, Stripe, Vercel, and Notion).

---

## 2. Core Principles

1. **Zero Hardcoded Institution Assumptions**: No institution name, academic hierarchy (e.g., "Faculty", "Semester"), color palette, or role list is hardcoded in application code. All institutional semantics are database-driven.
2. **Dual Deployment Sovereignty**:
   - **Model A (Single-Institution Self-Hosted)**: An institution runs Acedra on its own infrastructure (`ACEDRA_MODE=single`) with complete control over DB, storage, SMTP, SSO, branding, and security policies.
   - **Model B (Multi-Institution / Multi-Tenant)**: A platform operator hosts multiple strictly isolated institutions (`ACEDRA_MODE=multi`) with database-level `institution_id` scoping, server-enforced tenant boundaries, per-tenant branding, and separate platform vs. institution admin planes.
3. **Configuration Inheritance Without Code**: Settings cascade cleanly across `Platform → Institution → Organizational Unit → Course` with explicit origin visibility and parent-lock controls.
4. **Standards-First Interoperability**: Designed around 1EdTech specifications (LTI 1.3 / Advantage, QTI 3.0, OneRoster 1.2, Common Cartridge 1.4, Open Badges 3.0, Caliper-aligned events) and SCORM 1.2/2004 runtime support. *Conformance is never claimed until formal certification testing passes.*
5. **Real Data, Zero Mock Backends**: Every chart, metric, grade calculation, certificate verification, and audit trail is derived strictly from persisted PostgreSQL records and learning events.

---

## 3. Target Institutional Personas

| Persona | Organizational Hierarchy Example | Primary Workflows |
| :--- | :--- | :--- |
| **University / College** | Institution → Campus → Faculty → Department → Program → Course | Academic years/terms, weighted gradebooks, question banks, multi-role TA/Grader delegation, attendance thresholds |
| **Corporate Training / Enterprise** | Company → Division → Department → Training Track → Course | Mandatory compliance cohorts, SSO/OIDC provisioning, certificate verification IDs, completion analytics |
| **Coaching Institute / Bootcamp** | Institute → Center → Batch → Subject → Course | Batch schedules, QR/manual attendance, negative-marking timed exams, parent/guardian visibility |
| **Independent Educator** | Academy → Track → Course | Public course catalog, self-paced rich-media lessons, automated quizzes, certificates |

---

## 4. Scope Breakdown: Core MVP vs. Institutional & Ecosystem Modules

### Phase 1–3 (Foundation & Core Infrastructure)
- Unified Design System (light/dark, centralized `--acedra-*` CSS variables, WCAG 2.2 AA dynamic contrast engine)
- Responsive App Shell (collapsible sidebar, top bar, mobile drawer, multi-portal switcher)
- PostgreSQL schema + versioned SQL migrations (`pg` & `PGlite` dual driver)
- Auth (scrypt password hashing, DB sessions, email verification, password reset, TOTP MFA, OIDC/OAuth/SAML provider config)
- Granular RBAC (20 default role templates across 4 levels, custom/duplicate roles, role inheritance, multi-scope assignments)
- Multi-tenancy (`single` and `multi` modes) + strict server-side tenant isolation
- Flexible Organizational Structure Builder (custom levels, terminology, nested units, unit admins)
- 4-level Configuration Inheritance engine + Admin Settings UI
- Storage abstraction (Local + S3/MinIO) & Immutable Audit Logs

### Phase 4 (Core LMS)
- Course Management & Drag-and-Drop Authoring Studio (15 lesson/activity types, autosave, versioning, prerequisites, scheduling, reusable blocks, templates, student preview)
- Distraction-Free Learner Interface (syllabus sidebar, HTML5 video player with speed/captions/resume, notes, bookmarks, keyboard navigation, resources)
- Assignments & Rubrics (file/text/link/media submissions, late policies, resubmissions, group/individual)
- Quiz & Examination Engine (11 question types, question banks, randomization, timers, negative marking, auto + manual grading)
- Gradebook (weighted categories, custom grading scales, rubric grading, manual overrides with audit history, CSV export)
- Discussions, Announcements, Direct Messaging & In-App/Email Notification Center

### Phase 5 (Institutional & Interoperability)
- Academic Management (Academic Years, Terms, Programs, Cohorts, Class Groups, Calendar)
- Attendance & Class Scheduling (Online/offline timetables, manual register, QR attendance module, threshold alerts)
- Certificates & Badges (Template designer, auto-issuance, revocation, public `/verify/[code]`, Open Badges 3.0 JSON-LD)
- Real Event-Driven Analytics & Exportable Reports (Institution, Instructor, Student dashboards + CSV/PDF export)
- Live Branding Studio & No-Code Customization Console (Custom CSS sanitizer, navigation/dashboard layout builder, custom profile fields)
- Manifest-Driven Plugin SDK & First-Party Modules + 1EdTech Open Standards Import/Export (OneRoster 1.2 CSV, QTI 3.0 XML, Common Cartridge 1.4, LTI 1.3)

### Phase 6 (Deployment & Hardening)
- Multi-stage `Dockerfile`, `docker-compose.yml` (PostgreSQL 16 + MinIO + Mailpit), backup/restore scripts, security/API/deployment docs, full automated + live verification.
