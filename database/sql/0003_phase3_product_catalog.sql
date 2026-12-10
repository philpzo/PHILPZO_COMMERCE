-- Phase 3 Migration: Product Catalog, Variants, Attribute Schemas, Media Pipeline & Moderation

DO $$ BEGIN
  CREATE TYPE catalog_status AS ENUM ('ACTIVE', 'INACTIVE');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE moderation_status AS ENUM ('DRAFT', 'PENDING_REVIEW', 'APPROVED', 'REJECTED', 'ARCHIVED');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE publication_status AS ENUM ('UNPUBLISHED', 'PUBLISHED');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE media_upload_status AS ENUM ('PENDING_UPLOAD', 'UPLOADED', 'FAILED');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE moderation_decision AS ENUM ('APPROVED', 'REJECTED', 'REQUEST_CHANGES', 'ARCHIVED');
EXCEPTION WHEN duplicate_object THEN null; END $$;

CREATE TABLE IF NOT EXISTS categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_id UUID REFERENCES categories(id) ON DELETE RESTRICT,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT,
  status catalog_status NOT NULL DEFAULT 'ACTIVE',
  is_regulated BOOLEAN NOT NULL DEFAULT false,
  is_demo BOOLEAN NOT NULL DEFAULT false,
  display_order INTEGER NOT NULL DEFAULT 0,
  seo_title TEXT,
  seo_description TEXT,
  attribute_schema JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_categories_no_self_parent CHECK (parent_id IS NULL OR parent_id <> id)
);

CREATE INDEX IF NOT EXISTS idx_categories_parent_order ON categories (parent_id, display_order);
CREATE INDEX IF NOT EXISTS idx_categories_status ON categories (status, is_regulated);

CREATE TABLE IF NOT EXISTS brands (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT,
  logo_object_key TEXT,
  status catalog_status NOT NULL DEFAULT 'ACTIVE',
  is_demo BOOLEAN NOT NULL DEFAULT false,
  demo_disclaimer TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_brands_status ON brands (status);

CREATE TABLE IF NOT EXISTS products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  category_id UUID NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
  brand_id UUID NOT NULL REFERENCES brands(id) ON DELETE RESTRICT,
  submitted_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  submitted_by_vendor_id UUID REFERENCES vendors(id) ON DELETE SET NULL,
  moderation_status moderation_status NOT NULL DEFAULT 'DRAFT',
  publication_status publication_status NOT NULL DEFAULT 'UNPUBLISHED',
  is_demo BOOLEAN NOT NULL DEFAULT false,
  demo_label TEXT,
  attributes JSONB NOT NULL DEFAULT '{}'::jsonb,
  search_keywords TEXT,
  last_moderated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  last_moderated_at TIMESTAMPTZ,
  rejection_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_products_published_requires_approved
    CHECK (publication_status <> 'PUBLISHED' OR moderation_status = 'APPROVED')
);

CREATE INDEX IF NOT EXISTS idx_products_public_lookup
  ON products (moderation_status, publication_status, category_id, brand_id);
CREATE INDEX IF NOT EXISTS idx_products_vendor ON products (submitted_by_vendor_id);

CREATE TABLE IF NOT EXISTS product_variants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  sku TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  attributes JSONB NOT NULL DEFAULT '{}'::jsonb,
  barcode TEXT,
  weight_grams INTEGER CHECK (weight_grams IS NULL OR weight_grams > 0),
  display_order INTEGER NOT NULL DEFAULT 0,
  status catalog_status NOT NULL DEFAULT 'ACTIVE',
  is_demo BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_product_variants_product ON product_variants (product_id, display_order);

CREATE TABLE IF NOT EXISTS media_assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID REFERENCES products(id) ON DELETE CASCADE,
  uploaded_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  vendor_id UUID REFERENCES vendors(id) ON DELETE SET NULL,
  storage_provider TEXT NOT NULL,
  bucket TEXT NOT NULL,
  object_key TEXT NOT NULL UNIQUE,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL CHECK (size_bytes >= 0),
  checksum_sha256 TEXT,
  width_px INTEGER,
  height_px INTEGER,
  alt_text TEXT NOT NULL,
  provenance_source TEXT NOT NULL,
  rights_license_basis TEXT NOT NULL,
  upload_status media_upload_status NOT NULL DEFAULT 'PENDING_UPLOAD',
  moderation_status moderation_status NOT NULL DEFAULT 'PENDING_REVIEW',
  display_order INTEGER NOT NULL DEFAULT 0,
  is_demo BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_media_assets_product_order
  ON media_assets (product_id, moderation_status, upload_status, display_order);

CREATE TABLE IF NOT EXISTS catalog_moderation_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  moderator_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  from_status moderation_status NOT NULL,
  to_status moderation_status NOT NULL,
  decision moderation_decision NOT NULL,
  reason TEXT,
  attribute_validation_snapshot JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_catalog_moderation_product
  ON catalog_moderation_records (product_id, created_at DESC);

CREATE OR REPLACE FUNCTION prevent_catalog_moderation_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'catalog_moderation_records is append-only; % operations are forbidden', TG_OP;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_catalog_moderation_immutable ON catalog_moderation_records;
CREATE TRIGGER trg_catalog_moderation_immutable
  BEFORE UPDATE OR DELETE ON catalog_moderation_records
  FOR EACH ROW
  EXECUTE FUNCTION prevent_catalog_moderation_mutation();

-- Phase 3 RBAC permissions for catalog submissions & media uploads
INSERT INTO permissions (key, description) VALUES
  ('catalog:product:write', 'Create, edit, and submit catalog products and variants'),
  ('catalog:media:upload', 'Request presigned uploads and register catalog media assets')
ON CONFLICT (key) DO NOTHING;

INSERT INTO role_permissions (role_key, permission_key) VALUES
  ('vendor_owner', 'catalog:product:write'),
  ('vendor_owner', 'catalog:media:upload'),
  ('vendor_staff', 'catalog:product:write'),
  ('vendor_staff', 'catalog:media:upload'),
  ('catalog_moderator', 'catalog:product:write'),
  ('catalog_moderator', 'catalog:media:upload'),
  ('marketplace_admin', 'catalog:product:write'),
  ('marketplace_admin', 'catalog:media:upload'),
  ('super_admin', 'catalog:product:write'),
  ('super_admin', 'catalog:media:upload')
ON CONFLICT DO NOTHING;
