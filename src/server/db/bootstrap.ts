import { eq } from 'drizzle-orm';
import type { AcedraDatabase } from './index';
import {
  brandingConfigs,
  certificateTemplates,
  gradingScales,
  institutionPlugins,
  permissions,
  plugins,
  rolePermissions,
  roles,
  settingDefinitions,
} from './schema';
import { seedInstitutionEmailDefaults } from '@/server/email/templates';

export const PERMISSION_CATALOG: Array<{
  key: string;
  domain: string;
  label: string;
  description: string;
}> = [
  // Courses
  { key: 'courses.view', domain: 'Courses', label: 'View courses', description: 'View institutional courses and syllabi' },
  { key: 'courses.create', domain: 'Courses', label: 'Create courses', description: 'Create new courses and templates' },
  { key: 'courses.edit', domain: 'Courses', label: 'Edit courses', description: 'Edit course metadata, sections, and lessons' },
  { key: 'courses.publish', domain: 'Courses', label: 'Publish courses', description: 'Publish or unpublish courses' },
  { key: 'courses.delete', domain: 'Courses', label: 'Delete courses', description: 'Archive or delete courses' },
  { key: 'courses.templates.manage', domain: 'Courses', label: 'Manage course templates', description: 'Create and edit reusable course templates' },
  // Enrollments
  { key: 'enrollments.view', domain: 'Enrollments', label: 'View enrollments', description: 'View course rosters and enrollment status' },
  { key: 'enrollments.manage', domain: 'Enrollments', label: 'Manage enrollments', description: 'Enroll, approve, or remove learners' },
  { key: 'enrollments.self', domain: 'Enrollments', label: 'Self-enroll', description: 'Enroll in open or code-protected courses' },
  // Users
  { key: 'users.view', domain: 'Users', label: 'View users', description: 'Browse user directory and profiles' },
  { key: 'users.invite', domain: 'Users', label: 'Invite users', description: 'Send user invitations' },
  { key: 'users.manage', domain: 'Users', label: 'Manage users', description: 'Create and edit user accounts and groups' },
  { key: 'users.suspend', domain: 'Users', label: 'Suspend users', description: 'Activate or suspend user accounts' },
  { key: 'users.delete', domain: 'Users', label: 'Delete users', description: 'Soft-delete user accounts' },
  { key: 'users.import', domain: 'Users', label: 'Bulk import users', description: 'Import users via CSV or OneRoster' },
  // Roles
  { key: 'roles.view', domain: 'Roles', label: 'View roles', description: 'Inspect roles and permission matrices' },
  { key: 'roles.manage', domain: 'Roles', label: 'Manage roles', description: 'Create, duplicate, and edit custom roles' },
  { key: 'roles.assign', domain: 'Roles', label: 'Assign roles', description: 'Assign roles to users at institution, unit, or course scope' },
  // Org structure
  { key: 'org.view', domain: 'Organization', label: 'View org structure', description: 'View organizational hierarchy levels and units' },
  { key: 'org.manage', domain: 'Organization', label: 'Manage org structure', description: 'Configure hierarchy levels and organizational units' },
  { key: 'org.admins.assign', domain: 'Organization', label: 'Assign unit admins', description: 'Assign administrators to organizational units' },
  // Academics
  { key: 'academic.view', domain: 'Academics', label: 'View academics', description: 'View academic years, terms, programs, and cohorts' },
  { key: 'academic.manage', domain: 'Academics', label: 'Manage academics', description: 'Manage academic structure, calendars, and cohorts' },
  { key: 'schedules.manage', domain: 'Academics', label: 'Manage schedules', description: 'Create and edit class timetables' },
  // Assignments
  { key: 'assignments.view', domain: 'Assessments', label: 'View assignments', description: 'View assignment briefs and rubrics' },
  { key: 'assignments.create', domain: 'Assessments', label: 'Create assignments', description: 'Create and edit assignments and rubrics' },
  { key: 'assignments.submit', domain: 'Assessments', label: 'Submit assignments', description: 'Submit assignment responses' },
  { key: 'assignments.grade', domain: 'Assessments', label: 'Grade assignments', description: 'Score submissions and provide feedback' },
  // Quizzes
  { key: 'quizzes.view', domain: 'Assessments', label: 'View quizzes', description: 'View quizzes and exam schedules' },
  { key: 'quizzes.manage', domain: 'Assessments', label: 'Manage quizzes', description: 'Author quizzes and exam policies' },
  { key: 'quizzes.attempt', domain: 'Assessments', label: 'Attempt quizzes', description: 'Take quizzes and examinations' },
  { key: 'quizzes.grade', domain: 'Assessments', label: 'Grade quizzes', description: 'Manually grade essay and open-ended responses' },
  { key: 'question_banks.manage', domain: 'Assessments', label: 'Manage question banks', description: 'Create and import/export question banks' },
  // Grades
  { key: 'grades.view_own', domain: 'Gradebook', label: 'View own grades', description: 'View personal course grades and feedback' },
  { key: 'grades.view', domain: 'Gradebook', label: 'View gradebook', description: 'View student gradebooks' },
  { key: 'grades.edit', domain: 'Gradebook', label: 'Edit grades', description: 'Enter or override gradebook scores' },
  { key: 'grades.export', domain: 'Gradebook', label: 'Export grades', description: 'Export gradebooks to CSV' },
  { key: 'grading_scales.manage', domain: 'Gradebook', label: 'Manage grading scales', description: 'Configure percentage, points, and letter scales' },
  // Communication
  { key: 'discussions.view', domain: 'Communication', label: 'View discussions', description: 'Read discussion boards and announcements' },
  { key: 'discussions.post', domain: 'Communication', label: 'Post in discussions', description: 'Create threads and replies' },
  { key: 'discussions.moderate', domain: 'Communication', label: 'Moderate discussions', description: 'Pin, lock, or hide discussion posts' },
  { key: 'announcements.manage', domain: 'Communication', label: 'Manage announcements', description: 'Publish course or institutional announcements' },
  { key: 'messages.send', domain: 'Communication', label: 'Direct messaging', description: 'Send direct messages to instructors or peers' },
  // Attendance
  { key: 'attendance.view_own', domain: 'Attendance', label: 'View own attendance', description: 'View personal attendance and check in via QR' },
  { key: 'attendance.view', domain: 'Attendance', label: 'View attendance', description: 'View class attendance registers and reports' },
  { key: 'attendance.manage', domain: 'Attendance', label: 'Manage attendance', description: 'Create sessions, mark registers, and configure QR check-ins' },
  // Certificates
  { key: 'certificates.view_own', domain: 'Credentials', label: 'View own certificates', description: 'View and download earned certificates and badges' },
  { key: 'certificates.manage', domain: 'Credentials', label: 'Manage certificate templates', description: 'Design templates and badges' },
  { key: 'certificates.issue', domain: 'Credentials', label: 'Issue certificates', description: 'Issue certificates and badges to learners' },
  { key: 'certificates.revoke', domain: 'Credentials', label: 'Revoke certificates', description: 'Revoke issued certificates' },
  // Analytics & Reports
  { key: 'analytics.view_own', domain: 'Analytics', label: 'View personal analytics', description: 'View personal learning trends' },
  { key: 'analytics.view_course', domain: 'Analytics', label: 'View course analytics', description: 'View course engagement and at-risk learner analytics' },
  { key: 'analytics.view_institution', domain: 'Analytics', label: 'View institution analytics', description: 'View institution-wide analytics' },
  { key: 'reports.view', domain: 'Analytics', label: 'View reports', description: 'Access operational reports' },
  { key: 'reports.export', domain: 'Analytics', label: 'Export reports', description: 'Export CSV and printable PDF reports' },
  // Config & Branding
  { key: 'branding.manage', domain: 'Configuration', label: 'Manage branding', description: 'Configure logos, theme colors, typography, and custom CSS' },
  { key: 'settings.view', domain: 'Configuration', label: 'View settings', description: 'View institutional settings and inheritance' },
  { key: 'settings.manage', domain: 'Configuration', label: 'Manage settings', description: 'Edit institutional configuration and terminology' },
  { key: 'customization.manage', domain: 'Configuration', label: 'Manage customization', description: 'Configure custom profile fields, menus, and widgets' },
  // Integrations & Plugins
  { key: 'integrations.manage', domain: 'Extensibility', label: 'Manage integrations', description: 'Configure SSO, SMTP, S3, and LTI tools' },
  { key: 'plugins.manage', domain: 'Extensibility', label: 'Manage plugins', description: 'Enable, disable, and configure plugins' },
  { key: 'api_keys.manage', domain: 'Extensibility', label: 'Manage API keys', description: 'Create and revoke REST API keys' },
  { key: 'webhooks.manage', domain: 'Extensibility', label: 'Manage webhooks', description: 'Configure outbound event webhooks' },
  // Security & Audit
  { key: 'security.manage', domain: 'Security', label: 'Manage security policies', description: 'Configure MFA, password, and session policies' },
  { key: 'audit.view', domain: 'Security', label: 'View audit logs', description: 'Inspect administrative and permission audit logs' },
  { key: 'backups.manage', domain: 'Security', label: 'Manage backups & maintenance', description: 'Trigger data exports and maintenance mode' },
  // Platform
  { key: 'platform.institutions.manage', domain: 'Platform', label: 'Manage institutions', description: 'Create, suspend, and configure tenant institutions' },
  { key: 'platform.users.manage', domain: 'Platform', label: 'Manage platform users', description: 'Manage global platform operators' },
  { key: 'platform.settings.manage', domain: 'Platform', label: 'Manage global settings', description: 'Configure global platform defaults' },
  { key: 'platform.health.view', domain: 'Platform', label: 'View platform health', description: 'Monitor system health and background jobs' },
  { key: 'platform.audit.view', domain: 'Platform', label: 'View global audit logs', description: 'Inspect cross-platform audit events' },
];

const ALL_INSTITUTION_PERMS = PERMISSION_CATALOG.filter((p) => !p.key.startsWith('platform.')).map((p) => p.key);
const ALL_PLATFORM_PERMS = PERMISSION_CATALOG.map((p) => p.key);

export interface RoleTemplateDef {
  key: string;
  name: string;
  description: string;
  tier: 'platform' | 'institution' | 'teaching' | 'learning';
  scopeLevel: 'platform' | 'institution' | 'org_unit' | 'course';
  permissions: string[];
}

export const PLATFORM_ROLE_TEMPLATES: RoleTemplateDef[] = [
  {
    key: 'platform_super_admin',
    name: 'Platform Super Administrator',
    description: 'Unrestricted global platform and multi-tenant control.',
    tier: 'platform',
    scopeLevel: 'platform',
    permissions: ALL_PLATFORM_PERMS,
  },
  {
    key: 'platform_admin',
    name: 'Platform Administrator',
    description: 'Manage tenant institutions, platform users, and global configuration.',
    tier: 'platform',
    scopeLevel: 'platform',
    permissions: [
      'platform.institutions.manage',
      'platform.users.manage',
      'platform.settings.manage',
      'platform.health.view',
      'platform.audit.view',
    ],
  },
  {
    key: 'platform_support_operator',
    name: 'Platform Support Operator',
    description: 'Read-only platform health and global audit inspection.',
    tier: 'platform',
    scopeLevel: 'platform',
    permissions: ['platform.health.view', 'platform.audit.view'],
  },
];

export const INSTITUTION_ROLE_TEMPLATES: RoleTemplateDef[] = [
  {
    key: 'institution_owner',
    name: 'Institution Owner',
    description: 'Full control over all institutional settings, data, security, and users.',
    tier: 'institution',
    scopeLevel: 'institution',
    permissions: ALL_INSTITUTION_PERMS,
  },
  {
    key: 'institution_admin',
    name: 'Institution Administrator',
    description: 'Comprehensive administration of users, academics, courses, branding, and operations.',
    tier: 'institution',
    scopeLevel: 'institution',
    permissions: ALL_INSTITUTION_PERMS,
  },
  {
    key: 'academic_admin',
    name: 'Academic Administrator',
    description: 'Manage academic periods, programs, courses, enrollments, scales, and certificates.',
    tier: 'institution',
    scopeLevel: 'institution',
    permissions: [
      'academic.view', 'academic.manage', 'schedules.manage', 'org.view',
      'courses.view', 'courses.create', 'courses.edit', 'courses.publish', 'courses.templates.manage',
      'enrollments.view', 'enrollments.manage', 'grades.view', 'grades.export', 'grading_scales.manage',
      'attendance.view', 'certificates.manage', 'certificates.issue', 'certificates.revoke',
      'analytics.view_institution', 'reports.view', 'reports.export', 'users.view',
    ],
  },
  {
    key: 'department_admin',
    name: 'Department Administrator',
    description: 'Administer courses, enrollments, and reporting within an assigned organizational unit.',
    tier: 'institution',
    scopeLevel: 'org_unit',
    permissions: [
      'org.view', 'academic.view', 'courses.view', 'courses.create', 'courses.edit', 'courses.publish',
      'enrollments.view', 'enrollments.manage', 'users.view', 'users.invite',
      'grades.view', 'attendance.view', 'analytics.view_course', 'reports.view',
    ],
  },
  {
    key: 'faculty_admin',
    name: 'Faculty Administrator',
    description: 'Oversight of faculty units, course approvals, schedules, and analytics.',
    tier: 'institution',
    scopeLevel: 'org_unit',
    permissions: [
      'org.view', 'org.admins.assign', 'academic.view', 'academic.manage', 'schedules.manage',
      'courses.view', 'courses.create', 'courses.edit', 'courses.publish',
      'enrollments.view', 'enrollments.manage', 'users.view', 'grades.view',
      'analytics.view_institution', 'reports.view', 'reports.export',
    ],
  },
  {
    key: 'registrar',
    name: 'Registrar',
    description: 'Manage user directory, bulk imports, enrollments, academic terms, and transcripts.',
    tier: 'institution',
    scopeLevel: 'institution',
    permissions: [
      'users.view', 'users.invite', 'users.manage', 'users.import',
      'academic.view', 'academic.manage', 'enrollments.view', 'enrollments.manage',
      'grades.view', 'grades.export', 'certificates.issue', 'certificates.revoke', 'reports.view', 'reports.export',
    ],
  },
  {
    key: 'examination_controller',
    name: 'Examination Controller',
    description: 'Oversee quizzes, question banks, exam policies, grading scales, and grade audits.',
    tier: 'institution',
    scopeLevel: 'institution',
    permissions: [
      'quizzes.view', 'quizzes.manage', 'quizzes.grade', 'question_banks.manage',
      'assignments.view', 'assignments.grade', 'grades.view', 'grades.edit', 'grades.export',
      'grading_scales.manage', 'audit.view', 'reports.view', 'reports.export',
    ],
  },
  {
    key: 'finance_admin',
    name: 'Finance Administrator',
    description: 'Manage enrollment approvals, payment integrations, and operational reports.',
    tier: 'institution',
    scopeLevel: 'institution',
    permissions: ['enrollments.view', 'enrollments.manage', 'users.view', 'reports.view', 'reports.export', 'integrations.manage'],
  },
  {
    key: 'it_admin',
    name: 'IT Administrator',
    description: 'Configure SSO, SMTP, storage, plugins, API keys, webhooks, security, and backups.',
    tier: 'institution',
    scopeLevel: 'institution',
    permissions: [
      'users.view', 'users.manage', 'users.suspend', 'roles.view', 'integrations.manage',
      'plugins.manage', 'api_keys.manage', 'webhooks.manage', 'security.manage', 'audit.view',
      'backups.manage', 'settings.view', 'settings.manage',
    ],
  },
  // Teaching tier
  {
    key: 'instructor',
    name: 'Instructor',
    description: 'Author courses, manage assignments and quizzes, grade learners, take attendance, and view analytics.',
    tier: 'teaching',
    scopeLevel: 'course',
    permissions: [
      'courses.view', 'courses.create', 'courses.edit', 'courses.publish', 'courses.templates.manage',
      'enrollments.view', 'enrollments.manage', 'assignments.view', 'assignments.create', 'assignments.grade',
      'quizzes.view', 'quizzes.manage', 'quizzes.grade', 'question_banks.manage',
      'grades.view', 'grades.edit', 'grades.export',
      'discussions.view', 'discussions.post', 'discussions.moderate', 'announcements.manage', 'messages.send',
      'attendance.view', 'attendance.manage', 'schedules.manage', 'certificates.issue',
      'analytics.view_course', 'reports.view', 'users.view',
    ],
  },
  {
    key: 'co_instructor',
    name: 'Co-Instructor',
    description: 'Collaborate on course editing, assessments, grading, discussions, and attendance.',
    tier: 'teaching',
    scopeLevel: 'course',
    permissions: [
      'courses.view', 'courses.edit', 'courses.publish', 'enrollments.view',
      'assignments.view', 'assignments.create', 'assignments.grade',
      'quizzes.view', 'quizzes.manage', 'quizzes.grade', 'question_banks.manage',
      'grades.view', 'grades.edit', 'discussions.view', 'discussions.post', 'discussions.moderate',
      'announcements.manage', 'messages.send', 'attendance.view', 'attendance.manage', 'analytics.view_course',
    ],
  },
  {
    key: 'teaching_assistant',
    name: 'Teaching Assistant',
    description: 'Grade assignments and quizzes, moderate discussions, and take attendance.',
    tier: 'teaching',
    scopeLevel: 'course',
    permissions: [
      'courses.view', 'enrollments.view', 'assignments.view', 'assignments.grade',
      'quizzes.view', 'quizzes.grade', 'grades.view', 'grades.edit',
      'discussions.view', 'discussions.post', 'discussions.moderate', 'messages.send',
      'attendance.view', 'attendance.manage',
    ],
  },
  {
    key: 'course_designer',
    name: 'Course Designer',
    description: 'Build curriculum structure, lessons, reusable blocks, templates, and question banks.',
    tier: 'teaching',
    scopeLevel: 'course',
    permissions: [
      'courses.view', 'courses.create', 'courses.edit', 'courses.templates.manage',
      'assignments.view', 'assignments.create', 'quizzes.view', 'quizzes.manage', 'question_banks.manage',
    ],
  },
  {
    key: 'grader',
    name: 'Grader',
    description: 'Evaluate assignment submissions and quiz responses and record grades.',
    tier: 'teaching',
    scopeLevel: 'course',
    permissions: [
      'courses.view', 'assignments.view', 'assignments.grade',
      'quizzes.view', 'quizzes.grade', 'grades.view', 'grades.edit',
    ],
  },
  // Learning tier
  {
    key: 'student',
    name: 'Student',
    description: 'Learn in enrolled courses, submit work, attempt quizzes, track grades, and earn certificates.',
    tier: 'learning',
    scopeLevel: 'institution',
    permissions: [
      'courses.view', 'enrollments.self', 'assignments.view', 'assignments.submit',
      'quizzes.view', 'quizzes.attempt', 'grades.view_own',
      'discussions.view', 'discussions.post', 'messages.send',
      'attendance.view_own', 'certificates.view_own', 'analytics.view_own', 'academic.view',
    ],
  },
  {
    key: 'guest_learner',
    name: 'Guest Learner',
    description: 'Browse public courses and read preview lessons and discussions.',
    tier: 'learning',
    scopeLevel: 'course',
    permissions: ['courses.view', 'discussions.view'],
  },
  {
    key: 'parent_guardian',
    name: 'Parent or Guardian',
    description: 'View linked learner attendance, schedules, announcements, and grades.',
    tier: 'learning',
    scopeLevel: 'institution',
    permissions: ['courses.view', 'grades.view_own', 'attendance.view_own', 'academic.view', 'discussions.view'],
  },
  {
    key: 'external_reviewer',
    name: 'External Reviewer',
    description: 'Read-only quality audit of curriculum, rubrics, and course structure.',
    tier: 'learning',
    scopeLevel: 'course',
    permissions: ['courses.view', 'assignments.view', 'quizzes.view', 'reports.view'],
  },
];

export const SETTING_CATALOG: Array<{
  key: string;
  category: string;
  label: string;
  description: string;
  valueType: 'boolean' | 'string' | 'number' | 'json';
  defaultValue: unknown;
  allowInstitutionOverride?: boolean;
  allowOrgUnitOverride?: boolean;
  allowCourseOverride?: boolean;
}> = [
  {
    key: 'catalog.public_enabled',
    category: 'General',
    label: 'Enable public course catalog',
    description: 'Allow visitors without an account to browse public courses at /catalog.',
    valueType: 'boolean',
    defaultValue: true,
    allowCourseOverride: false,
  },
  {
    key: 'registration.self_signup_enabled',
    category: 'Authentication',
    label: 'Allow self-registration',
    description: 'Permit new learners to register directly on the login/registration pages.',
    valueType: 'boolean',
    defaultValue: true,
    allowOrgUnitOverride: false,
    allowCourseOverride: false,
  },
  {
    key: 'security.mfa_required_for_admins',
    category: 'Security',
    label: 'Require MFA for administrators',
    description: 'Require TOTP multi-factor authentication for administrative roles.',
    valueType: 'boolean',
    defaultValue: false,
    allowCourseOverride: false,
  },
  {
    key: 'security.session_ttl_hours',
    category: 'Security',
    label: 'Session duration (hours)',
    description: 'Number of hours before an authenticated session expires.',
    valueType: 'number',
    defaultValue: 72,
    allowOrgUnitOverride: false,
    allowCourseOverride: false,
  },
  {
    key: 'storage.max_upload_mb',
    category: 'Storage',
    label: 'Max file upload size (MB)',
    description: 'Maximum size allowed for lesson materials and assignment submissions.',
    valueType: 'number',
    defaultValue: 25,
  },
  {
    key: 'terminology.course_label',
    category: 'Terminology',
    label: 'Course terminology label',
    description: 'Display label for courses (e.g., Course, Module, Workshop, Training Track).',
    valueType: 'string',
    defaultValue: 'Course',
  },
  {
    key: 'terminology.learner_label',
    category: 'Terminology',
    label: 'Learner terminology label',
    description: 'Display label for learners (e.g., Student, Trainee, Employee, Candidate).',
    valueType: 'string',
    defaultValue: 'Student',
  },
  {
    key: 'terminology.instructor_label',
    category: 'Terminology',
    label: 'Instructor terminology label',
    description: 'Display label for educators (e.g., Instructor, Professor, Facilitator, Mentor).',
    valueType: 'string',
    defaultValue: 'Instructor',
  },
  {
    key: 'attendance.min_threshold_percent',
    category: 'Attendance',
    label: 'Minimum attendance threshold (%)',
    description: 'Threshold below which absence alerts and at-risk flags trigger.',
    valueType: 'number',
    defaultValue: 75,
  },
  {
    key: 'grading.pass_threshold_percent',
    category: 'Grading',
    label: 'Default pass threshold (%)',
    description: 'Minimum percentage required to pass assessments unless overridden.',
    valueType: 'number',
    defaultValue: 50,
  },
  {
    key: 'localization.date_format',
    category: 'Localization',
    label: 'Date display format',
    description: 'Preferred date format string (e.g., MMM d, yyyy or yyyy-MM-dd).',
    valueType: 'string',
    defaultValue: 'MMM d, yyyy',
  },
  {
    key: 'data.retention_days',
    category: 'Data Retention',
    label: 'Audit & event retention (days)',
    description: 'Retention period for learning events and audit logs (0 = indefinite).',
    valueType: 'number',
    defaultValue: 365,
    allowCourseOverride: false,
  },
];

export const BUILTIN_PLUGINS = [
  {
    id: 'local-storage',
    name: 'Local Filesystem Storage',
    version: '1.0.0',
    category: 'Storage',
    description: 'Stores uploaded assets securely on the host filesystem.',
    permissionsJson: ['files.read', 'files.write'],
    settingsSchemaJson: [{ key: 'basePath', label: 'Storage directory', type: 'text' as const, default: './.data/uploads' }],
    isCore: true,
  },
  {
    id: 's3-storage',
    name: 'S3 / MinIO Object Storage',
    version: '1.0.0',
    category: 'Storage',
    description: 'S3-compatible object storage adapter for AWS S3, MinIO, and R2.',
    permissionsJson: ['files.read', 'files.write'],
    settingsSchemaJson: [
      { key: 'endpoint', label: 'Endpoint URL', type: 'text' as const },
      { key: 'bucket', label: 'Bucket name', type: 'text' as const },
    ],
    isCore: false,
  },
  {
    id: 'smtp-mailer',
    name: 'SMTP Email Transport',
    version: '1.0.0',
    category: 'Notifications',
    description: 'Transactional email delivery for invitations, password resets, and notifications.',
    permissionsJson: ['email.send'],
    settingsSchemaJson: [
      { key: 'host', label: 'SMTP Host', type: 'text' as const },
      { key: 'port', label: 'SMTP Port', type: 'number' as const, default: 587 },
    ],
    isCore: true,
  },
  {
    id: 'qr-attendance',
    name: 'QR Code Attendance Check-in',
    version: '1.0.0',
    category: 'Attendance',
    description: 'Time-limited QR token check-in module for classroom and live sessions.',
    permissionsJson: ['attendance.sessions.read', 'attendance.records.write'],
    settingsSchemaJson: [{ key: 'tokenValidityMinutes', label: 'QR Validity (minutes)', type: 'number' as const, default: 15 }],
    isCore: false,
  },
  {
    id: 'scorm-runtime',
    name: 'SCORM 1.2 / 2004 Runtime Bridge',
    version: '1.0.0',
    category: 'Learning Activities',
    description: 'Sandboxed iframe runtime persisting SCORM CMI completion and scores.',
    permissionsJson: ['lesson_progress.write'],
    settingsSchemaJson: [],
    isCore: false,
  },
  {
    id: 'lti-1-3',
    name: 'LTI 1.3 & Advantage Connector',
    version: '1.0.0',
    category: 'External Learning Tools',
    description: 'OIDC/JWT tool launches and Assignment & Grade Services integration.',
    permissionsJson: ['lti.launch', 'grades.write'],
    settingsSchemaJson: [],
    isCore: false,
  },
  {
    id: 'oneroster-csv',
    name: 'OneRoster 1.2 CSV Exchange',
    version: '1.0.0',
    category: 'Interoperability',
    description: 'Bulk import and export of organizations, users, courses, and enrollments.',
    permissionsJson: ['users.import', 'courses.read', 'enrollments.write'],
    settingsSchemaJson: [],
    isCore: false,
  },
  {
    id: 'qti-exchange',
    name: 'QTI 3.0 Assessment Importer/Exporter',
    version: '1.0.0',
    category: 'Assessments',
    description: 'Portable XML import and export for question banks.',
    permissionsJson: ['question_banks.read', 'question_banks.write'],
    settingsSchemaJson: [],
    isCore: false,
  },
  {
    id: 'open-badges-3',
    name: 'Open Badges 3.0 Verifiable Export',
    version: '1.0.0',
    category: 'Credentials',
    description: 'Exports awarded institutional badges as JSON-LD verifiable credentials.',
    permissionsJson: ['badges.read'],
    settingsSchemaJson: [],
    isCore: false,
  },
  {
    id: 'webhooks',
    name: 'Outbound Webhooks Engine',
    version: '1.0.0',
    category: 'Integrations',
    description: 'HMAC-signed HTTP event delivery for enrollment, grade, and completion events.',
    permissionsJson: ['events.subscribe'],
    settingsSchemaJson: [],
    isCore: false,
  },
];

let globalCatalogBootstrapped = false;

export async function ensureGlobalCatalogs(db: AcedraDatabase): Promise<void> {
  if (globalCatalogBootstrapped) {
    const existingPerm = await db.select({ key: permissions.key }).from(permissions).limit(1);
    if (existingPerm.length > 0) return;
  }

  for (const perm of PERMISSION_CATALOG) {
    await db
      .insert(permissions)
      .values(perm)
      .onConflictDoNothing({ target: permissions.key });
  }

  for (const setting of SETTING_CATALOG) {
    await db
      .insert(settingDefinitions)
      .values({
        key: setting.key,
        category: setting.category,
        label: setting.label,
        description: setting.description,
        valueType: setting.valueType,
        defaultValue: setting.defaultValue,
        allowInstitutionOverride: setting.allowInstitutionOverride ?? true,
        allowOrgUnitOverride: setting.allowOrgUnitOverride ?? true,
        allowCourseOverride: setting.allowCourseOverride ?? true,
      })
      .onConflictDoNothing({ target: settingDefinitions.key });
  }

  for (const plugin of BUILTIN_PLUGINS) {
    await db
      .insert(plugins)
      .values(plugin)
      .onConflictDoNothing({ target: plugins.id });
  }

  // Ensure platform roles exist (institutionId IS NULL)
  const existingPlatformRoles = await db
    .select({ id: roles.id, key: roles.key })
    .from(roles)
    .where(eq(roles.tier, 'platform'));

  const existingKeys = new Set(existingPlatformRoles.map((r) => r.key));
  for (const tpl of PLATFORM_ROLE_TEMPLATES) {
    if (existingKeys.has(tpl.key)) continue;
    const [inserted] = await db
      .insert(roles)
      .values({
        institutionId: null,
        key: tpl.key,
        name: tpl.name,
        description: tpl.description,
        tier: tpl.tier,
        scopeLevel: tpl.scopeLevel,
        isSystemDefault: true,
      })
      .returning({ id: roles.id });

    if (inserted) {
      for (const permKey of tpl.permissions) {
        await db
          .insert(rolePermissions)
          .values({ roleId: inserted.id, permissionKey: permKey })
          .onConflictDoNothing();
      }
    }
  }

  globalCatalogBootstrapped = true;
}

export async function seedInstitutionDefaults(
  db: AcedraDatabase,
  institutionId: string,
  institutionName: string,
): Promise<Map<string, string>> {
  await ensureGlobalCatalogs(db);

  // 1. Default branding
  await db
    .insert(brandingConfigs)
    .values({
      institutionId,
      displayName: institutionName,
      tagline: 'Learning infrastructure, built for everyone.',
      homepageHeadline: `Welcome to ${institutionName}`,
      homepageSubtitle: 'Explore courses, track progress, and collaborate with instructors.',
      footerText: 'Powered by Acedra LMS',
    })
    .onConflictDoNothing({ target: brandingConfigs.institutionId });

  // 2. Default 18 institutional/teaching/learning role templates
  const roleKeyToId = new Map<string, string>();
  const existingRoles = await db
    .select({ id: roles.id, key: roles.key })
    .from(roles)
    .where(eq(roles.institutionId, institutionId));
  for (const r of existingRoles) {
    roleKeyToId.set(r.key, r.id);
  }

  for (const tpl of INSTITUTION_ROLE_TEMPLATES) {
    if (roleKeyToId.has(tpl.key)) continue;
    const [created] = await db
      .insert(roles)
      .values({
        institutionId,
        key: tpl.key,
        name: tpl.name,
        description: tpl.description,
        tier: tpl.tier,
        scopeLevel: tpl.scopeLevel,
        isSystemDefault: true,
      })
      .returning({ id: roles.id });

    if (created) {
      roleKeyToId.set(tpl.key, created.id);
      for (const permKey of tpl.permissions) {
        await db
          .insert(rolePermissions)
          .values({ roleId: created.id, permissionKey: permKey })
          .onConflictDoNothing();
      }
    }
  }

  // 3. Default grading scale
  const existingScales = await db
    .select({ id: gradingScales.id })
    .from(gradingScales)
    .where(eq(gradingScales.institutionId, institutionId))
    .limit(1);

  if (existingScales.length === 0) {
    await db.insert(gradingScales).values({
      institutionId,
      name: 'Standard Percentage & Letter Scale',
      scaleType: 'letter',
      isDefault: true,
      bandsJson: [
        { label: 'A', minPercent: 90, maxPercent: 100, gpaPoints: 4.0 },
        { label: 'B', minPercent: 80, maxPercent: 89.99, gpaPoints: 3.0 },
        { label: 'C', minPercent: 70, maxPercent: 79.99, gpaPoints: 2.0 },
        { label: 'D', minPercent: 60, maxPercent: 69.99, gpaPoints: 1.0 },
        { label: 'F', minPercent: 0, maxPercent: 59.99, gpaPoints: 0.0 },
      ],
    });
  }

  // 4. Default certificate template
  const existingCertTpl = await db
    .select({ id: certificateTemplates.id })
    .from(certificateTemplates)
    .where(eq(certificateTemplates.institutionId, institutionId))
    .limit(1);

  if (existingCertTpl.length === 0) {
    await db.insert(certificateTemplates).values({
      institutionId,
      name: 'Default Completion Certificate',
      titleText: 'Certificate of Completion',
      subtitleText: 'This certifies that',
      bodyTemplate: 'has successfully fulfilled the completion requirements for {{courseTitle}} on {{issuedDate}}.',
      signatoryName: 'Academic Leadership',
      signatoryTitle: institutionName,
    });
  }

  // 5. Enable built-in plugins for institution
  for (const plugin of BUILTIN_PLUGINS) {
    await db
      .insert(institutionPlugins)
      .values({
        institutionId,
        pluginId: plugin.id,
        enabled: true,
        configJson: {},
      })
      .onConflictDoNothing();
  }

  // 6. Seed default notification policies & email templates
  await seedInstitutionEmailDefaults(db, institutionId);

  return roleKeyToId;
}
