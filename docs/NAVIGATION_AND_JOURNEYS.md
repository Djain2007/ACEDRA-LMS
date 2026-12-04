# Acedra LMS — Navigation Architecture & User Journeys

## 1. Route Map (Zero Placeholder Policy)

### Public Website (`/`)
- `/` — Institutional or Platform landing page (branded dynamically)
- `/features` — Platform capabilities & open-standards overview
- `/about` — Institution/platform overview
- `/contact` — Support & contact request
- `/catalog` — Public course catalog (visibility controlled by institution setting)
- `/login`, `/register`, `/forgot-password`, `/reset-password` — Authentication flows
- `/setup` — First-run installation wizard (only active when no institution/admin exists)
- `/invite/[token]` — Tokenized user invitation acceptance
- `/verify/[code]` — Public cryptographic/ID certificate verification

### Learner Portal (`/learn/*`)
- `/learn` — Learner Dashboard (enrolled courses, continue learning, deadlines, grades, activity, certificates)
- `/learn/courses` — Enrolled courses & catalog discovery
- `/learn/courses/[courseId]` — Distraction-free Course Learning Interface (syllabus, content, video, notes, bookmarks, discussions, announcements)
- `/learn/assignments` — Assignment tracker & submission workspace
- `/learn/quizzes` & `/learn/quizzes/[quizId]` — Timed quiz & exam engine
- `/learn/grades` — Student gradebook & breakdown
- `/learn/calendar` — Academic calendar & class schedule
- `/learn/attendance` — Personal attendance record & QR check-in
- `/learn/discussions` — Course forums
- `/learn/messages` — Direct messaging
- `/learn/notifications` — Notification center
- `/learn/certificates` — Earned certificates & Open Badges
- `/learn/profile` & `/learn/settings` — Profile, MFA, sessions, notification preferences

### Instructor Portal (`/teach/*`)
- `/teach` — Instructor Dashboard
- `/teach/courses` — Course catalog & template creation
- `/teach/courses/[courseId]/builder` — Drag-and-drop Course Authoring Studio
- `/teach/courses/[courseId]/participants` — Enrollment & role roster
- `/teach/assignments` & `/teach/submissions` — Assignment & rubric grading queue
- `/teach/question-banks` & `/teach/quizzes` — Quiz & bank authoring
- `/teach/gradebook` — Weighted course gradebook
- `/teach/discussions` — Moderation & announcements
- `/teach/attendance` — Registers & QR session generator
- `/teach/analytics` — Course progress & at-risk learner analytics

### Institution Administration (`/admin/*`)
- `/admin` — Configurable widget dashboard
- `/admin/users` — Directory, bulk CSV import, invitations, groups, suspension
- `/admin/roles` — Role builder, permission matrix, inheritance, audit
- `/admin/structure` — Dynamic Organizational Hierarchy Builder
- `/admin/academic` — Years, terms, programs, cohorts, class groups, calendar
- `/admin/courses` & `/admin/enrollments` — Institution course & enrollment management
- `/admin/assessments` & `/admin/gradebook` — Grading scales & assessment oversight
- `/admin/attendance` & `/admin/certificates` — Policies, templates & issuance
- `/admin/analytics` & `/admin/reports` — Institution-wide analytics & CSV/PDF export
- `/admin/branding` & `/admin/customization` — Live theme preview, custom CSS, inheritance & terminology
- `/admin/modules` — Toggleable 9-category feature/module catalog with dependency rules
- `/admin/settings/email` — Encrypted SMTP configuration, notification policies, templates & delivery logs
- `/admin/integrations` & `/admin/plugins` — SSO, S3, API keys, webhooks, LTI/QTI/OneRoster, sandboxed plugins
- `/admin/security`, `/admin/audit-logs`, `/admin/settings` — Security policies, logs, backups, maintenance mode

### Platform Administration (`/platform/*`, `multi` deployment mode)
- `/platform` — Platform overview & health
- `/platform/institutions` & `/platform/tenants` — Multi-tenant lifecycle
- `/platform/users` — Global platform operators
- `/platform/settings`, `/platform/audit-logs`, `/platform/installation`

---

## 2. Core User Journeys

### Journey A: Clean Installation & Institution Setup
```mermaid
flowchart LR
    A["Deploy Acedra"] --> B["Run DB Migrations"]
    B --> C{"Existing Institutions?"}
    C -- No --> D["/setup Wizard"]
    D --> E["Create Institution + Owner"]
    E --> F["Seed 20 Default Roles & Settings"]
    F --> G["/admin/structure + /admin/branding"]
    G --> H["Invite Instructors & Learners"]
    C -- Yes --> I["/login"]
```

### Journey B: Course Authoring to Certificate Issuance
```mermaid
flowchart LR
    I["Instructor /teach/courses"] --> B["/builder Drag-and-Drop"]
    B --> C["Publish Course & Enrollments"]
    C --> D["Learner /learn/courses/[id]"]
    D --> E["Complete Lessons, Assignments & Quizzes"]
    E --> F["Auto & Manual Grading -> Gradebook"]
    F --> G{"Completion Criteria Met?"}
    G -- Yes --> H["Issue Certificate + Badge"]
    H --> V["Public /verify/[code]"]
```
