-- Reversible rollback for 0001_foundation_extensions.sql
DROP TABLE IF EXISTS outbox_events;
DROP TYPE IF EXISTS outbox_status;
