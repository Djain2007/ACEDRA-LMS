import {
  pgTable,
  uuid,
  text,
  boolean,
  integer,
  timestamp,
  jsonb,
  uniqueIndex,
  index,
} from 'drizzle-orm/pg-core';
import { institutions } from './institutions';
import { courses } from './courses';
import { users } from './auth';

export const classSchedules = pgTable(
  'class_schedules',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id, { onDelete: 'cascade' }),
    courseId: uuid('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    instructorId: uuid('instructor_id').references(() => users.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    deliveryType: text('delivery_type').notNull().default('online'), // online | offline | hybrid
    locationOrUrl: text('location_or_url'),
    dayOfWeek: integer('day_of_week'), // 0=Sun..6=Sat
    startTime: text('start_time').notNull(), // HH:mm
    endTime: text('end_time').notNull(),
    startsOn: timestamp('starts_on', { withTimezone: true }),
    endsOn: timestamp('ends_on', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('class_schedules_inst_course_idx').on(table.institutionId, table.courseId)],
);

export const attendanceSessions = pgTable(
  'attendance_sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id, { onDelete: 'cascade' }),
    courseId: uuid('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    scheduleId: uuid('schedule_id').references(() => classSchedules.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    sessionDate: timestamp('session_date', { withTimezone: true }).notNull(),
    qrToken: text('qr_token'),
    qrExpiresAt: timestamp('qr_expires_at', { withTimezone: true }),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('attendance_sessions_course_idx').on(table.courseId, table.sessionDate)],
);

export const attendanceRecords = pgTable(
  'attendance_records',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id, { onDelete: 'cascade' }),
    sessionId: uuid('session_id')
      .notNull()
      .references(() => attendanceSessions.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    status: text('status').notNull().default('present'), // present | absent | late | excused
    method: text('method').notNull().default('manual'), // manual | qr
    notes: text('notes'),
    markedBy: uuid('marked_by').references(() => users.id, { onDelete: 'set null' }),
    markedAt: timestamp('marked_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('attendance_records_uidx').on(table.sessionId, table.userId)],
);

export const certificateTemplates = pgTable(
  'certificate_templates',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    titleText: text('title_text').notNull().default('Certificate of Completion'),
    subtitleText: text('subtitle_text').notNull().default('This certifies that'),
    bodyTemplate: text('body_template')
      .notNull()
      .default('has successfully completed {{course_name}} on {{issue_date}}.'),
    signatoryName: text('signatory_name').notNull().default('Academic Director'),
    signatoryTitle: text('signatory_title').notNull().default('Authorized Signatory'),
    accentColor: text('accent_color').notNull().default('#172B4D'),
    showLogo: boolean('show_logo').notNull().default(true),
    pageSize: text('page_size').notNull().default('A4'), // A4 | LETTER | CUSTOM
    orientation: text('orientation').notNull().default('landscape'), // landscape | portrait
    backgroundStyle: text('background_style').notNull().default('classic_border'),
    sealText: text('seal_text').notNull().default('OFFICIAL SEAL'),
    isDefault: boolean('is_default').notNull().default(false),
    isArchived: boolean('is_archived').notNull().default(false),
    layoutJson: jsonb('layout_json').$type<Record<string, unknown>>().notNull().default({}),
    fieldsJson: jsonb('fields_json').$type<string[]>().notNull().default(['studentName', 'courseTitle', 'issuedDate', 'verificationCode']),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('certificate_templates_inst_idx').on(table.institutionId)],
);

export const certificateIssuanceRules = pgTable(
  'certificate_issuance_rules',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id, { onDelete: 'cascade' }),
    courseId: uuid('course_id').references(() => courses.id, { onDelete: 'cascade' }),
    templateId: uuid('template_id').references(() => certificateTemplates.id, { onDelete: 'set null' }),
    autoIssue: boolean('auto_issue').notNull().default(true),
    requireCourseCompletion: boolean('require_course_completion').notNull().default(true),
    minGradePercent: integer('min_grade_percent').notNull().default(0),
    minAttendancePercent: integer('min_attendance_percent').notNull().default(0),
    requireAssessments: boolean('require_assessments').notNull().default(false),
    requireAdminApproval: boolean('require_admin_approval').notNull().default(false),
    expiryDays: integer('expiry_days'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('cert_rules_inst_course_idx').on(table.institutionId, table.courseId)],
);

export const issuedCertificates = pgTable(
  'issued_certificates',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id, { onDelete: 'cascade' }),
    templateId: uuid('template_id').references(() => certificateTemplates.id, { onDelete: 'set null' }),
    courseId: uuid('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    verificationCode: text('verification_code').notNull(),
    certificateNumber: text('certificate_number'),
    recipientName: text('recipient_name').notNull(),
    courseTitle: text('course_title').notNull(),
    programName: text('program_name'),
    completionDate: timestamp('completion_date', { withTimezone: true }),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    reissuedFromId: uuid('reissued_from_id'),
    status: text('status').notNull().default('active'), // active | revoked
    revokedReason: text('revoked_reason'),
    issuedAt: timestamp('issued_at', { withTimezone: true }).defaultNow().notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('issued_certificates_code_uidx').on(table.verificationCode),
    uniqueIndex('issued_certificates_course_user_uidx').on(table.courseId, table.userId),
  ],
);

export const certificateVerificationLogs = pgTable(
  'certificate_verification_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    certificateId: uuid('certificate_id').references(() => issuedCertificates.id, { onDelete: 'set null' }),
    verificationCode: text('verification_code').notNull(),
    resultStatus: text('result_status').notNull(), // valid | revoked | expired | not_found
    ipAddress: text('ip_address'),
    checkedAt: timestamp('checked_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('cert_verify_logs_code_idx').on(table.verificationCode, table.checkedAt)],
);

export const badges = pgTable(
  'badges',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    description: text('description').notNull(),
    criteriaText: text('criteria_text').notNull(),
    iconName: text('icon_name').notNull().default('Award'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('badges_inst_idx').on(table.institutionId)],
);

export const awardedBadges = pgTable(
  'awarded_badges',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id, { onDelete: 'cascade' }),
    badgeId: uuid('badge_id')
      .notNull()
      .references(() => badges.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    courseId: uuid('course_id').references(() => courses.id, { onDelete: 'set null' }),
    evidenceUrl: text('evidence_url'),
    awardedAt: timestamp('awarded_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('awarded_badges_uidx').on(table.badgeId, table.userId, table.courseId)],
);
