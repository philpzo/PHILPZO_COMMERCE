-- Phase 5 Down Migration: Inventory, Warehouse, Store, Reservations & Transfers

DROP TABLE IF EXISTS stock_transfer_items CASCADE;
DROP TABLE IF EXISTS stock_transfers CASCADE;
DROP TABLE IF EXISTS inventory_reservations CASCADE;
DROP TABLE IF EXISTS inventory_movements CASCADE;
DROP TABLE IF EXISTS inventory_balances CASCADE;
DROP TABLE IF EXISTS stores CASCADE;
DROP TABLE IF EXISTS warehouses CASCADE;

DROP TYPE IF EXISTS transfer_status CASCADE;
DROP TYPE IF EXISTS reservation_status CASCADE;
DROP TYPE IF EXISTS movement_type CASCADE;
DROP TYPE IF EXISTS location_type CASCADE;