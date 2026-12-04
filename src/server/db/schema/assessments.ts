import {
  pgTable,
  uuid,
  text,
  boolean,
  integer,
  numeric,
  timestamp,
  jsonb,
  uniqueIndex,
  index,
} from 'drizzle-orm/pg-core';
import { institutions } from './institutions';
import { courses } from './courses';
import { users } from './auth';

export const rubrics = pgTable(
  'rubrics',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id, { onDelete: 'cascade' }),
    courseId: uuid('course_id').references(() => courses.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('rubrics_inst_idx').on(table.institutionId)],
);

export const rubricCriteria = pgTable(
  'rubric_criteria',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    rubricId: uuid('rubric_id')
      .notNull()
      .references(() => rubrics.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description'),
    maxPoints: numeric('max_points', { precision: 8, scale: 2 }).notNull().default('10'),
    levelsJson: jsonb('levels_json')
      .$type<Array<{ label: string; points: number; description: string }>>()
      .notNull()
      .default([]),
    sortOrder: integer('sort_order').notNull().default(0),
  },
  (table) => [index('rubric_criteria_rubric_idx').on(table.rubricId)],
);

export const assignments = pgTable(
  'assignments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id, { onDelete: 'cascade' }),
    courseId: uuid('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    instructions: text('instructions').notNull().default(''),
    attachmentFileIds: jsonb('attachment_file_ids').$type<string[]>().notNull().default([]),
    dueAt: timestamp('due_at', { withTimezone: true }),
    allowLate: boolean('allow_late').notNull().default(true),
    latePenaltyPercentPerDay: numeric('late_penalty_percent_per_day', { precision: 5, scale: 2 })
      .notNull()
      .default('0'),
    maxMarks: numeric('max_marks', { precision: 8, scale: 2 }).notNull().default('100'),
    allowResubmission: boolean('allow_resubmission').notNull().default(true),
    isGroupWork: boolean('is_group_work').notNull().default(false),
    submissionTypes: jsonb('submission_types')
      .$type<Array<'file' | 'text' | 'link' | 'media'>>()
      .notNull()
      .default(['file', 'text', 'link']),
    rubricId: uuid('rubric_id').references(() => rubrics.id, { onDelete: 'set null' }),
    isPublished: boolean('is_published').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (table) => [index('assignments_inst_course_idx').on(table.institutionId, table.courseId)],
);

export const assignmentSubmissions = pgTable(
  'assignment_submissions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id, { onDelete: 'cascade' }),
    assignmentId: uuid('assignment_id')
      .notNull()
      .references(() => assignments.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    attemptNumber: integer('attempt_number').notNull().default(1),
    submissionType: text('submission_type').notNull().default('text'), // file | text | link | media
    textContent: text('text_content'),
    linkUrl: text('link_url'),
    fileIds: jsonb('file_ids').$type<string[]>().notNull().default([]),
    status: text('status').notNull().default('submitted'), // submitted | late | graded | returned
    score: numeric('score', { precision: 8, scale: 2 }),
    rubricScoresJson: jsonb('rubric_scores_json').$type<Record<string, number>>(),
    feedback: text('feedback'),
    gradedBy: uuid('graded_by').references(() => users.id, { onDelete: 'set null' }),
    submittedAt: timestamp('submitted_at', { withTimezone: true }).defaultNow().notNull(),
    gradedAt: timestamp('graded_at', { withTimezone: true }),
  },
  (table) => [index('submissions_assignment_user_idx').on(table.assignmentId, table.userId)],
);

export const questionBanks = pgTable(
  'question_banks',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id, { onDelete: 'cascade' }),
    courseId: uuid('course_id').references(() => courses.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    description: text('description'),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('question_banks_inst_idx').on(table.institutionId)],
);

export const questions = pgTable(
  'questions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id, { onDelete: 'cascade' }),
    bankId: uuid('bank_id').references(() => questionBanks.id, { onDelete: 'cascade' }),
    questionType: text('question_type').notNull(),
    // mcq | multi_select | true_false | short_answer | long_answer | fill_blank | matching | ordering | numerical | essay | file_response
    prompt: text('prompt').notNull(),
    marks: numeric('marks', { precision: 8, scale: 2 }).notNull().default('1'),
    negativeMarks: numeric('negative_marks', { precision: 8, scale: 2 }).notNull().default('0'),
    explanation: text('explanation'),
    configJson: jsonb('config_json').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('questions_inst_bank_idx').on(table.institutionId, table.bankId)],
);

export const quizzes = pgTable(
  'quizzes',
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
    timeLimitMinutes: integer('time_limit_minutes'),
    maxAttempts: integer('max_attempts').notNull().default(1),
    passMarksPercent: numeric('pass_marks_percent', { precision: 5, scale: 2 }).notNull().default('50'),
    randomizeQuestions: boolean('randomize_questions').notNull().default(false),
    randomizeOptions: boolean('randomize_options').notNull().default(false),
    negativeMarkingEnabled: boolean('negative_marking_enabled').notNull().default(false),
    availableFrom: timestamp('available_from', { withTimezone: true }),
    availableUntil: timestamp('available_until', { withTimezone: true }),
    examPolicyJson: jsonb('exam_policy_json')
      .$type<{ warnOnTabSwitch: boolean; requireFullscreenPrompt: boolean; showAnswersAfterSubmit: boolean }>()
      .notNull()
      .default({ warnOnTabSwitch: false, requireFullscreenPrompt: false, showAnswersAfterSubmit: true }),
    isPublished: boolean('is_published').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (table) => [index('quizzes_inst_course_idx').on(table.institutionId, table.courseId)],
);

export const quizQuestions = pgTable(
  'quiz_questions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    quizId: uuid('quiz_id')
      .notNull()
      .references(() => quizzes.id, { onDelete: 'cascade' }),
    questionId: uuid('question_id')
      .notNull()
      .references(() => questions.id, { onDelete: 'cascade' }),
    sortOrder: integer('sort_order').notNull().default(0),
    marksOverride: numeric('marks_override', { precision: 8, scale: 2 }),
  },
  (table) => [uniqueIndex('quiz_questions_uidx').on(table.quizId, table.questionId)],
);

export const quizAttempts = pgTable(
  'quiz_attempts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id, { onDelete: 'cascade' }),
    quizId: uuid('quiz_id')
      .notNull()
      .references(() => quizzes.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    attemptNumber: integer('attempt_number').notNull().default(1),
    status: text('status').notNull().default('in_progress'), // in_progress | submitted | graded
    score: numeric('score', { precision: 8, scale: 2 }).notNull().default('0'),
    maxScore: numeric('max_score', { precision: 8, scale: 2 }).notNull().default('0'),
    passed: boolean('passed').notNull().default(false),
    startedAt: timestamp('started_at', { withTimezone: true }).defaultNow().notNull(),
    submittedAt: timestamp('submitted_at', { withTimezone: true }),
  },
  (table) => [index('quiz_attempts_quiz_user_idx').on(table.quizId, table.userId)],
);

export const quizAnswers = pgTable(
  'quiz_answers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    attemptId: uuid('attempt_id')
      .notNull()
      .references(() => quizAttempts.id, { onDelete: 'cascade' }),
    questionId: uuid('question_id')
      .notNull()
      .references(() => questions.id, { onDelete: 'cascade' }),
    responseJson: jsonb('response_json').$type<unknown>(),
    isCorrect: boolean('is_correct'),
    marksAwarded: numeric('marks_awarded', { precision: 8, scale: 2 }).notNull().default('0'),
    needsManualGrading: boolean('needs_manual_grading').notNull().default(false),
    feedback: text('feedback'),
  },
  (table) => [uniqueIndex('quiz_answers_uidx').on(table.attemptId, table.questionId)],
);

export const gradingScales = pgTable(
  'grading_scales',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    scaleType: text('scale_type').notNull().default('letter'), // percentage | points | letter | custom
    isDefault: boolean('is_default').notNull().default(false),
    bandsJson: jsonb('bands_json')
      .$type<Array<{ label: string; minPercent: number; maxPercent: number; gpaPoints?: number }>>()
      .notNull()
      .default([]),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('grading_scales_inst_idx').on(table.institutionId)],
);

export const gradeCategories = pgTable(
  'grade_categories',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id, { onDelete: 'cascade' }),
    courseId: uuid('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    weightPercent: numeric('weight_percent', { precision: 5, scale: 2 }).notNull().default('100'),
    sortOrder: integer('sort_order').notNull().default(0),
  },
  (table) => [index('grade_categories_course_idx').on(table.courseId)],
);

export const gradeItems = pgTable(
  'grade_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id, { onDelete: 'cascade' }),
    courseId: uuid('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    categoryId: uuid('category_id').references(() => gradeCategories.id, { onDelete: 'set null' }),
    sourceType: text('source_type').notNull().default('manual'), // assignment | quiz | manual | lti
    sourceId: uuid('source_id'),
    title: text('title').notNull(),
    maxPoints: numeric('max_points', { precision: 8, scale: 2 }).notNull().default('100'),
    weight: numeric('weight', { precision: 6, scale: 2 }).notNull().default('1'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('grade_items_course_idx').on(table.courseId)],
);

export const grades = pgTable(
  'grades',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id, { onDelete: 'cascade' }),
    courseId: uuid('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    gradeItemId: uuid('grade_item_id')
      .notNull()
      .references(() => gradeItems.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    score: numeric('score', { precision: 8, scale: 2 }).notNull(),
    feedback: text('feedback'),
    isManualOverride: boolean('is_manual_override').notNull().default(false),
    gradedBy: uuid('graded_by').references(() => users.id, { onDelete: 'set null' }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('grades_item_user_uidx').on(table.gradeItemId, table.userId)],
);

export const gradeHistory = pgTable(
  'grade_history',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    gradeId: uuid('grade_id')
      .notNull()
      .references(() => grades.id, { onDelete: 'cascade' }),
    previousScore: numeric('previous_score', { precision: 8, scale: 2 }),
    newScore: numeric('new_score', { precision: 8, scale: 2 }).notNull(),
    reason: text('reason'),
    changedBy: uuid('changed_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('grade_history_grade_idx').on(table.gradeId, table.createdAt)],
);
