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

export const installationConfig = pgTable('installation_config', {
  id: text('id').primaryKey().default('singleton'),
  deploymentMode: text('deployment_mode').notNull().default('single'),
  initializedAt: timestamp('initialized_at', { withTimezone: true }),
  primaryInstitutionId: uuid('primary_institution_id'),
  isDemoSeeded: boolean('is_demo_seeded').notNull().default(false),
  demoSeedTag: text('demo_seed_tag'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const institutions = pgTable(
  'institutions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    slug: text('slug').notNull(),
    name: text('name').notNull(),
    shortName: text('short_name'),
    legalName: text('legal_name'),
    institutionType: text('institution_type').notNull().default('organization'),
    customDomain: text('custom_domain'),
    websiteUrl: text('website_url'),
    officialEmail: text('official_email'),
    contactInfo: text('contact_info'),
    country: text('country'),
    currency: text('currency').notNull().default('USD'),
    dateFormat: text('date_format').notNull().default('MMM d, yyyy'),
    status: text('status').notNull().default('active'), // active | suspended | archived
    timezone: text('timezone').notNull().default('UTC'),
    locale: text('locale').notNull().default('en-US'),
    maintenanceMode: boolean('maintenance_mode').notNull().default(false),
    isDemoData: boolean('is_demo_data').notNull().default(false),
    demoSeedTag: text('demo_seed_tag'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('institutions_slug_uidx').on(table.slug),
    uniqueIndex('institutions_domain_uidx').on(table.customDomain),
  ],
);

export const institutionModules = pgTable(
  'institution_modules',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id, { onDelete: 'cascade' }),
    moduleKey: text('module_key').notNull(),
    enabled: boolean('enabled').notNull().default(true),
    configJson: jsonb('config_json').$type<Record<string, unknown>>().notNull().default({}),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('institution_modules_uidx').on(table.institutionId, table.moduleKey)],
);

export const brandingConfigs = pgTable('branding_configs', {
  id: uuid('id').defaultRandom().primaryKey(),
  institutionId: uuid('institution_id')
    .notNull()
    .references(() => institutions.id, { onDelete: 'cascade' })
    .unique(),
  displayName: text('display_name').notNull(),
  tagline: text('tagline'),
  logoUrl: text('logo_url'),
  darkLogoUrl: text('dark_logo_url'),
  faviconUrl: text('favicon_url'),
  primaryColor: text('primary_color').notNull().default('#172B4D'),
  secondaryColor: text('secondary_color').notNull().default('#315B91'),
  accentColor: text('accent_color').notNull().default('#2563EB'),
  backgroundColor: text('background_color').notNull().default('#F7F8FA'),
  fontFamily: text('font_family').notNull().default('Inter, sans-serif'),
  loginTitle: text('login_title'),
  loginSubtitle: text('login_subtitle'),
  homepageHeadline: text('homepage_headline'),
  homepageSubtitle: text('homepage_subtitle'),
  emailHeaderHtml: text('email_header_html'),
  emailFooterHtml: text('email_footer_html'),
  certificateHeaderText: text('certificate_header_text'),
  footerText: text('footer_text'),
  customCss: text('custom_css'),
  themeTokens: jsonb('theme_tokens').$type<Record<string, string>>().notNull().default({}),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const settingDefinitions = pgTable('setting_definitions', {
  key: text('key').primaryKey(),
  category: text('category').notNull(),
  label: text('label').notNull(),
  description: text('description').notNull(),
  valueType: text('value_type').notNull(), // boolean | string | number | json
  defaultValue: jsonb('default_value').$type<unknown>().notNull(),
  allowInstitutionOverride: boolean('allow_institution_override').notNull().default(true),
  allowOrgUnitOverride: boolean('allow_org_unit_override').notNull().default(true),
  allowCourseOverride: boolean('allow_course_override').notNull().default(true),
  isSecret: boolean('is_secret').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const settingValues = pgTable(
  'setting_values',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    settingKey: text('setting_key')
      .notNull()
      .references(() => settingDefinitions.key, { onDelete: 'cascade' }),
    scopeType: text('scope_type').notNull(), // platform | institution | org_unit | course
    scopeId: text('scope_id').notNull(), // 'global' or entity UUID
    institutionId: uuid('institution_id').references(() => institutions.id, { onDelete: 'cascade' }),
    valueJson: jsonb('value_json').$type<unknown>().notNull(),
    isLocked: boolean('is_locked').notNull().default(false),
    updatedBy: uuid('updated_by'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('setting_values_scope_uidx').on(table.settingKey, table.scopeType, table.scopeId),
    index('setting_values_inst_idx').on(table.institutionId, table.settingKey),
  ],
);

export const orgLevelDefinitions = pgTable(
  'org_level_definitions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id, { onDelete: 'cascade' }),
    key: text('key').notNull(),
    singularLabel: text('singular_label').notNull(),
    pluralLabel: text('plural_label').notNull(),
    depthOrder: integer('depth_order').notNull(),
    canHoldCourses: boolean('can_hold_courses').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('org_level_inst_key_uidx').on(table.institutionId, table.key),
    index('org_level_inst_depth_idx').on(table.institutionId, table.depthOrder),
  ],
);

export const orgUnits = pgTable(
  'org_units',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id, { onDelete: 'cascade' }),
    levelId: uuid('level_id')
      .notNull()
      .references(() => orgLevelDefinitions.id, { onDelete: 'restrict' }),
    parentId: uuid('parent_id'),
    code: text('code').notNull(),
    name: text('name').notNull(),
    description: text('description'),
    visibility: text('visibility').notNull().default('internal'), // public | internal | private
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('org_units_inst_code_uidx').on(table.institutionId, table.code),
    index('org_units_inst_parent_idx').on(table.institutionId, table.parentId),
  ],
);

export const orgUnitAdmins = pgTable(
  'org_unit_admins',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id, { onDelete: 'cascade' }),
    orgUnitId: uuid('org_unit_id')
      .notNull()
      .references(() => orgUnits.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('org_unit_admins_uidx').on(table.orgUnitId, table.userId)],
);

export const dashboardLayouts = pgTable(
  'dashboard_layouts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id, { onDelete: 'cascade' }),
    portal: text('portal').notNull(), // admin | learn | teach
    userId: uuid('user_id'),
    widgetsJson: jsonb('widgets_json')
      .$type<Array<{ id: string; visible: boolean; order: number; size: 'sm' | 'md' | 'lg' }>>()
      .notNull()
      .default([]),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('dashboard_layouts_uidx').on(table.institutionId, table.portal, table.userId)],
);
