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
import { users } from './auth';

export const files = pgTable(
  'files',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id').references(() => institutions.id, { onDelete: 'cascade' }),
    uploadedBy: uuid('uploaded_by').references(() => users.id, { onDelete: 'set null' }),
    storageDriver: text('storage_driver').notNull().default('local'), // local | s3
    storageKey: text('storage_key').notNull(),
    originalName: text('original_name').notNull(),
    mimeType: text('mime_type').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    visibility: text('visibility').notNull().default('private'), // public | institution | private
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('files_inst_idx').on(table.institutionId)],
);

export const plugins = pgTable('plugins', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  version: text('version').notNull(),
  category: text('category').notNull(),
  description: text('description').notNull(),
  author: text('author').notNull().default('Acedra Core'),
  license: text('license').notNull().default('Apache-2.0'),
  minAcedraVersion: text('min_acedra_version').notNull().default('1.0.0'),
  supportedApiVersions: jsonb('supported_api_versions').$type<string[]>().notNull().default(['v1']),
  dependenciesJson: jsonb('dependencies_json').$type<string[]>().notNull().default([]),
  extensionPointsJson: jsonb('extension_points_json').$type<string[]>().notNull().default([]),
  entryPoint: text('entry_point'),
  isBuiltin: boolean('is_builtin').notNull().default(true),
  permissionsJson: jsonb('permissions_json').$type<string[]>().notNull().default([]),
  settingsSchemaJson: jsonb('settings_schema_json')
    .$type<Array<{ key: string; label: string; type: 'text' | 'boolean' | 'number' | 'secret'; default?: unknown }>>()
    .notNull()
    .default([]),
  isCore: boolean('is_core').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const institutionPlugins = pgTable(
  'institution_plugins',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id, { onDelete: 'cascade' }),
    pluginId: text('plugin_id')
      .notNull()
      .references(() => plugins.id, { onDelete: 'cascade' }),
    enabled: boolean('enabled').notNull().default(true),
    installedVersion: text('installed_version').notNull().default('1.0.0'),
    previousVersion: text('previous_version'),
    configJson: jsonb('config_json').$type<Record<string, unknown>>().notNull().default({}),
    healthStatus: text('health_status').notNull().default('healthy'),
    installedAt: timestamp('installed_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('institution_plugins_uidx').on(table.institutionId, table.pluginId)],
);

export const pluginPackages = pgTable(
  'plugin_packages',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    pluginId: text('plugin_id').notNull(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id, { onDelete: 'cascade' }),
    version: text('version').notNull(),
    manifestJson: jsonb('manifest_json').$type<Record<string, unknown>>().notNull(),
    checksumSha256: text('checksum_sha256').notNull(),
    signatureStatus: text('signature_status').notNull().default('unsigned'), // signed | unsigned | invalid
    validationStatus: text('validation_status').notNull().default('pending_review'), // pending_review | approved | rejected
    validationReportJson: jsonb('validation_report_json').$type<Record<string, unknown>>().notNull().default({}),
    storageKey: text('storage_key').notNull(),
    uploadedBy: uuid('uploaded_by').references(() => users.id, { onDelete: 'set null' }),
    approvedBy: uuid('approved_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('plugin_packages_inst_idx').on(table.institutionId, table.pluginId)],
);

export const pluginInstallHistory = pgTable(
  'plugin_install_history',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id, { onDelete: 'cascade' }),
    pluginId: text('plugin_id').notNull(),
    action: text('action').notNull(), // uploaded | installed | enabled | disabled | configured | upgraded | rolled_back | uninstalled | rejected
    fromVersion: text('from_version'),
    toVersion: text('to_version'),
    actorUserId: uuid('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
    detailsJson: jsonb('details_json').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('plugin_history_inst_idx').on(table.institutionId, table.createdAt)],
);

export const integrations = pgTable(
  'integrations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id, { onDelete: 'cascade' }),
    integrationType: text('integration_type').notNull(), // smtp | s3 | lti_tool | ai | video
    name: text('name').notNull(),
    configJson: jsonb('config_json').$type<Record<string, unknown>>().notNull().default({}),
    secretsEncrypted: text('secrets_encrypted'), // AES-256-GCM JSON payload
    enabled: boolean('enabled').notNull().default(false),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('integrations_inst_type_idx').on(table.institutionId, table.integrationType)],
);

export const apiKeys = pgTable(
  'api_keys',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    keyPrefix: text('key_prefix').notNull(),
    keyHash: text('key_hash').notNull(),
    scopesJson: jsonb('scopes_json').$type<string[]>().notNull().default(['read']),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('api_keys_hash_uidx').on(table.keyHash)],
);

export const webhooks = pgTable(
  'webhooks',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    targetUrl: text('target_url').notNull(),
    eventsJson: jsonb('events_json').$type<string[]>().notNull().default([]),
    secretEncrypted: text('secret_encrypted').notNull(),
    enabled: boolean('enabled').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('webhooks_inst_idx').on(table.institutionId)],
);

export const ltiTools = pgTable(
  'lti_tools',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    clientId: text('client_id').notNull(),
    oidcLoginUrl: text('oidc_login_url').notNull(),
    launchUrl: text('launch_url').notNull(),
    jwksUrl: text('jwks_url'),
    deploymentId: text('deployment_id').notNull(),
    publicKeyPem: text('public_key_pem'),
    privateKeyEncrypted: text('private_key_encrypted'),
    enabled: boolean('enabled').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('lti_tools_inst_idx').on(table.institutionId)],
);

export const backgroundJobs = pgTable(
  'background_jobs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id').references(() => institutions.id, { onDelete: 'cascade' }),
    jobType: text('job_type').notNull(),
    payloadJson: jsonb('payload_json').$type<Record<string, unknown>>().notNull().default({}),
    status: text('status').notNull().default('queued'), // queued | running | completed | failed
    attempts: integer('attempts').notNull().default(0),
    lastError: text('last_error'),
    runAfter: timestamp('run_after', { withTimezone: true }).defaultNow().notNull(),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('background_jobs_status_idx').on(table.status, table.runAfter)],
);

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id').references(() => institutions.id, { onDelete: 'cascade' }),
    actorUserId: uuid('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
    action: text('action').notNull(),
    targetType: text('target_type').notNull(),
    targetId: text('target_id'),
    ipAddress: text('ip_address'),
    metadataJson: jsonb('metadata_json').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('audit_logs_inst_created_idx').on(table.institutionId, table.createdAt)],
);

export const learningEvents = pgTable(
  'learning_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    courseId: uuid('course_id'),
    eventType: text('event_type').notNull(),
    objectType: text('object_type').notNull(),
    objectId: text('object_id').notNull(),
    payloadJson: jsonb('payload_json').$type<Record<string, unknown>>().notNull().default({}),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('learning_events_inst_time_idx').on(table.institutionId, table.occurredAt),
    index('learning_events_course_time_idx').on(table.courseId, table.occurredAt),
  ],
);
