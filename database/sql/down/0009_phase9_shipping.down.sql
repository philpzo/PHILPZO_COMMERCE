-- Down migration for Phase 9: Standard Shipping

DROP TABLE IF EXISTS shipping_labels;
DROP TABLE IF EXISTS ndr_cases;
DROP TABLE IF EXISTS shipment_events;
DROP TABLE IF EXISTS shipments;
DROP TABLE IF EXISTS shipping_rules;
DROP TABLE IF EXISTS courier_accounts;
DROP TABLE IF EXISTS rate_cards;
DROP TABLE IF EXISTS couriers;

DROP TYPE IF EXISTS ndr_action;
DROP TYPE IF EXISTS shipping_rule_type;
DROP TYPE IF EXISTS shipment_status;
DROP TYPE IF EXISTS courier_account_status;
DROP TYPE IF EXISTS courier_type;