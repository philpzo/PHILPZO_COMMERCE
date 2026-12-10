-- Phase 2 Migration: Identity, Auth Sessions, Refresh Rotation, OTP, Admin MFA, RBAC/ABAC, Tenancy & Append-Only Audit

DO $$ BEGIN
  CREATE TYPE auth_realm AS ENUM ('customer', 'vendor', 'admin', 'delivery', 'operations');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE user_status AS ENUM ('PENDING_VERIFICATION', 'ACTIVE', 'SUSPENDED', 'DEACTIVATED');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE scope_type AS ENUM ('GLOBAL', 'VENDOR', 'STORE', 'WAREHOUSE', 'SELF');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE otp_channel AS ENUM ('email', 'sms');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE otp_purpose AS ENUM ('verify_contact', 'login', 'password_reset');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE mfa_status AS ENUM ('PENDING', 'ENABLED', 'DISABLED');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE location_type AS ENUM ('STORE', 'WAREHOUSE');
EXCEPTION WHEN duplicate_object THEN null; END $$;

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT,
  phone TEXT,
  full_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  status user_status NOT NULL DEFAULT 'PENDING_VERIFICATION',
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ,
  CONSTRAINT chk_users_contact_present CHECK (email IS NOT NULL OR phone IS NOT NULL)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_users_email_active
  ON users (email) WHERE email IS NOT NULL AND deleted_at IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_users_phone_active
  ON users (phone) WHERE phone IS NOT NULL AND deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS auth_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  realm auth_realm NOT NULL,
  mfa_verified_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  revocation_reason TEXT,
  device_metadata JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_auth_sessions_user_realm ON auth_sessions (user_id, realm);
CREATE INDEX IF NOT EXISTS idx_auth_sessions_expires ON auth_sessions (expires_at);

CREATE TABLE IF NOT EXISTS refresh_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES auth_sessions(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL,
  family_id UUID NOT NULL,
  parent_token_id UUID,
  replaced_by_token_id UUID,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_refresh_tokens_hash ON refresh_tokens (token_hash);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_family ON refresh_tokens (family_id);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_session ON refresh_tokens (session_id);

CREATE TABLE IF NOT EXISTS otp_challenges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  realm auth_realm NOT NULL,
  channel otp_channel NOT NULL,
  destination TEXT NOT NULL,
  purpose otp_purpose NOT NULL,
  code_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  max_attempts INTEGER NOT NULL DEFAULT 5 CHECK (max_attempts > 0),
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_otp_challenges_dest_purpose ON otp_challenges (destination, purpose);

CREATE TABLE IF NOT EXISTS admin_mfa_enrollments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  totp_secret_encrypted TEXT NOT NULL,
  recovery_code_hashes JSONB NOT NULL,
  status mfa_status NOT NULL DEFAULT 'PENDING',
  enrolled_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS roles (
  key TEXT PRIMARY KEY,
  realm auth_realm NOT NULL,
  description TEXT NOT NULL,
  requires_mfa BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS permissions (
  key TEXT PRIMARY KEY,
  description TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS role_permissions (
  role_key TEXT NOT NULL REFERENCES roles(key) ON DELETE CASCADE,
  permission_key TEXT NOT NULL REFERENCES permissions(key) ON DELETE CASCADE,
  PRIMARY KEY (role_key, permission_key)
);

CREATE TABLE IF NOT EXISTS user_role_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  realm auth_realm NOT NULL,
  role_key TEXT NOT NULL REFERENCES roles(key) ON DELETE RESTRICT,
  scope_type scope_type NOT NULL,
  scope_id UUID,
  attributes JSONB,
  granted_by UUID REFERENCES users(id) ON DELETE SET NULL,
  expires_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_user_role_assignments_user_realm ON user_role_assignments (user_id, realm);
CREATE INDEX IF NOT EXISTS idx_user_role_assignments_scope ON user_role_assignments (scope_type, scope_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_active_role_assignment
  ON user_role_assignments (
    user_id,
    realm,
    role_key,
    scope_type,
    COALESCE(scope_id, '00000000-0000-0000-0000-000000000000'::uuid)
  )
  WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS vendors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  display_name TEXT NOT NULL,
  legal_name TEXT,
  status TEXT NOT NULL DEFAULT 'ONBOARDING_PENDING',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS vendor_memberships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id UUID NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_key TEXT NOT NULL REFERENCES roles(key) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_vendor_memberships_vendor_user ON vendor_memberships (vendor_id, user_id);
CREATE INDEX IF NOT EXISTS idx_vendor_memberships_user ON vendor_memberships (user_id);

CREATE TABLE IF NOT EXISTS locations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id UUID REFERENCES vendors(id) ON DELETE SET NULL,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  location_type location_type NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_locations_vendor ON locations (vendor_id);

CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  actor_realm auth_realm,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT,
  realm auth_realm,
  vendor_id UUID,
  correlation_id TEXT,
  ip_address TEXT,
  user_agent TEXT,
  metadata_redacted JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON audit_logs (actor_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs (action, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_vendor ON audit_logs (vendor_id, created_at DESC);

-- Enforce append-only immutability on audit_logs at the database level
CREATE OR REPLACE FUNCTION prevent_audit_logs_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only; % operations are forbidden', TG_OP;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON audit_logs;
CREATE TRIGGER trg_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW
  EXECUTE FUNCTION prevent_audit_logs_mutation();

-- Seed canonical roles & permissions (reference metadata only; NO default admin password)
INSERT INTO roles (key, realm, description, requires_mfa) VALUES
  ('customer', 'customer', 'Customer account', false),
  ('vendor_owner', 'vendor', 'Vendor organization owner', false),
  ('vendor_staff', 'vendor', 'Vendor scoped staff', false),
  ('store_manager', 'operations', 'Quick-commerce store manager', false),
  ('warehouse_staff', 'operations', 'Warehouse staff', false),
  ('delivery_partner', 'delivery', 'Delivery partner', false),
  ('super_admin', 'admin', 'Super administrator (MFA required)', true),
  ('marketplace_admin', 'admin', 'Marketplace administrator (MFA required)', true),
  ('finance_admin', 'admin', 'Finance administrator (MFA required)', true),
  ('support_agent', 'admin', 'Customer support agent (MFA required)', true),
  ('catalog_moderator', 'admin', 'Catalog moderator (MFA required)', true),
  ('fraud_analyst', 'admin', 'Fraud analyst (MFA required)', true),
  ('read_only_auditor', 'admin', 'Read-only compliance auditor (MFA required)', true)
ON CONFLICT (key) DO NOTHING;

INSERT INTO permissions (key, description) VALUES
  ('me:read', 'Read own user profile'),
  ('me:write', 'Update own user profile'),
  ('vendor:profile:read', 'Read vendor workspace scoped to vendor_id'),
  ('vendor:profile:write', 'Update vendor workspace scoped to vendor_id'),
  ('vendor:staff:manage', 'Manage vendor staff within vendor_id'),
  ('operations:location:read', 'Read store/warehouse context scoped to location_id'),
  ('operations:location:write', 'Update store/warehouse context scoped to location_id'),
  ('delivery:profile:read', 'Read delivery partner profile'),
  ('delivery:shift:write', 'Manage delivery partner shift state'),
  ('admin:mfa:manage', 'Enrol and verify admin MFA'),
  ('admin:audit:read', 'Inspect append-only audit logs'),
  ('admin:rbac:manage', 'Assign and revoke user roles'),
  ('admin:users:lifecycle', 'Suspend, activate, or deactivate user accounts'),
  ('admin:refund:approve', 'Approve bounded or full refunds'),
  ('admin:catalog:moderate', 'Moderate catalog submissions'),
  ('admin:fraud:review', 'Review fraud flags and holds')
ON CONFLICT (key) DO NOTHING;

INSERT INTO role_permissions (role_key, permission_key) VALUES
  ('customer', 'me:read'),
  ('customer', 'me:write'),
  ('vendor_owner', 'me:read'),
  ('vendor_owner', 'me:write'),
  ('vendor_owner', 'vendor:profile:read'),
  ('vendor_owner', 'vendor:profile:write'),
  ('vendor_owner', 'vendor:staff:manage'),
  ('vendor_staff', 'me:read'),
  ('vendor_staff', 'vendor:profile:read'),
  ('store_manager', 'me:read'),
  ('store_manager', 'operations:location:read'),
  ('store_manager', 'operations:location:write'),
  ('warehouse_staff', 'me:read'),
  ('warehouse_staff', 'operations:location:read'),
  ('delivery_partner', 'me:read'),
  ('delivery_partner', 'delivery:profile:read'),
  ('delivery_partner', 'delivery:shift:write'),
  ('super_admin', 'me:read'),
  ('super_admin', 'admin:mfa:manage'),
  ('super_admin', 'admin:audit:read'),
  ('super_admin', 'admin:rbac:manage'),
  ('super_admin', 'admin:users:lifecycle'),
  ('super_admin', 'admin:refund:approve'),
  ('super_admin', 'admin:catalog:moderate'),
  ('super_admin', 'admin:fraud:review'),
  ('marketplace_admin', 'me:read'),
  ('marketplace_admin', 'admin:mfa:manage'),
  ('marketplace_admin', 'admin:audit:read'),
  ('marketplace_admin', 'admin:users:lifecycle'),
  ('marketplace_admin', 'admin:catalog:moderate'),
  ('finance_admin', 'me:read'),
  ('finance_admin', 'admin:mfa:manage'),
  ('finance_admin', 'admin:audit:read'),
  ('finance_admin', 'admin:refund:approve'),
  ('support_agent', 'me:read'),
  ('support_agent', 'admin:mfa:manage'),
  ('support_agent', 'admin:refund:approve'),
  ('catalog_moderator', 'me:read'),
  ('catalog_moderator', 'admin:mfa:manage'),
  ('catalog_moderator', 'admin:catalog:moderate'),
  ('fraud_analyst', 'me:read'),
  ('fraud_analyst', 'admin:mfa:manage'),
  ('fraud_analyst', 'admin:fraud:review'),
  ('read_only_auditor', 'me:read'),
  ('read_only_auditor', 'admin:mfa:manage'),
  ('read_only_auditor', 'admin:audit:read')
ON CONFLICT DO NOTHING;
