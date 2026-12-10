-- Phase 4 Migration: Vendor Applications, Private KYC Documents, Staff Lifecycle, Vendor Offers & Moderation

DO $$ BEGIN
  CREATE TYPE kyc_status AS ENUM (
    'NOT_STARTED',
    'PENDING_REVIEW',
    'NEEDS_CHANGES',
    'APPROVED',
    'REJECTED'
  );
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE vendor_application_status AS ENUM (
    'DRAFT',
    'SUBMITTED',
    'UNDER_REVIEW',
    'NEEDS_CHANGES',
    'APPROVED',
    'REJECTED'
  );
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE kyc_document_type AS ENUM (
    'BUSINESS_REGISTRATION',
    'TAX_CERTIFICATE_REF',
    'IDENTITY_PROOF_REF',
    'BANK_ACCOUNT_PROOF_REF',
    'ADDRESS_PROOF',
    'AUTHORIZED_SIGNATORY_LETTER'
  );
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE kyc_document_verification_status AS ENUM (
    'PENDING_REVIEW',
    'VERIFIED_INTERNALLY',
    'NEEDS_CHANGES',
    'REJECTED'
  );
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE vendor_offer_moderation_status AS ENUM (
    'DRAFT',
    'PENDING_REVIEW',
    'APPROVED',
    'REJECTED',
    'NEEDS_CHANGES'
  );
EXCEPTION WHEN duplicate_object THEN null; END $$;

ALTER TABLE vendors
  ADD COLUMN IF NOT EXISTS slug TEXT,
  ADD COLUMN IF NOT EXISTS public_store_name TEXT,
  ADD COLUMN IF NOT EXISTS business_type TEXT,
  ADD COLUMN IF NOT EXISTS owner_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS approved_application_id UUID,
  ADD COLUMN IF NOT EXISTS contact_email TEXT,
  ADD COLUMN IF NOT EXISTS contact_phone TEXT,
  ADD COLUMN IF NOT EXISTS business_address JSONB,
  ADD COLUMN IF NOT EXISTS kyc_status kyc_status NOT NULL DEFAULT 'NOT_STARTED',
  ADD COLUMN IF NOT EXISTS external_gov_kyc_status TEXT NOT NULL DEFAULT 'NOT_AVAILABLE_EXTERNAL_DEPENDENCY',
  ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS demo_disclaimer TEXT,
  ADD COLUMN IF NOT EXISTS suspended_reason TEXT,
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS suspended_at TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS uq_vendors_slug
  ON vendors (slug) WHERE slug IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_vendors_status
  ON vendors (status, kyc_status);

ALTER TABLE vendor_memberships
  ADD COLUMN IF NOT EXISTS invited_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS invited_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS activated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS revoked_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS revoked_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS vendor_applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id UUID NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
  applicant_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  business_display_name TEXT NOT NULL,
  legal_business_name TEXT NOT NULL,
  business_type TEXT NOT NULL,
  public_store_slug TEXT,
  contact_email TEXT NOT NULL,
  contact_phone TEXT NOT NULL,
  business_address JSONB NOT NULL,
  notes TEXT,
  status vendor_application_status NOT NULL DEFAULT 'DRAFT',
  submission_version INTEGER NOT NULL DEFAULT 0,
  submitted_at TIMESTAMPTZ,
  reviewed_at TIMESTAMPTZ,
  reviewer_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  rejection_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_vendor_applications_vendor
  ON vendor_applications (vendor_id);
CREATE INDEX IF NOT EXISTS idx_vendor_applications_applicant
  ON vendor_applications (applicant_user_id);
CREATE INDEX IF NOT EXISTS idx_vendor_applications_status
  ON vendor_applications (status, updated_at);

CREATE TABLE IF NOT EXISTS vendor_application_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id UUID NOT NULL REFERENCES vendor_applications(id) ON DELETE CASCADE,
  vendor_id UUID NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  actor_realm auth_realm NOT NULL,
  from_status vendor_application_status NOT NULL,
  to_status vendor_application_status NOT NULL,
  action TEXT NOT NULL,
  reason TEXT,
  submission_version INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_vendor_application_history_app
  ON vendor_application_history (application_id, created_at DESC);

CREATE OR REPLACE FUNCTION prevent_vendor_application_history_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'vendor_application_history is append-only; % operations are forbidden', TG_OP;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_vendor_application_history_immutable ON vendor_application_history;
CREATE TRIGGER trg_vendor_application_history_immutable
  BEFORE UPDATE OR DELETE ON vendor_application_history
  FOR EACH ROW
  EXECUTE FUNCTION prevent_vendor_application_history_mutation();

CREATE TABLE IF NOT EXISTS vendor_kyc_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id UUID NOT NULL REFERENCES vendor_applications(id) ON DELETE CASCADE,
  vendor_id UUID NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
  uploaded_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  document_type kyc_document_type NOT NULL,
  storage_provider TEXT NOT NULL,
  bucket TEXT NOT NULL,
  object_key TEXT NOT NULL UNIQUE,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  checksum_sha256 TEXT,
  upload_status media_upload_status NOT NULL DEFAULT 'PENDING_UPLOAD',
  verification_status kyc_document_verification_status NOT NULL DEFAULT 'PENDING_REVIEW',
  external_verification_status TEXT NOT NULL DEFAULT 'NOT_AVAILABLE_EXTERNAL_DEPENDENCY',
  version INTEGER NOT NULL DEFAULT 1,
  notes TEXT,
  reviewer_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  review_reason TEXT,
  submitted_at TIMESTAMPTZ,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_vendor_kyc_docs_application
  ON vendor_kyc_documents (application_id, document_type, version);
CREATE INDEX IF NOT EXISTS idx_vendor_kyc_docs_vendor
  ON vendor_kyc_documents (vendor_id, verification_status);

CREATE TABLE IF NOT EXISTS vendor_kyc_review_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID NOT NULL REFERENCES vendor_kyc_documents(id) ON DELETE CASCADE,
  vendor_id UUID NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
  reviewer_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  from_status kyc_document_verification_status NOT NULL,
  to_status kyc_document_verification_status NOT NULL,
  decision TEXT NOT NULL,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_vendor_kyc_reviews_doc
  ON vendor_kyc_review_records (document_id, created_at DESC);

CREATE OR REPLACE FUNCTION prevent_vendor_kyc_review_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'vendor_kyc_review_records is append-only; % operations are forbidden', TG_OP;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_vendor_kyc_review_immutable ON vendor_kyc_review_records;
CREATE TRIGGER trg_vendor_kyc_review_immutable
  BEFORE UPDATE OR DELETE ON vendor_kyc_review_records
  FOR EACH ROW
  EXECUTE FUNCTION prevent_vendor_kyc_review_mutation();

CREATE TABLE IF NOT EXISTS vendor_offers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id UUID NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  product_variant_id UUID NOT NULL REFERENCES product_variants(id) ON DELETE CASCADE,
  created_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  seller_sku TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'INR',
  price_paise INTEGER NOT NULL,
  compare_at_price_paise INTEGER,
  condition_note TEXT,
  dispatch_handling_days INTEGER,
  status catalog_status NOT NULL DEFAULT 'ACTIVE',
  moderation_status vendor_offer_moderation_status NOT NULL DEFAULT 'DRAFT',
  rejection_reason TEXT,
  is_demo BOOLEAN NOT NULL DEFAULT false,
  submitted_at TIMESTAMPTZ,
  last_moderated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  last_moderated_at TIMESTAMPTZ,
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_vendor_offers_currency_inr CHECK (currency = 'INR'),
  CONSTRAINT chk_vendor_offers_price_positive CHECK (price_paise > 0),
  CONSTRAINT chk_vendor_offers_compare_ge_price CHECK (
    compare_at_price_paise IS NULL OR compare_at_price_paise >= price_paise
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_vendor_offers_vendor_variant
  ON vendor_offers (vendor_id, product_variant_id);
CREATE INDEX IF NOT EXISTS idx_vendor_offers_variant_public
  ON vendor_offers (product_variant_id, moderation_status, status, price_paise);
CREATE INDEX IF NOT EXISTS idx_vendor_offers_vendor
  ON vendor_offers (vendor_id, moderation_status);

CREATE TABLE IF NOT EXISTS vendor_offer_moderation_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  offer_id UUID NOT NULL REFERENCES vendor_offers(id) ON DELETE CASCADE,
  vendor_id UUID NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
  moderator_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  from_status vendor_offer_moderation_status NOT NULL,
  to_status vendor_offer_moderation_status NOT NULL,
  decision TEXT NOT NULL,
  reason TEXT,
  price_paise_snapshot INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_vendor_offer_moderation_offer
  ON vendor_offer_moderation_records (offer_id, created_at DESC);

CREATE OR REPLACE FUNCTION prevent_vendor_offer_moderation_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'vendor_offer_moderation_records is append-only; % operations are forbidden', TG_OP;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_vendor_offer_moderation_immutable ON vendor_offer_moderation_records;
CREATE TRIGGER trg_vendor_offer_moderation_immutable
  BEFORE UPDATE OR DELETE ON vendor_offer_moderation_records
  FOR EACH ROW
  EXECUTE FUNCTION prevent_vendor_offer_moderation_mutation();

-- Phase 4 Vendor Staff Roles & Scoped Permissions
INSERT INTO roles (key, realm, description, requires_mfa) VALUES
  ('vendor_admin', 'vendor', 'Vendor administrator (profile, staff, catalog, offers)', false),
  ('vendor_catalog_manager', 'vendor', 'Vendor catalog author (products & media)', false),
  ('vendor_offer_manager', 'vendor', 'Vendor offer manager (offers & pricing)', false),
  ('vendor_readonly', 'vendor', 'Vendor read-only staff observer', false)
ON CONFLICT (key) DO NOTHING;

INSERT INTO permissions (key, description) VALUES
  ('vendor:application:write', 'Create, update, submit vendor onboarding applications & KYC docs'),
  ('vendor:offer:read', 'Read vendor offers and moderation feedback within vendor_id'),
  ('vendor:offer:write', 'Create, edit, and submit vendor offers within vendor_id'),
  ('admin:vendor:moderate', 'Review vendor applications, KYC documents, vendor lifecycle, and offer moderation')
ON CONFLICT (key) DO NOTHING;

INSERT INTO role_permissions (role_key, permission_key) VALUES
  ('vendor_owner', 'vendor:application:write'),
  ('vendor_owner', 'vendor:offer:read'),
  ('vendor_owner', 'vendor:offer:write'),
  ('vendor_admin', 'me:read'),
  ('vendor_admin', 'me:write'),
  ('vendor_admin', 'vendor:profile:read'),
  ('vendor_admin', 'vendor:profile:write'),
  ('vendor_admin', 'vendor:application:write'),
  ('vendor_admin', 'vendor:staff:manage'),
  ('vendor_admin', 'vendor:offer:read'),
  ('vendor_admin', 'vendor:offer:write'),
  ('vendor_admin', 'catalog:product:write'),
  ('vendor_admin', 'catalog:media:upload'),
  ('vendor_catalog_manager', 'me:read'),
  ('vendor_catalog_manager', 'vendor:profile:read'),
  ('vendor_catalog_manager', 'vendor:offer:read'),
  ('vendor_catalog_manager', 'catalog:product:write'),
  ('vendor_catalog_manager', 'catalog:media:upload'),
  ('vendor_offer_manager', 'me:read'),
  ('vendor_offer_manager', 'vendor:profile:read'),
  ('vendor_offer_manager', 'vendor:offer:read'),
  ('vendor_offer_manager', 'vendor:offer:write'),
  ('vendor_readonly', 'me:read'),
  ('vendor_readonly', 'vendor:profile:read'),
  ('vendor_readonly', 'vendor:offer:read'),
  ('vendor_staff', 'vendor:offer:read'),
  ('marketplace_admin', 'admin:vendor:moderate'),
  ('super_admin', 'admin:vendor:moderate')
ON CONFLICT DO NOTHING;
