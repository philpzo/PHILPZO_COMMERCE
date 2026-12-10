-- Reversible down migration for Phase 4 Vendor Ecosystem

DROP TRIGGER IF EXISTS trg_vendor_offer_moderation_immutable ON vendor_offer_moderation_records;
DROP FUNCTION IF EXISTS prevent_vendor_offer_moderation_mutation();
DROP TABLE IF EXISTS vendor_offer_moderation_records;
DROP TABLE IF EXISTS vendor_offers;

DROP TRIGGER IF EXISTS trg_vendor_kyc_review_immutable ON vendor_kyc_review_records;
DROP FUNCTION IF EXISTS prevent_vendor_kyc_review_mutation();
DROP TABLE IF EXISTS vendor_kyc_review_records;
DROP TABLE IF EXISTS vendor_kyc_documents;

DROP TRIGGER IF EXISTS trg_vendor_application_history_immutable ON vendor_application_history;
DROP FUNCTION IF EXISTS prevent_vendor_application_history_mutation();
DROP TABLE IF EXISTS vendor_application_history;
DROP TABLE IF EXISTS vendor_applications;

DELETE FROM role_permissions
WHERE role_key IN ('vendor_admin', 'vendor_catalog_manager', 'vendor_offer_manager', 'vendor_readonly')
   OR permission_key IN (
     'vendor:application:write',
     'vendor:offer:read',
     'vendor:offer:write',
     'admin:vendor:moderate'
   );

DELETE FROM permissions
WHERE key IN (
  'vendor:application:write',
  'vendor:offer:read',
  'vendor:offer:write',
  'admin:vendor:moderate'
);

DELETE FROM roles
WHERE key IN ('vendor_admin', 'vendor_catalog_manager', 'vendor_offer_manager', 'vendor_readonly');

ALTER TABLE vendor_memberships
  DROP COLUMN IF EXISTS revoked_by_user_id,
  DROP COLUMN IF EXISTS revoked_at,
  DROP COLUMN IF EXISTS activated_at,
  DROP COLUMN IF EXISTS invited_at,
  DROP COLUMN IF EXISTS invited_by_user_id;

DROP INDEX IF EXISTS idx_vendors_status;
DROP INDEX IF EXISTS uq_vendors_slug;

ALTER TABLE vendors
  DROP COLUMN IF EXISTS suspended_at,
  DROP COLUMN IF EXISTS approved_at,
  DROP COLUMN IF EXISTS suspended_reason,
  DROP COLUMN IF EXISTS demo_disclaimer,
  DROP COLUMN IF EXISTS is_demo,
  DROP COLUMN IF EXISTS external_gov_kyc_status,
  DROP COLUMN IF EXISTS kyc_status,
  DROP COLUMN IF EXISTS business_address,
  DROP COLUMN IF EXISTS contact_phone,
  DROP COLUMN IF EXISTS contact_email,
  DROP COLUMN IF EXISTS approved_application_id,
  DROP COLUMN IF EXISTS owner_user_id,
  DROP COLUMN IF EXISTS business_type,
  DROP COLUMN IF EXISTS public_store_name,
  DROP COLUMN IF EXISTS slug;

DROP TYPE IF EXISTS vendor_offer_moderation_status;
DROP TYPE IF EXISTS kyc_document_verification_status;
DROP TYPE IF EXISTS kyc_document_type;
DROP TYPE IF EXISTS vendor_application_status;
DROP TYPE IF EXISTS kyc_status;
