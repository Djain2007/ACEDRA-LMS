-- Acedra LMS Initial PostgreSQL Schema Migration (0001)
-- Uses built-in gen_random_uuid() (PostgreSQL 13+ and PGlite compatible)

-- 1. Institutions, Branding, Settings & Org Hierarchy
CREATE TABLE IF NOT EXISTS institutions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL,
  name text NOT NULL,
  legal_name text,
  institution_type text NOT NULL DEFAULT 'organization',
  custom_domain text,
  status text NOT NULL DEFAULT 'active',
  timezone text NOT NULL DEFAULT 'UTC',
  locale text NOT NULL DEFAULT 'en-US',
  maintenance_mode boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS institutions_slug_uidx ON institutions (slug);
CREATE UNIQUE INDEX IF NOT EXISTS institutions_domain_uidx ON institutions (custom_domain) WHERE custom_domain IS NOT NULL;

CREATE TABLE IF NOT EXISTS branding_configs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL UNIQUE REFERENCES institutions(id) ON DELETE CASCADE,
  display_name text NOT NULL,
  tagline text,
  logo_url text,
  dark_logo_url text,
  favicon_url text,
  primary_color text NOT NULL DEFAULT '#172B4D',
  secondary_color text NOT NULL DEFAULT '#315B91',
  accent_color text NOT NULL DEFAULT '#2563EB',
  background_color text NOT NULL DEFAULT '#F7F8FA',
  font_family text NOT NULL DEFAULT 'Inter, sans-serif',
  login_title text,
  login_subtitle text,
  homepage_headline text,
  homepage_subtitle text,
  email_header_html text,
  email_footer_html text,
  certificate_header_text text,
  footer_text text,
  custom_css text,
  theme_tokens jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS setting_definitions (
  key text PRIMARY KEY,
  category text NOT NULL,
  label text NOT NULL,
  description text NOT NULL,
  value_type text NOT NULL,
  default_value jsonb NOT NULL,
  allow_institution_override boolean NOT NULL DEFAULT true,
  allow_org_unit_override boolean NOT NULL DEFAULT true,
  allow_course_override boolean NOT NULL DEFAULT true,
  is_secret boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS setting_values (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  setting_key text NOT NULL REFERENCES setting_definitions(key) ON DELETE CASCADE,
  scope_type text NOT NULL,
  scope_id text NOT NULL,
  institution_id uuid REFERENCES institutions(id) ON DELETE CASCADE,
  value_json jsonb NOT NULL,
  is_locked boolean NOT NULL DEFAULT false,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS setting_values_scope_uidx ON setting_values (setting_key, scope_type, scope_id);
CREATE INDEX IF NOT EXISTS setting_values_inst_idx ON setting_values (institution_id, setting_key);

CREATE TABLE IF NOT EXISTS org_level_definitions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  key text NOT NULL,
  singular_label text NOT NULL,
  plural_label text NOT NULL,
  depth_order integer NOT NULL,
  can_hold_courses boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS org_level_inst_key_uidx ON org_level_definitions (institution_id, key);
CREATE INDEX IF NOT EXISTS org_level_inst_depth_idx ON org_level_definitions (institution_id, depth_order);

CREATE TABLE IF NOT EXISTS org_units (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  level_id uuid NOT NULL REFERENCES org_level_definitions(id) ON DELETE RESTRICT,
  parent_id uuid,
  code text NOT NULL,
  name text NOT NULL,
  description text,
  visibility text NOT NULL DEFAULT 'internal',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS org_units_inst_code_uidx ON org_units (institution_id, code);
CREATE INDEX IF NOT EXISTS org_units_inst_parent_idx ON org_units (institution_id, parent_id);

CREATE TABLE IF NOT EXISTS org_unit_admins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  org_unit_id uuid NOT NULL REFERENCES org_units(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS org_unit_admins_uidx ON org_unit_admins (org_unit_id, user_id);

CREATE TABLE IF NOT EXISTS dashboard_layouts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  portal text NOT NULL,
  user_id uuid,
  widgets_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS dashboard_layouts_uidx ON dashboard_layouts (institution_id, portal, user_id);

-- 2. Users, Profiles, Sessions, MFA, Auth Providers, Groups & Invitations
CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid REFERENCES institutions(id) ON DELETE CASCADE,
  email text NOT NULL,
  password_hash text,
  display_name text NOT NULL,
  first_name text,
  last_name text,
  status text NOT NULL DEFAULT 'active',
  email_verified boolean NOT NULL DEFAULT false,
  is_platform_user boolean NOT NULL DEFAULT false,
  last_login_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS users_inst_email_uidx ON users (institution_id, email);
CREATE UNIQUE INDEX IF NOT EXISTS users_platform_email_uidx ON users (email) WHERE institution_id IS NULL;
CREATE INDEX IF NOT EXISTS users_email_idx ON users (email);
CREATE INDEX IF NOT EXISTS users_inst_status_idx ON users (institution_id, status);

CREATE TABLE IF NOT EXISTS user_profiles (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  institution_id uuid REFERENCES institutions(id) ON DELETE CASCADE,
  avatar_url text,
  phone text,
  bio text,
  timezone text,
  locale text,
  external_id text,
  title text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS custom_profile_fields (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  field_key text NOT NULL,
  label text NOT NULL,
  field_type text NOT NULL DEFAULT 'text',
  options_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_required boolean NOT NULL DEFAULT false,
  is_visible_to_user boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS custom_profile_fields_uidx ON custom_profile_fields (institution_id, field_key);

CREATE TABLE IF NOT EXISTS custom_profile_values (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  field_id uuid NOT NULL REFERENCES custom_profile_fields(id) ON DELETE CASCADE,
  value_text text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS custom_profile_values_uidx ON custom_profile_values (user_id, field_id);

CREATE TABLE IF NOT EXISTS sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  institution_id uuid REFERENCES institutions(id) ON DELETE CASCADE,
  token_hash text NOT NULL,
  user_agent text,
  ip_address text,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS sessions_token_hash_uidx ON sessions (token_hash);
CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions (user_id, revoked_at);

CREATE TABLE IF NOT EXISTS verification_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash text NOT NULL,
  token_type text NOT NULL,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS verification_tokens_hash_uidx ON verification_tokens (token_hash);

CREATE TABLE IF NOT EXISTS user_mfa (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  secret_encrypted text NOT NULL,
  enabled boolean NOT NULL DEFAULT false,
  backup_codes_hash_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  verified_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS auth_providers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  provider_type text NOT NULL,
  name text NOT NULL,
  slug text NOT NULL,
  client_id text,
  client_secret_encrypted text,
  issuer_url text,
  authorization_url text,
  token_url text,
  userinfo_url text,
  metadata_xml text,
  enabled boolean NOT NULL DEFAULT false,
  auto_provision_users boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS auth_providers_inst_slug_uidx ON auth_providers (institution_id, slug);

CREATE TABLE IF NOT EXISTS user_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS user_groups_inst_name_uidx ON user_groups (institution_id, name);

CREATE TABLE IF NOT EXISTS user_group_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES user_groups(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS user_group_members_uidx ON user_group_members (group_id, user_id);

CREATE TABLE IF NOT EXISTS invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  email text NOT NULL,
  role_id uuid NOT NULL,
  org_unit_id uuid,
  token_hash text NOT NULL,
  invited_by uuid REFERENCES users(id) ON DELETE SET NULL,
  expires_at timestamptz NOT NULL,
  accepted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS invitations_token_hash_uidx ON invitations (token_hash);
CREATE INDEX IF NOT EXISTS invitations_inst_email_idx ON invitations (institution_id, email);

-- 3. RBAC
CREATE TABLE IF NOT EXISTS permissions (
  key text PRIMARY KEY,
  domain text NOT NULL,
  label text NOT NULL,
  description text NOT NULL
);

CREATE TABLE IF NOT EXISTS roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid REFERENCES institutions(id) ON DELETE CASCADE,
  key text NOT NULL,
  name text NOT NULL,
  description text,
  tier text NOT NULL,
  scope_level text NOT NULL DEFAULT 'institution',
  inherits_from_id uuid,
  is_system_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS roles_inst_key_uidx ON roles (institution_id, key);
CREATE UNIQUE INDEX IF NOT EXISTS roles_platform_key_uidx ON roles (key) WHERE institution_id IS NULL;
CREATE INDEX IF NOT EXISTS roles_inst_tier_idx ON roles (institution_id, tier);

CREATE TABLE IF NOT EXISTS role_permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  role_id uuid NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_key text NOT NULL REFERENCES permissions(key) ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS role_permissions_uidx ON role_permissions (role_id, permission_key);

CREATE TABLE IF NOT EXISTS role_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_id uuid NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  institution_id uuid REFERENCES institutions(id) ON DELETE CASCADE,
  scope_type text NOT NULL DEFAULT 'institution',
  scope_id text NOT NULL DEFAULT 'global',
  assigned_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS role_assignments_uidx ON role_assignments (user_id, role_id, scope_type, scope_id);
CREATE INDEX IF NOT EXISTS role_assignments_inst_user_idx ON role_assignments (institution_id, user_id);

-- 4. Academic Management
CREATE TABLE IF NOT EXISTS academic_years (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  name text NOT NULL,
  code text NOT NULL,
  start_date timestamptz NOT NULL,
  end_date timestamptz NOT NULL,
  is_current boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS academic_years_inst_code_uidx ON academic_years (institution_id, code);

CREATE TABLE IF NOT EXISTS academic_terms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  academic_year_id uuid NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
  term_type text NOT NULL DEFAULT 'term',
  name text NOT NULL,
  code text NOT NULL,
  start_date timestamptz NOT NULL,
  end_date timestamptz NOT NULL,
  is_current boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS academic_terms_inst_code_uidx ON academic_terms (institution_id, code);

CREATE TABLE IF NOT EXISTS programs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  org_unit_id uuid REFERENCES org_units(id) ON DELETE SET NULL,
  code text NOT NULL,
  name text NOT NULL,
  description text,
  duration_label text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS programs_inst_code_uidx ON programs (institution_id, code);

CREATE TABLE IF NOT EXISTS cohorts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  program_id uuid REFERENCES programs(id) ON DELETE SET NULL,
  term_id uuid REFERENCES academic_terms(id) ON DELETE SET NULL,
  code text NOT NULL,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS cohorts_inst_code_uidx ON cohorts (institution_id, code);

CREATE TABLE IF NOT EXISTS class_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  cohort_id uuid REFERENCES cohorts(id) ON DELETE SET NULL,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS class_groups_inst_idx ON class_groups (institution_id);

CREATE TABLE IF NOT EXISTS class_group_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  class_group_id uuid NOT NULL REFERENCES class_groups(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS class_group_members_uidx ON class_group_members (class_group_id, user_id);

CREATE TABLE IF NOT EXISTS academic_calendar_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  term_id uuid REFERENCES academic_terms(id) ON DELETE SET NULL,
  title text NOT NULL,
  description text,
  event_type text NOT NULL DEFAULT 'academic',
  starts_at timestamptz NOT NULL,
  ends_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS academic_calendar_inst_idx ON academic_calendar_events (institution_id, starts_at);

-- 5. Courses, Content & Enrollments
CREATE TABLE IF NOT EXISTS course_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  slug text NOT NULL,
  name text NOT NULL,
  description text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS course_categories_inst_slug_uidx ON course_categories (institution_id, slug);

CREATE TABLE IF NOT EXISTS courses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  org_unit_id uuid REFERENCES org_units(id) ON DELETE SET NULL,
  term_id uuid REFERENCES academic_terms(id) ON DELETE SET NULL,
  category_id uuid REFERENCES course_categories(id) ON DELETE SET NULL,
  code text NOT NULL,
  title text NOT NULL,
  short_description text,
  full_description text,
  cover_image_url text,
  learning_objectives jsonb NOT NULL DEFAULT '[]'::jsonb,
  difficulty text NOT NULL DEFAULT 'intermediate',
  language text NOT NULL DEFAULT 'en',
  duration_minutes integer,
  delivery_mode text NOT NULL DEFAULT 'instructor_led',
  enrollment_method text NOT NULL DEFAULT 'manual',
  enrollment_code text,
  visibility text NOT NULL DEFAULT 'institution',
  status text NOT NULL DEFAULT 'draft',
  is_template boolean NOT NULL DEFAULT false,
  prerequisite_course_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  completion_rule jsonb NOT NULL DEFAULT '{"requireAllLessons":true,"minProgressPercent":100,"requireQuizPass":false}'::jsonb,
  certificate_eligible boolean NOT NULL DEFAULT false,
  starts_at timestamptz,
  ends_at timestamptz,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS courses_inst_code_uidx ON courses (institution_id, code);
CREATE INDEX IF NOT EXISTS courses_inst_status_idx ON courses (institution_id, status);

CREATE TABLE IF NOT EXISTS course_instructors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  course_id uuid NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  instructor_role text NOT NULL DEFAULT 'instructor',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS course_instructors_uidx ON course_instructors (course_id, user_id);

CREATE TABLE IF NOT EXISTS course_sections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  course_id uuid NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text,
  sort_order integer NOT NULL DEFAULT 0,
  is_published boolean NOT NULL DEFAULT false,
  unlock_at timestamptz,
  prerequisite_section_id uuid,
  completion_rule text NOT NULL DEFAULT 'all_required',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS course_sections_course_order_idx ON course_sections (course_id, sort_order);

CREATE TABLE IF NOT EXISTS lessons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  course_id uuid NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  section_id uuid NOT NULL REFERENCES course_sections(id) ON DELETE CASCADE,
  title text NOT NULL,
  lesson_type text NOT NULL DEFAULT 'rich_text',
  content_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  sort_order integer NOT NULL DEFAULT 0,
  is_published boolean NOT NULL DEFAULT false,
  is_required boolean NOT NULL DEFAULT true,
  duration_minutes integer,
  unlock_at timestamptz,
  prerequisite_lesson_id uuid,
  completion_rule text NOT NULL DEFAULT 'manual_or_view',
  allow_download boolean NOT NULL DEFAULT true,
  version_number integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS lessons_section_order_idx ON lessons (section_id, sort_order);

CREATE TABLE IF NOT EXISTS lesson_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lesson_id uuid NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  version_number integer NOT NULL,
  title text NOT NULL,
  content_json jsonb NOT NULL,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS lesson_versions_lesson_idx ON lesson_versions (lesson_id, version_number);

CREATE TABLE IF NOT EXISTS content_blocks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  title text NOT NULL,
  block_type text NOT NULL DEFAULT 'rich_text',
  content_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_shared_institution boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS content_blocks_inst_idx ON content_blocks (institution_id);

CREATE TABLE IF NOT EXISTS enrollments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  course_id uuid NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'active',
  progress_percent integer NOT NULL DEFAULT 0,
  last_lesson_id uuid,
  enrolled_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS enrollments_course_user_uidx ON enrollments (course_id, user_id);
CREATE INDEX IF NOT EXISTS enrollments_inst_user_idx ON enrollments (institution_id, user_id);

CREATE TABLE IF NOT EXISTS lesson_progress (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  course_id uuid NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  lesson_id uuid NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'in_progress',
  position_seconds integer NOT NULL DEFAULT 0,
  time_spent_seconds integer NOT NULL DEFAULT 0,
  scorm_cmi_json jsonb,
  completed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS lesson_progress_uidx ON lesson_progress (lesson_id, user_id);

CREATE TABLE IF NOT EXISTS lesson_bookmarks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lesson_id uuid NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS lesson_bookmarks_uidx ON lesson_bookmarks (lesson_id, user_id);

CREATE TABLE IF NOT EXISTS lesson_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lesson_id uuid NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS lesson_notes_uidx ON lesson_notes (lesson_id, user_id);

-- 6. Assignments, Rubrics, Quizzes, Question Banks & Gradebook
CREATE TABLE IF NOT EXISTS rubrics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  course_id uuid REFERENCES courses(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS rubrics_inst_idx ON rubrics (institution_id);

CREATE TABLE IF NOT EXISTS rubric_criteria (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rubric_id uuid NOT NULL REFERENCES rubrics(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text,
  max_points numeric(8,2) NOT NULL DEFAULT 10,
  levels_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  sort_order integer NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS rubric_criteria_rubric_idx ON rubric_criteria (rubric_id);

CREATE TABLE IF NOT EXISTS assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  course_id uuid NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  title text NOT NULL,
  instructions text NOT NULL DEFAULT '',
  attachment_file_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  due_at timestamptz,
  allow_late boolean NOT NULL DEFAULT true,
  late_penalty_percent_per_day numeric(5,2) NOT NULL DEFAULT 0,
  max_marks numeric(8,2) NOT NULL DEFAULT 100,
  allow_resubmission boolean NOT NULL DEFAULT true,
  is_group_work boolean NOT NULL DEFAULT false,
  submission_types jsonb NOT NULL DEFAULT '["file","text","link"]'::jsonb,
  rubric_id uuid REFERENCES rubrics(id) ON DELETE SET NULL,
  is_published boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE INDEX IF NOT EXISTS assignments_inst_course_idx ON assignments (institution_id, course_id);

CREATE TABLE IF NOT EXISTS assignment_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  assignment_id uuid NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  attempt_number integer NOT NULL DEFAULT 1,
  submission_type text NOT NULL DEFAULT 'text',
  text_content text,
  link_url text,
  file_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'submitted',
  score numeric(8,2),
  rubric_scores_json jsonb,
  feedback text,
  graded_by uuid REFERENCES users(id) ON DELETE SET NULL,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  graded_at timestamptz
);
CREATE INDEX IF NOT EXISTS submissions_assignment_user_idx ON assignment_submissions (assignment_id, user_id);

CREATE TABLE IF NOT EXISTS question_banks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  course_id uuid REFERENCES courses(id) ON DELETE SET NULL,
  title text NOT NULL,
  description text,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS question_banks_inst_idx ON question_banks (institution_id);

CREATE TABLE IF NOT EXISTS questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  bank_id uuid REFERENCES question_banks(id) ON DELETE CASCADE,
  question_type text NOT NULL,
  prompt text NOT NULL,
  marks numeric(8,2) NOT NULL DEFAULT 1,
  negative_marks numeric(8,2) NOT NULL DEFAULT 0,
  explanation text,
  config_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS questions_inst_bank_idx ON questions (institution_id, bank_id);

CREATE TABLE IF NOT EXISTS quizzes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  course_id uuid NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text,
  time_limit_minutes integer,
  max_attempts integer NOT NULL DEFAULT 1,
  pass_marks_percent numeric(5,2) NOT NULL DEFAULT 50,
  randomize_questions boolean NOT NULL DEFAULT false,
  randomize_options boolean NOT NULL DEFAULT false,
  negative_marking_enabled boolean NOT NULL DEFAULT false,
  available_from timestamptz,
  available_until timestamptz,
  exam_policy_json jsonb NOT NULL DEFAULT '{"warnOnTabSwitch":false,"requireFullscreenPrompt":false,"showAnswersAfterSubmit":true}'::jsonb,
  is_published boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE INDEX IF NOT EXISTS quizzes_inst_course_idx ON quizzes (institution_id, course_id);

CREATE TABLE IF NOT EXISTS quiz_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id uuid NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
  question_id uuid NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  sort_order integer NOT NULL DEFAULT 0,
  marks_override numeric(8,2)
);
CREATE UNIQUE INDEX IF NOT EXISTS quiz_questions_uidx ON quiz_questions (quiz_id, question_id);

CREATE TABLE IF NOT EXISTS quiz_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  quiz_id uuid NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  attempt_number integer NOT NULL DEFAULT 1,
  status text NOT NULL DEFAULT 'in_progress',
  score numeric(8,2) NOT NULL DEFAULT 0,
  max_score numeric(8,2) NOT NULL DEFAULT 0,
  passed boolean NOT NULL DEFAULT false,
  started_at timestamptz NOT NULL DEFAULT now(),
  submitted_at timestamptz
);
CREATE INDEX IF NOT EXISTS quiz_attempts_quiz_user_idx ON quiz_attempts (quiz_id, user_id);

CREATE TABLE IF NOT EXISTS quiz_answers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id uuid NOT NULL REFERENCES quiz_attempts(id) ON DELETE CASCADE,
  question_id uuid NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  response_json jsonb,
  is_correct boolean,
  marks_awarded numeric(8,2) NOT NULL DEFAULT 0,
  needs_manual_grading boolean NOT NULL DEFAULT false,
  feedback text
);
CREATE UNIQUE INDEX IF NOT EXISTS quiz_answers_uidx ON quiz_answers (attempt_id, question_id);

CREATE TABLE IF NOT EXISTS grading_scales (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  name text NOT NULL,
  scale_type text NOT NULL DEFAULT 'letter',
  is_default boolean NOT NULL DEFAULT false,
  bands_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS grading_scales_inst_idx ON grading_scales (institution_id);

CREATE TABLE IF NOT EXISTS grade_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  course_id uuid NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  name text NOT NULL,
  weight_percent numeric(5,2) NOT NULL DEFAULT 100,
  sort_order integer NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS grade_categories_course_idx ON grade_categories (course_id);

CREATE TABLE IF NOT EXISTS grade_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  course_id uuid NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  category_id uuid REFERENCES grade_categories(id) ON DELETE SET NULL,
  source_type text NOT NULL DEFAULT 'manual',
  source_id uuid,
  title text NOT NULL,
  max_points numeric(8,2) NOT NULL DEFAULT 100,
  weight numeric(6,2) NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS grade_items_course_idx ON grade_items (course_id);

CREATE TABLE IF NOT EXISTS grades (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  course_id uuid NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  grade_item_id uuid NOT NULL REFERENCES grade_items(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  score numeric(8,2) NOT NULL,
  feedback text,
  is_manual_override boolean NOT NULL DEFAULT false,
  graded_by uuid REFERENCES users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS grades_item_user_uidx ON grades (grade_item_id, user_id);

CREATE TABLE IF NOT EXISTS grade_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  grade_id uuid NOT NULL REFERENCES grades(id) ON DELETE CASCADE,
  previous_score numeric(8,2),
  new_score numeric(8,2) NOT NULL,
  reason text,
  changed_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS grade_history_grade_idx ON grade_history (grade_id, created_at);

-- 7. Communication & Notifications
CREATE TABLE IF NOT EXISTS discussions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  course_id uuid REFERENCES courses(id) ON DELETE CASCADE,
  title text NOT NULL,
  body text NOT NULL,
  forum_type text NOT NULL DEFAULT 'course',
  is_pinned boolean NOT NULL DEFAULT false,
  is_locked boolean NOT NULL DEFAULT false,
  author_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS discussions_inst_course_idx ON discussions (institution_id, course_id);

CREATE TABLE IF NOT EXISTS discussion_posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  discussion_id uuid NOT NULL REFERENCES discussions(id) ON DELETE CASCADE,
  parent_post_id uuid,
  author_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body text NOT NULL,
  is_moderated_hidden boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS discussion_posts_thread_idx ON discussion_posts (discussion_id, created_at);

CREATE TABLE IF NOT EXISTS announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  course_id uuid REFERENCES courses(id) ON DELETE CASCADE,
  title text NOT NULL,
  body text NOT NULL,
  author_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  published_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS announcements_inst_course_idx ON announcements (institution_id, course_id);

CREATE TABLE IF NOT EXISTS message_threads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  subject text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS message_threads_inst_idx ON message_threads (institution_id);

CREATE TABLE IF NOT EXISTS message_thread_participants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id uuid NOT NULL REFERENCES message_threads(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  last_read_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS message_thread_participants_uidx ON message_thread_participants (thread_id, user_id);

CREATE TABLE IF NOT EXISTS messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  thread_id uuid NOT NULL REFERENCES message_threads(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS messages_thread_idx ON messages (thread_id, created_at);

CREATE TABLE IF NOT EXISTS notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category text NOT NULL DEFAULT 'system',
  title text NOT NULL,
  body text NOT NULL,
  link_url text,
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS notifications_user_read_idx ON notifications (user_id, is_read, created_at);

CREATE TABLE IF NOT EXISTS notification_preferences (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  email_enabled boolean NOT NULL DEFAULT true,
  in_app_enabled boolean NOT NULL DEFAULT true,
  categories_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 8. Attendance, Schedules, Certificates & Badges
CREATE TABLE IF NOT EXISTS class_schedules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  course_id uuid NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  instructor_id uuid REFERENCES users(id) ON DELETE SET NULL,
  title text NOT NULL,
  delivery_type text NOT NULL DEFAULT 'online',
  location_or_url text,
  day_of_week integer,
  start_time text NOT NULL,
  end_time text NOT NULL,
  starts_on timestamptz,
  ends_on timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS class_schedules_inst_course_idx ON class_schedules (institution_id, course_id);

CREATE TABLE IF NOT EXISTS attendance_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  course_id uuid NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  schedule_id uuid REFERENCES class_schedules(id) ON DELETE SET NULL,
  title text NOT NULL,
  session_date timestamptz NOT NULL,
  qr_token text,
  qr_expires_at timestamptz,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS attendance_sessions_course_idx ON attendance_sessions (course_id, session_date);

CREATE TABLE IF NOT EXISTS attendance_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  session_id uuid NOT NULL REFERENCES attendance_sessions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'present',
  method text NOT NULL DEFAULT 'manual',
  notes text,
  marked_by uuid REFERENCES users(id) ON DELETE SET NULL,
  marked_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS attendance_records_uidx ON attendance_records (session_id, user_id);

CREATE TABLE IF NOT EXISTS certificate_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  name text NOT NULL,
  title_text text NOT NULL DEFAULT 'Certificate of Completion',
  subtitle_text text NOT NULL DEFAULT 'This certifies that',
  body_template text NOT NULL DEFAULT 'has successfully completed {{courseTitle}} on {{issuedDate}}.',
  signatory_name text NOT NULL DEFAULT 'Academic Director',
  signatory_title text NOT NULL DEFAULT 'Authorized Signatory',
  accent_color text NOT NULL DEFAULT '#172B4D',
  show_logo boolean NOT NULL DEFAULT true,
  fields_json jsonb NOT NULL DEFAULT '["studentName","courseTitle","issuedDate","verificationCode"]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS certificate_templates_inst_idx ON certificate_templates (institution_id);

CREATE TABLE IF NOT EXISTS issued_certificates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  template_id uuid REFERENCES certificate_templates(id) ON DELETE SET NULL,
  course_id uuid NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  verification_code text NOT NULL,
  recipient_name text NOT NULL,
  course_title text NOT NULL,
  status text NOT NULL DEFAULT 'active',
  revoked_reason text,
  issued_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS issued_certificates_code_uidx ON issued_certificates (verification_code);
CREATE UNIQUE INDEX IF NOT EXISTS issued_certificates_course_user_uidx ON issued_certificates (course_id, user_id);

CREATE TABLE IF NOT EXISTS badges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text NOT NULL,
  criteria_text text NOT NULL,
  icon_name text NOT NULL DEFAULT 'Award',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS badges_inst_idx ON badges (institution_id);

CREATE TABLE IF NOT EXISTS awarded_badges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  badge_id uuid NOT NULL REFERENCES badges(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  course_id uuid REFERENCES courses(id) ON DELETE SET NULL,
  evidence_url text,
  awarded_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS awarded_badges_uidx ON awarded_badges (badge_id, user_id, course_id);

-- 9. Files, Plugins, Integrations, API Keys, Webhooks, LTI, Jobs, Audit & Events
CREATE TABLE IF NOT EXISTS files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid REFERENCES institutions(id) ON DELETE CASCADE,
  uploaded_by uuid REFERENCES users(id) ON DELETE SET NULL,
  storage_driver text NOT NULL DEFAULT 'local',
  storage_key text NOT NULL,
  original_name text NOT NULL,
  mime_type text NOT NULL,
  size_bytes integer NOT NULL,
  visibility text NOT NULL DEFAULT 'private',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS files_inst_idx ON files (institution_id);

CREATE TABLE IF NOT EXISTS plugins (
  id text PRIMARY KEY,
  name text NOT NULL,
  version text NOT NULL,
  category text NOT NULL,
  description text NOT NULL,
  min_acedra_version text NOT NULL DEFAULT '1.0.0',
  permissions_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  settings_schema_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_core boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS institution_plugins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  plugin_id text NOT NULL REFERENCES plugins(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT true,
  config_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  health_status text NOT NULL DEFAULT 'healthy',
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS institution_plugins_uidx ON institution_plugins (institution_id, plugin_id);

CREATE TABLE IF NOT EXISTS integrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  integration_type text NOT NULL,
  name text NOT NULL,
  config_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  secrets_encrypted text,
  enabled boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS integrations_inst_type_idx ON integrations (institution_id, integration_type);

CREATE TABLE IF NOT EXISTS api_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  name text NOT NULL,
  key_prefix text NOT NULL,
  key_hash text NOT NULL,
  scopes_json jsonb NOT NULL DEFAULT '["read"]'::jsonb,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS api_keys_hash_uidx ON api_keys (key_hash);

CREATE TABLE IF NOT EXISTS webhooks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  name text NOT NULL,
  target_url text NOT NULL,
  events_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  secret_encrypted text NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS webhooks_inst_idx ON webhooks (institution_id);

CREATE TABLE IF NOT EXISTS lti_tools (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  name text NOT NULL,
  client_id text NOT NULL,
  oidc_login_url text NOT NULL,
  launch_url text NOT NULL,
  jwks_url text,
  deployment_id text NOT NULL,
  public_key_pem text,
  private_key_encrypted text,
  enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS lti_tools_inst_idx ON lti_tools (institution_id);

CREATE TABLE IF NOT EXISTS background_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid REFERENCES institutions(id) ON DELETE CASCADE,
  job_type text NOT NULL,
  payload_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'queued',
  attempts integer NOT NULL DEFAULT 0,
  last_error text,
  run_after timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS background_jobs_status_idx ON background_jobs (status, run_after);

CREATE TABLE IF NOT EXISTS audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid REFERENCES institutions(id) ON DELETE CASCADE,
  actor_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  action text NOT NULL,
  target_type text NOT NULL,
  target_id text,
  ip_address text,
  metadata_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS audit_logs_inst_created_idx ON audit_logs (institution_id, created_at);

CREATE TABLE IF NOT EXISTS learning_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  course_id uuid,
  event_type text NOT NULL,
  object_type text NOT NULL,
  object_id text NOT NULL,
  payload_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS learning_events_inst_time_idx ON learning_events (institution_id, occurred_at);
CREATE INDEX IF NOT EXISTS learning_events_course_time_idx ON learning_events (course_id, occurred_at);
