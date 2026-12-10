-- Reversible rollback for 0003_phase3_product_catalog.sql
DELETE FROM role_permissions WHERE permission_key IN ('catalog:product:write', 'catalog:media:upload');
DELETE FROM permissions WHERE key IN ('catalog:product:write', 'catalog:media:upload');

DROP TRIGGER IF EXISTS trg_catalog_moderation_immutable ON catalog_moderation_records;
DROP FUNCTION IF EXISTS prevent_catalog_moderation_mutation();

DROP TABLE IF EXISTS catalog_moderation_records;
DROP TABLE IF EXISTS media_assets;
DROP TABLE IF EXISTS product_variants;
DROP TABLE IF EXISTS products;
DROP TABLE IF EXISTS brands;
DROP TABLE IF EXISTS categories;

DROP TYPE IF EXISTS moderation_decision;
DROP TYPE IF EXISTS media_upload_status;
DROP TYPE IF EXISTS publication_status;
DROP TYPE IF EXISTS moderation_status;
DROP TYPE IF EXISTS catalog_status;
