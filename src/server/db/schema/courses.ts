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
import { institutions, orgUnits } from './institutions';
import { academicTerms } from './academic';
import { users } from './auth';

export const courseCategories = pgTable(
  'course_categories',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id, { onDelete: 'cascade' }),
    slug: text('slug').notNull(),
    name: text('name').notNull(),
    description: text('description'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('course_categories_inst_slug_uidx').on(table.institutionId, table.slug)],
);

export const courses = pgTable(
  'courses',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id, { onDelete: 'cascade' }),
    orgUnitId: uuid('org_unit_id').references(() => orgUnits.id, { onDelete: 'set null' }),
    termId: uuid('term_id').references(() => academicTerms.id, { onDelete: 'set null' }),
    categoryId: uuid('category_id').references(() => courseCategories.id, { onDelete: 'set null' }),
    code: text('code').notNull(),
    title: text('title').notNull(),
    shortDescription: text('short_description'),
    fullDescription: text('full_description'),
    coverImageUrl: text('cover_image_url'),
    learningObjectives: jsonb('learning_objectives').$type<string[]>().notNull().default([]),
    difficulty: text('difficulty').notNull().default('intermediate'), // beginner | intermediate | advanced
    language: text('language').notNull().default('en'),
    durationMinutes: integer('duration_minutes'),
    deliveryMode: text('delivery_mode').notNull().default('instructor_led'), // self_paced | instructor_led | blended | scheduled | cohort
    enrollmentMethod: text('enrollment_method').notNull().default('manual'), // open | manual | approval | code
    enrollmentCode: text('enrollment_code'),
    visibility: text('visibility').notNull().default('institution'), // public | institution | private
    status: text('status').notNull().default('draft'), // draft | published | archived
    isTemplate: boolean('is_template').notNull().default(false),
    prerequisiteCourseIds: jsonb('prerequisite_course_ids').$type<string[]>().notNull().default([]),
    completionRule: jsonb('completion_rule')
      .$type<{ requireAllLessons: boolean; minProgressPercent: number; requireQuizPass: boolean }>()
      .notNull()
      .default({ requireAllLessons: true, minProgressPercent: 100, requireQuizPass: false }),
    certificateEligible: boolean('certificate_eligible').notNull().default(false),
    startsAt: timestamp('starts_at', { withTimezone: true }),
    endsAt: timestamp('ends_at', { withTimezone: true }),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('courses_inst_code_uidx').on(table.institutionId, table.code),
    index('courses_inst_status_idx').on(table.institutionId, table.status),
  ],
);

export const courseInstructors = pgTable(
  'course_instructors',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id, { onDelete: 'cascade' }),
    courseId: uuid('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    instructorRole: text('instructor_role').notNull().default('instructor'), // instructor | co_instructor | ta | designer | grader
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('course_instructors_uidx').on(table.courseId, table.userId)],
);

export const courseSections = pgTable(
  'course_sections',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id, { onDelete: 'cascade' }),
    courseId: uuid('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description'),
    sortOrder: integer('sort_order').notNull().default(0),
    isPublished: boolean('is_published').notNull().default(false),
    unlockAt: timestamp('unlock_at', { withTimezone: true }),
    prerequisiteSectionId: uuid('prerequisite_section_id'),
    completionRule: text('completion_rule').notNull().default('all_required'), // all_required | any_one | manual
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('course_sections_course_order_idx').on(table.courseId, table.sortOrder)],
);

export const lessons = pgTable(
  'lessons',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id, { onDelete: 'cascade' }),
    courseId: uuid('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    sectionId: uuid('section_id')
      .notNull()
      .references(() => courseSections.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    lessonType: text('lesson_type').notNull().default('rich_text'),
    // rich_text | video | audio | pdf | presentation | resource | external_link | embed | quiz | assignment | discussion | interactive | live_session | scorm | lti
    contentJson: jsonb('content_json').$type<Record<string, unknown>>().notNull().default({}),
    sortOrder: integer('sort_order').notNull().default(0),
    isPublished: boolean('is_published').notNull().default(false),
    isRequired: boolean('is_required').notNull().default(true),
    durationMinutes: integer('duration_minutes'),
    unlockAt: timestamp('unlock_at', { withTimezone: true }),
    prerequisiteLessonId: uuid('prerequisite_lesson_id'),
    completionRule: text('completion_rule').notNull().default('manual_or_view'), // manual_or_view | view_to_end | assessment_pass
    allowDownload: boolean('allow_download').notNull().default(true),
    versionNumber: integer('version_number').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('lessons_section_order_idx').on(table.sectionId, table.sortOrder)],
);

export const lessonVersions = pgTable(
  'lesson_versions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    lessonId: uuid('lesson_id')
      .notNull()
      .references(() => lessons.id, { onDelete: 'cascade' }),
    versionNumber: integer('version_number').notNull(),
    title: text('title').notNull(),
    contentJson: jsonb('content_json').$type<Record<string, unknown>>().notNull(),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('lesson_versions_lesson_idx').on(table.lessonId, table.versionNumber)],
);

export const contentBlocks = pgTable(
  'content_blocks',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    blockType: text('block_type').notNull().default('rich_text'),
    contentJson: jsonb('content_json').$type<Record<string, unknown>>().notNull().default({}),
    isSharedInstitution: boolean('is_shared_institution').notNull().default(false),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('content_blocks_inst_idx').on(table.institutionId)],
);

export const enrollments = pgTable(
  'enrollments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id, { onDelete: 'cascade' }),
    courseId: uuid('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    status: text('status').notNull().default('active'), // pending | active | completed | dropped | suspended
    progressPercent: integer('progress_percent').notNull().default(0),
    lastLessonId: uuid('last_lesson_id'),
    enrolledAt: timestamp('enrolled_at', { withTimezone: true }).defaultNow().notNull(),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('enrollments_course_user_uidx').on(table.courseId, table.userId),
    index('enrollments_inst_user_idx').on(table.institutionId, table.userId),
  ],
);

export const lessonProgress = pgTable(
  'lesson_progress',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id, { onDelete: 'cascade' }),
    courseId: uuid('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    lessonId: uuid('lesson_id')
      .notNull()
      .references(() => lessons.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    status: text('status').notNull().default('in_progress'), // in_progress | completed
    positionSeconds: integer('position_seconds').notNull().default(0),
    timeSpentSeconds: integer('time_spent_seconds').notNull().default(0),
    scormCmiJson: jsonb('scorm_cmi_json').$type<Record<string, unknown>>(),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('lesson_progress_uidx').on(table.lessonId, table.userId)],
);

export const lessonBookmarks = pgTable(
  'lesson_bookmarks',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    lessonId: uuid('lesson_id')
      .notNull()
      .references(() => lessons.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    label: text('label'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('lesson_bookmarks_uidx').on(table.lessonId, table.userId)],
);

export const lessonNotes = pgTable(
  'lesson_notes',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    lessonId: uuid('lesson_id')
      .notNull()
      .references(() => lessons.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    content: text('content').notNull().default(''),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('lesson_notes_uidx').on(table.lessonId, table.userId)],
);
