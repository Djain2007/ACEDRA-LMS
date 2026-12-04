import { pgTable, uuid, text, boolean, timestamp, uniqueIndex, index } from 'drizzle-orm/pg-core';
import { institutions } from './institutions';
import { users } from './auth';

export const permissions = pgTable('permissions', {
  key: text('key').primaryKey(),
  domain: text('domain').notNull(),
  label: text('label').notNull(),
  description: text('description').notNull(),
});

export const roles = pgTable(
  'roles',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id').references(() => institutions.id, { onDelete: 'cascade' }), // NULL for platform roles
    key: text('key').notNull(),
    name: text('name').notNull(),
    description: text('description'),
    tier: text('tier').notNull(), // platform | institution | teaching | learning
    scopeLevel: text('scope_level').notNull().default('institution'), // platform | institution | org_unit | course
    inheritsFromId: uuid('inherits_from_id'),
    isSystemDefault: boolean('is_system_default').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('roles_inst_key_uidx').on(table.institutionId, table.key),
    index('roles_inst_tier_idx').on(table.institutionId, table.tier),
  ],
);

export const rolePermissions = pgTable(
  'role_permissions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    roleId: uuid('role_id')
      .notNull()
      .references(() => roles.id, { onDelete: 'cascade' }),
    permissionKey: text('permission_key')
      .notNull()
      .references(() => permissions.key, { onDelete: 'cascade' }),
  },
  (table) => [uniqueIndex('role_permissions_uidx').on(table.roleId, table.permissionKey)],
);

export const roleAssignments = pgTable(
  'role_assignments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    roleId: uuid('role_id')
      .notNull()
      .references(() => roles.id, { onDelete: 'cascade' }),
    institutionId: uuid('institution_id').references(() => institutions.id, { onDelete: 'cascade' }),
    scopeType: text('scope_type').notNull().default('institution'), // platform | institution | org_unit | course
    scopeId: text('scope_id').notNull().default('global'),
    assignedBy: uuid('assigned_by'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('role_assignments_uidx').on(table.userId, table.roleId, table.scopeType, table.scopeId),
    index('role_assignments_inst_user_idx').on(table.institutionId, table.userId),
  ],
);
