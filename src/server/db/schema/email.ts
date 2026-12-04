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

export const emailConfigs = pgTable('email_configs', {
  id: uuid('id').defaultRandom().primaryKey(),
  institutionId: uuid('institution_id')
    .notNull()
    .references(() => institutions.id, { onDelete: 'cascade' })
    .unique(),
  providerType: text('provider_type').notNull().default('console'), // smtp | console
  host: text('host'),
  port: integer('port').notNull().default(587),
  authMethod: text('auth_method').notNull().default('login'), // login | plain | cram-md5 | none
  username: text('username'),
  passwordEncrypted: text('password_encrypted'),
  securityMode: text('security_mode').notNull().default('starttls'), // starttls | tls | none
  timeoutMs: integer('timeout_ms').notNull().default(10000),
  senderEmail: text('sender_email'),
  senderName: text('sender_name'),
  replyToEmail: text('reply_to_email'),
  defaultFooter: text('default_footer'),
  defaultLanguage: text('default_language').notNull().default('en'),
  enabled: boolean('enabled').notNull().default(false),
  lastVerifiedAt: timestamp('last_verified_at', { withTimezone: true }),
  lastTestError: text('last_test_error'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const emailNotificationPolicies = pgTable(
  'email_notification_policies',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id, { onDelete: 'cascade' }),
    eventKey: text('event_key').notNull(),
    category: text('category').notNull(),
    label: text('label').notNull(),
    description: text('description').notNull().default(''),
    enabled: boolean('enabled').notNull().default(true),
    emailEnabled: boolean('email_enabled').notNull().default(true),
    inAppEnabled: boolean('in_app_enabled').notNull().default(true),
    recipientRolesJson: jsonb('recipient_roles_json').$type<string[]>().notNull().default(['student']),
    isMandatory: boolean('is_mandatory').notNull().default(false),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('email_policies_inst_event_uidx').on(table.institutionId, table.eventKey)],
);

export const emailTemplates = pgTable(
  'email_templates',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id, { onDelete: 'cascade' }),
    templateKey: text('template_key').notNull(),
    language: text('language').notNull().default('en'),
    subject: text('subject').notNull(),
    htmlBody: text('html_body').notNull(),
    textBody: text('text_body').notNull(),
    senderNameOverride: text('sender_name_override'),
    isCustomized: boolean('is_customized').notNull().default(false),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('email_templates_inst_key_lang_uidx').on(table.institutionId, table.templateKey, table.language)],
);

export const emailDeliveryLogs = pgTable(
  'email_delivery_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id').references(() => institutions.id, { onDelete: 'cascade' }),
    eventKey: text('event_key').notNull(),
    idempotencyKey: text('idempotency_key'),
    recipientEmail: text('recipient_email').notNull(),
    courseId: uuid('course_id'),
    subject: text('subject').notNull(),
    status: text('status').notNull().default('queued'), // queued | sent | failed | retrying
    attemptCount: integer('attempt_count').notNull().default(0),
    providerMessageId: text('provider_message_id'),
    errorDetails: text('error_details'),
    payloadJson: jsonb('payload_json').$type<Record<string, unknown>>().notNull().default({}),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('email_delivery_logs_inst_idx').on(table.institutionId, table.createdAt)],
);
