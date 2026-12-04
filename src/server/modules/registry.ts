import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { institutionModules } from '@/server/db/schema';
import { cacheGet, cacheInvalidatePrefix, cacheSet } from '@/server/cache';

export type ModuleCategory =
  | 'Learning'
  | 'Academic Management'
  | 'Assessments'
  | 'Classroom Operations'
  | 'Communication'
  | 'Credentials'
  | 'Insights'
  | 'Integrations'
  | 'Additional Features';

export interface ModuleDefinition {
  key: string;
  name: string;
  category: ModuleCategory;
  description: string;
  isCore?: boolean;
  dependsOn: string[];
}

export const MODULE_CATALOG: ModuleDefinition[] = [
  // Learning
  { key: 'courses', name: 'Course Management', category: 'Learning', description: 'Core course directory and configuration.', isCore: true, dependsOn: [] },
  { key: 'course_authoring', name: 'Course Authoring Studio', category: 'Learning', description: 'Drag-and-drop modules, lessons, and versioning.', isCore: true, dependsOn: ['courses'] },
  { key: 'lesson_player', name: 'Lesson Player', category: 'Learning', description: 'Distraction-free learner playback and notes.', isCore: true, dependsOn: ['courses'] },
  { key: 'learning_progress', name: 'Learning Progress Tracking', category: 'Learning', description: 'Lesson completion and progress percentages.', isCore: true, dependsOn: ['courses'] },
  { key: 'course_catalog', name: 'Course Catalog', category: 'Learning', description: 'Browsable institutional course discovery.', dependsOn: ['courses'] },

  // Academic Management
  { key: 'academic_years', name: 'Academic Years', category: 'Academic Management', description: 'Multi-year academic cycle management.', dependsOn: [] },
  { key: 'terms', name: 'Semesters & Terms', category: 'Academic Management', description: 'Semesters, terms, quarters, intakes, and batches.', dependsOn: ['academic_years'] },
  { key: 'departments', name: 'Departments & Org Structure', category: 'Academic Management', description: 'Flexible organizational hierarchy units.', dependsOn: [] },
  { key: 'programs', name: 'Programs', category: 'Academic Management', description: 'Degree and training program definitions.', dependsOn: [] },
  { key: 'cohorts', name: 'Batches & Cohorts', category: 'Academic Management', description: 'Learner cohort and class group management.', dependsOn: [] },

  // Assessments
  { key: 'assignments', name: 'Assignments', category: 'Assessments', description: 'Coursework briefs, submissions, and deadlines.', dependsOn: ['courses'] },
  { key: 'quizzes', name: 'Quizzes', category: 'Assessments', description: 'Interactive timed and untimed quizzes.', dependsOn: ['courses'] },
  { key: 'examinations', name: 'Examinations', category: 'Assessments', description: 'Formal examination policies and schedules.', dependsOn: ['quizzes'] },
  { key: 'question_banks', name: 'Question Banks', category: 'Assessments', description: 'Reusable multi-format question pools.', dependsOn: ['quizzes'] },
  { key: 'gradebook', name: 'Gradebook', category: 'Assessments', description: 'Weighted categories, scales, and grade history.', dependsOn: ['assignments'] },
  { key: 'rubrics', name: 'Rubrics', category: 'Assessments', description: 'Criteria-based grading rubrics.', dependsOn: ['assignments'] },

  // Classroom Operations
  { key: 'attendance', name: 'Attendance', category: 'Classroom Operations', description: 'Class registers and attendance thresholds.', dependsOn: ['courses'] },
  { key: 'class_scheduling', name: 'Class Scheduling', category: 'Classroom Operations', description: 'Online and offline class timetables.', dependsOn: ['courses'] },
  { key: 'calendar', name: 'Academic Calendar', category: 'Classroom Operations', description: 'Institutional events and assessment deadlines.', dependsOn: [] },
  { key: 'live_classes', name: 'Live Class Integration', category: 'Classroom Operations', description: 'Live meeting links and virtual classroom activities.', dependsOn: ['courses'] },

  // Communication
  { key: 'announcements', name: 'Announcements', category: 'Communication', description: 'Course and institutional announcements.', dependsOn: [] },
  { key: 'discussions', name: 'Discussion Forums', category: 'Communication', description: 'Moderated class and course discussion threads.', dependsOn: ['courses'] },
  { key: 'messaging', name: 'Direct Messaging', category: 'Communication', description: 'Private instructor-learner message threads.', dependsOn: [] },
  { key: 'email_notifications', name: 'Email Notifications', category: 'Communication', description: 'SMTP delivery, templates, and policies.', dependsOn: [] },

  // Credentials
  { key: 'certificates', name: 'Certificate Management', category: 'Credentials', description: 'Templates, PDF generation, and issuance rules.', dependsOn: ['courses'] },
  { key: 'certificate_verification', name: 'Certificate Verification', category: 'Credentials', description: 'Public verification portal and QR checks.', dependsOn: ['certificates'] },
  { key: 'badges', name: 'Badges', category: 'Credentials', description: 'Milestone and achievement badges.', dependsOn: ['courses'] },
  { key: 'open_badges', name: 'Open Badges 3.0', category: 'Credentials', description: 'W3C Verifiable Credential JSON-LD export.', dependsOn: ['badges'] },

  // Insights
  { key: 'analytics', name: 'Analytics', category: 'Insights', description: 'Course and institutional metrics.', dependsOn: ['courses'] },
  { key: 'reports', name: 'Reports & Exports', category: 'Insights', description: 'CSV and printable compliance exports.', dependsOn: ['analytics'] },
  { key: 'student_engagement', name: 'Student Engagement', category: 'Insights', description: 'At-risk learner identification.', dependsOn: ['analytics'] },
  { key: 'learning_analytics', name: 'Learning Analytics', category: 'Insights', description: 'Event-level activity breakdowns.', dependsOn: ['analytics'] },

  // Integrations
  { key: 'lti', name: 'LTI 1.3', category: 'Integrations', description: 'External learning tools and JWKS.', dependsOn: ['courses'] },
  { key: 'scorm', name: 'SCORM 1.2 / 2004', category: 'Integrations', description: 'SCORM CMI runtime bridge.', dependsOn: ['courses'] },
  { key: 'qti', name: 'QTI 3.0 Exchange', category: 'Integrations', description: 'Portable assessment XML import/export.', dependsOn: ['question_banks'] },
  { key: 'oneroster', name: 'OneRoster 1.2', category: 'Integrations', description: 'SIS roster CSV exchange.', dependsOn: ['courses'] },
  { key: 'common_cartridge', name: 'Common Cartridge', category: 'Integrations', description: 'Portable course structure export/import.', dependsOn: ['courses'] },
  { key: 'external_api', name: 'External API & Webhooks', category: 'Integrations', description: 'REST API keys and outbound webhooks.', dependsOn: [] },

  // Additional Features
  { key: 'custom_plugins', name: 'Custom Plugins', category: 'Additional Features', description: 'Upload and run isolated plugin packages.', dependsOn: [] },
  { key: 'public_catalog', name: 'Public Course Catalog', category: 'Additional Features', description: 'Unauthenticated public course showcase.', dependsOn: ['course_catalog'] },
  { key: 'self_registration', name: 'Self-Registration', category: 'Additional Features', description: 'Allow learners to sign up directly.', dependsOn: [] },
  { key: 'parent_portal', name: 'Parent / Guardian Portal', category: 'Additional Features', description: 'Guardian visibility into learner progress.', dependsOn: ['courses'] },
  { key: 'qr_attendance', name: 'QR Attendance', category: 'Additional Features', description: 'Time-limited QR code classroom check-ins.', dependsOn: ['attendance'] },
];

export type ModulePresetKey = 'basic' | 'university' | 'school' | 'corporate' | 'full';

export const MODULE_PRESETS: Record<ModulePresetKey, { label: string; description: string; keys: string[] }> = {
  basic: {
    label: 'Basic LMS',
    description: 'Essential courses, lessons, assignments, quizzes, and announcements.',
    keys: [
      'courses', 'course_authoring', 'lesson_player', 'learning_progress', 'course_catalog',
      'assignments', 'quizzes', 'gradebook', 'announcements', 'discussions', 'email_notifications', 'self_registration',
    ],
  },
  university: {
    label: 'University',
    description: 'Full higher-ed academics, rubrics, exams, attendance, certificates, analytics, and LTI/QTI.',
    keys: MODULE_CATALOG.filter((m) => m.key !== 'parent_portal').map((m) => m.key),
  },
  school: {
    label: 'School',
    description: 'K-12 academics, attendance, parent/guardian portal, calendar, and gradebook.',
    keys: [
      'courses', 'course_authoring', 'lesson_player', 'learning_progress', 'course_catalog',
      'academic_years', 'terms', 'departments', 'cohorts',
      'assignments', 'quizzes', 'question_banks', 'gradebook', 'rubrics',
      'attendance', 'class_scheduling', 'calendar', 'announcements', 'discussions', 'messaging', 'email_notifications',
      'certificates', 'certificate_verification', 'badges', 'analytics', 'reports', 'parent_portal', 'qr_attendance',
    ],
  },
  corporate: {
    label: 'Corporate Training',
    description: 'Divisions, compliance cohorts, SCORM, certificates, badges, analytics, and APIs.',
    keys: [
      'courses', 'course_authoring', 'lesson_player', 'learning_progress', 'course_catalog',
      'departments', 'programs', 'cohorts',
      'assignments', 'quizzes', 'question_banks', 'gradebook',
      'attendance', 'live_classes', 'announcements', 'email_notifications',
      'certificates', 'certificate_verification', 'badges', 'open_badges',
      'analytics', 'reports', 'student_engagement', 'learning_analytics',
      'scorm', 'external_api', 'custom_plugins',
    ],
  },
  full: {
    label: 'Full LMS',
    description: 'All Acedra LMS modules, open standards, and extensibility features enabled.',
    keys: MODULE_CATALOG.map((m) => m.key),
  },
};

export function validateModuleSelection(selectedKeys: string[]): {
  valid: boolean;
  normalized: string[];
  errors: string[];
} {
  const catalogMap = new Map(MODULE_CATALOG.map((m) => [m.key, m]));
  const set = new Set<string>(selectedKeys.filter((k) => catalogMap.has(k)));
  // Core modules always enabled
  for (const mod of MODULE_CATALOG) {
    if (mod.isCore) set.add(mod.key);
  }
  const errors: string[] = [];
  for (const key of set) {
    const def = catalogMap.get(key)!;
    for (const dep of def.dependsOn) {
      if (!set.has(dep)) {
        const depDef = catalogMap.get(dep);
        errors.push(`"${def.name}" requires "${depDef?.name ?? dep}" to be enabled.`);
      }
    }
  }
  return { valid: errors.length === 0, normalized: Array.from(set), errors };
}

export function canDisableModule(
  moduleKey: string,
  currentlyEnabled: Set<string>,
): { allowed: boolean; reason?: string; blockedBy?: string[] } {
  const def = MODULE_CATALOG.find((m) => m.key === moduleKey);
  if (!def) return { allowed: false, reason: 'Unknown module' };
  if (def.isCore) {
    return { allowed: false, reason: `${def.name} is a core platform module and cannot be disabled.` };
  }
  const dependents = MODULE_CATALOG.filter(
    (m) => m.key !== moduleKey && currentlyEnabled.has(m.key) && m.dependsOn.includes(moduleKey),
  );
  if (dependents.length > 0) {
    return {
      allowed: false,
      reason: `Cannot disable "${def.name}" while dependent modules are active: ${dependents.map((d) => d.name).join(', ')}.`,
      blockedBy: dependents.map((d) => d.key),
    };
  }
  return { allowed: true };
}

export async function provisionInstitutionModules(institutionId: string, enabledKeys: string[]) {
  const db = getDb();
  const enabledSet = new Set(validateModuleSelection(enabledKeys).normalized);
  for (const mod of MODULE_CATALOG) {
    await db
      .insert(institutionModules)
      .values({
        institutionId,
        moduleKey: mod.key,
        enabled: mod.isCore ? true : enabledSet.has(mod.key),
      })
      .onConflictDoNothing();
  }
  cacheInvalidatePrefix(`modules:${institutionId}`);
}

export async function getEnabledModulesMap(institutionId: string): Promise<Record<string, boolean>> {
  const cacheKey = `modules:${institutionId}`;
  const cached = cacheGet<Record<string, boolean>>(cacheKey);
  if (cached) return cached;

  const db = getDb();
  const rows = await db
    .select()
    .from(institutionModules)
    .where(eq(institutionModules.institutionId, institutionId));

  // Backward compatibility: if an institution pre-dates institution_modules, default all catalog modules to enabled
  const map: Record<string, boolean> = {};
  if (rows.length === 0) {
    for (const m of MODULE_CATALOG) map[m.key] = true;
  } else {
    const dbMap = new Map(rows.map((r) => [r.moduleKey, r.enabled]));
    for (const m of MODULE_CATALOG) {
      map[m.key] = m.isCore ? true : (dbMap.get(m.key) ?? true);
    }
  }

  cacheSet(cacheKey, map, 20_000);
  return map;
}

export async function isModuleEnabled(institutionId: string | null | undefined, moduleKey: string): Promise<boolean> {
  if (!institutionId) return true;
  const map = await getEnabledModulesMap(institutionId);
  return map[moduleKey] !== false;
}

export async function requireModuleEnabled(
  institutionId: string | null | undefined,
  moduleKey: string,
): Promise<NextResponse | null> {
  if (await isModuleEnabled(institutionId, moduleKey)) return null;
  const def = MODULE_CATALOG.find((m) => m.key === moduleKey);
  return NextResponse.json(
    { error: `Module "${def?.name ?? moduleKey}" is disabled for this institution.` },
    { status: 403 },
  );
}
