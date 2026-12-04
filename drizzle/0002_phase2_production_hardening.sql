-- Acedra LMS Phase 2 Production Hardening Migration (0002)
-- Safe additive migration preserving all existing institutional and user records.

CREATE TABLE IF NOT EXISTS installation_config (
  id text PRIMARY KEY DEFAULT 'singleton',
  deployment_mode text NOT NULL DEFAULT 'single',
  initialized_at timestamptz,
  primary_institution_id uuid REFERENCES institutions(id) ON DELETE SET NULL,
  is_demo_seeded boolean NOT NULL DEFAULT false,
  demo_seed_tag text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE institutions
  ADD COLUMN IF NOT EXISTS short_name text,
  ADD COLUMN IF NOT EXISTS website_url text,
  ADD COLUMN IF NOT EXISTS official_email text,
  ADD COLUMN IF NOT EXISTS contact_info text,
  ADD COLUMN IF NOT EXISTS country text,
  ADD COLUMN IF NOT EXISTS currency text NOT NULL DEFAULT 'USD',
  ADD COLUMN IF NOT EXISTS date_format text NOT NULL DEFAULT 'MMM d, yyyy',
  ADD COLUMN IF NOT EXISTS is_demo_data boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS demo_seed_tag text;

CREATE TABLE IF NOT EXISTS institution_modules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  module_key text NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  config_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS institution_modules_uidx ON institution_modules (institution_id, module_key);

-- Email & SMTP Management
CREATE TABLE IF NOT EXISTS email_configs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL UNIQUE REFERENCES institutions(id) ON DELETE CASCADE,
  provider_type text NOT NULL DEFAULT 'console',
  host text,
  port integer NOT NULL DEFAULT 587,
  auth_method text NOT NULL DEFAULT 'login',
  username text,
  password_encrypted text,
  security_mode text NOT NULL DEFAULT 'starttls',
  timeout_ms integer NOT NULL DEFAULT 10000,
  sender_email text,
  sender_name text,
  reply_to_email text,
  default_footer text,
  default_language text NOT NULL DEFAULT 'en',
  enabled boolean NOT NULL DEFAULT false,
  last_verified_at timestamptz,
  last_test_error text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS email_notification_policies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  event_key text NOT NULL,
  category text NOT NULL,
  label text NOT NULL,
  description text NOT NULL DEFAULT '',
  enabled boolean NOT NULL DEFAULT true,
  email_enabled boolean NOT NULL DEFAULT true,
  in_app_enabled boolean NOT NULL DEFAULT true,
  recipient_roles_json jsonb NOT NULL DEFAULT '["student"]'::jsonb,
  is_mandatory boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS email_policies_inst_event_uidx ON email_notification_policies (institution_id, event_key);

CREATE TABLE IF NOT EXISTS email_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  template_key text NOT NULL,
  language text NOT NULL DEFAULT 'en',
  subject text NOT NULL,
  html_body text NOT NULL,
  text_body text NOT NULL,
  sender_name_override text,
  is_customized boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS email_templates_inst_key_lang_uidx ON email_templates (institution_id, template_key, language);

CREATE TABLE IF NOT EXISTS email_delivery_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid REFERENCES institutions(id) ON DELETE CASCADE,
  event_key text NOT NULL,
  idempotency_key text,
  recipient_email text NOT NULL,
  course_id uuid,
  subject text NOT NULL,
  status text NOT NULL DEFAULT 'queued',
  attempt_count integer NOT NULL DEFAULT 0,
  provider_message_id text,
  error_details text,
  payload_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS email_delivery_logs_idem_uidx ON email_delivery_logs (idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS email_delivery_logs_inst_idx ON email_delivery_logs (institution_id, created_at);

-- Plugin Packages & Lifecycle History
ALTER TABLE plugins
  ADD COLUMN IF NOT EXISTS author text NOT NULL DEFAULT 'Acedra Core',
  ADD COLUMN IF NOT EXISTS license text NOT NULL DEFAULT 'Apache-2.0',
  ADD COLUMN IF NOT EXISTS supported_api_versions jsonb NOT NULL DEFAULT '["v1"]'::jsonb,
  ADD COLUMN IF NOT EXISTS dependencies_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS extension_points_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS entry_point text,
  ADD COLUMN IF NOT EXISTS is_builtin boolean NOT NULL DEFAULT true;

ALTER TABLE institution_plugins
  ADD COLUMN IF NOT EXISTS installed_version text NOT NULL DEFAULT '1.0.0',
  ADD COLUMN IF NOT EXISTS previous_version text,
  ADD COLUMN IF NOT EXISTS installed_at timestamptz NOT NULL DEFAULT now();

CREATE TABLE IF NOT EXISTS plugin_packages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plugin_id text NOT NULL,
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  version text NOT NULL,
  manifest_json jsonb NOT NULL,
  checksum_sha256 text NOT NULL,
  signature_status text NOT NULL DEFAULT 'unsigned',
  validation_status text NOT NULL DEFAULT 'pending_review',
  validation_report_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  storage_key text NOT NULL,
  uploaded_by uuid REFERENCES users(id) ON DELETE SET NULL,
  approved_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS plugin_packages_inst_idx ON plugin_packages (institution_id, plugin_id);

CREATE TABLE IF NOT EXISTS plugin_install_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  plugin_id text NOT NULL,
  action text NOT NULL,
  from_version text,
  to_version text,
  actor_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  details_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS plugin_history_inst_idx ON plugin_install_history (institution_id, created_at);

-- Certificate Studio, Issuance Rules & Verification Logs
ALTER TABLE certificate_templates
  ADD COLUMN IF NOT EXISTS page_size text NOT NULL DEFAULT 'A4',
  ADD COLUMN IF NOT EXISTS orientation text NOT NULL DEFAULT 'landscape',
  ADD COLUMN IF NOT EXISTS background_style text NOT NULL DEFAULT 'classic_border',
  ADD COLUMN IF NOT EXISTS seal_text text NOT NULL DEFAULT 'OFFICIAL SEAL',
  ADD COLUMN IF NOT EXISTS is_default boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_archived boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS layout_json jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE IF NOT EXISTS certificate_issuance_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  course_id uuid REFERENCES courses(id) ON DELETE CASCADE,
  template_id uuid REFERENCES certificate_templates(id) ON DELETE SET NULL,
  auto_issue boolean NOT NULL DEFAULT true,
  require_course_completion boolean NOT NULL DEFAULT true,
  min_grade_percent integer NOT NULL DEFAULT 0,
  min_attendance_percent integer NOT NULL DEFAULT 0,
  require_assessments boolean NOT NULL DEFAULT false,
  require_admin_approval boolean NOT NULL DEFAULT false,
  expiry_days integer,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cert_rules_inst_course_idx ON certificate_issuance_rules (institution_id, course_id);

ALTER TABLE issued_certificates
  ADD COLUMN IF NOT EXISTS certificate_number text,
  ADD COLUMN IF NOT EXISTS program_name text,
  ADD COLUMN IF NOT EXISTS completion_date timestamptz,
  ADD COLUMN IF NOT EXISTS expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS reissued_from_id uuid;

CREATE TABLE IF NOT EXISTS certificate_verification_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  certificate_id uuid REFERENCES issued_certificates(id) ON DELETE SET NULL,
  verification_code text NOT NULL,
  result_status text NOT NULL,
  ip_address text,
  checked_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cert_verify_logs_code_idx ON certificate_verification_logs (verification_code, checked_at);
