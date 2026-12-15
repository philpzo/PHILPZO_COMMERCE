-- Phase 5 Migration: Inventory, Warehouse, Store, Reservations & Transfers

-- Enums
DO $$ BEGIN
  CREATE TYPE location_type AS ENUM ('STORE', 'WAREHOUSE');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE movement_type AS ENUM (
    'RECEIVING',
    'PUT_AWAY',
    'PICK',
    'PACK',
    'TRANSFER_OUT',
    'TRANSFER_IN',
    'ADJUSTMENT',
    'DAMAGE',
    'RETURN',
    'CYCLE_COUNT'
  );
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE reservation_status AS ENUM (
    'ACTIVE',
    'CONFIRMED',
    'RELEASED',
    'EXPIRED'
  );
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE transfer_status AS ENUM (
    'PENDING',
    'IN_TRANSIT',
    'RECEIVED',
    'CANCELLED'
  );
EXCEPTION WHEN duplicate_object THEN null; END $$;

-- Warehouses (vendor-scoped, operations-managed)
CREATE TABLE IF NOT EXISTS warehouses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id UUID REFERENCES vendors(id) ON DELETE SET NULL,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  address JSONB,
  latitude DECIMAL(10, 8),
  longitude DECIMAL(11, 8),
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  operating_hours JSONB,
  capacity_kg DECIMAL(12, 3),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_warehouses_vendor ON warehouses (vendor_id);
CREATE INDEX IF NOT EXISTS idx_warehouses_status ON warehouses (status);

-- Stores / Dark Stores (for quick commerce)
CREATE TABLE IF NOT EXISTS stores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  warehouse_id UUID REFERENCES warehouses(id) ON DELETE SET NULL,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  address JSONB,
  latitude DECIMAL(10, 8),
  longitude DECIMAL(11, 8),
  service_zone_polygon GEOGRAPHY(POLYGON, 4326),
  operating_hours JSONB,
  picking_capacity_per_hour INT,
  packing_capacity_per_hour INT,
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_stores_warehouse ON stores (warehouse_id);
CREATE INDEX IF NOT EXISTS idx_stores_status ON stores (status);
CREATE INDEX IF NOT EXISTS idx_stores_service_zone ON stores USING GIST (service_zone_polygon);

-- Inventory Balances (location-scoped stock)
CREATE TABLE IF NOT EXISTS inventory_balances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  location_id UUID NOT NULL,
  location_type location_type NOT NULL,
  product_variant_id UUID NOT NULL REFERENCES product_variants(id) ON DELETE RESTRICT,
  on_hand INT NOT NULL DEFAULT 0 CHECK (on_hand >= 0),
  reserved INT NOT NULL DEFAULT 0 CHECK (reserved >= 0 AND reserved <= on_hand),
  safety_stock INT NOT NULL DEFAULT 0 CHECK (safety_stock >= 0),
  damaged INT NOT NULL DEFAULT 0 CHECK (damaged >= 0),
  in_transit INT NOT NULL DEFAULT 0 CHECK (in_transit >= 0),
  last_movement_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (location_id, location_type, product_variant_id)
);

CREATE INDEX IF NOT EXISTS idx_inventory_balances_location ON inventory_balances (location_id, location_type);
CREATE INDEX IF NOT EXISTS idx_inventory_balances_variant ON inventory_balances (product_variant_id);
CREATE INDEX IF NOT EXISTS idx_inventory_balances_low_stock ON inventory_balances (product_variant_id, on_hand, reserved)
  WHERE on_hand - reserved <= safety_stock;

-- Inventory Movements (append-only ledger)
CREATE TABLE IF NOT EXISTS inventory_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  inventory_balance_id UUID NOT NULL REFERENCES inventory_balances(id) ON DELETE RESTRICT,
  movement_type movement_type NOT NULL,
  quantity INT NOT NULL,
  reference_type TEXT,
  reference_id UUID,
  batch_number TEXT,
  expiry_date DATE,
  reason TEXT,
  performed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_inventory_movements_balance ON inventory_movements (inventory_balance_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_inventory_movements_reference ON inventory_movements (reference_type, reference_id);
CREATE INDEX IF NOT EXISTS idx_inventory_movements_type ON inventory_movements (movement_type, created_at DESC);

-- Inventory Reservations (idempotent, expiring)
CREATE TABLE IF NOT EXISTS inventory_reservations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  inventory_balance_id UUID NOT NULL REFERENCES inventory_balances(id) ON DELETE RESTRICT,
  order_id UUID,
  order_item_id UUID,
  quantity INT NOT NULL CHECK (quantity > 0),
  status reservation_status NOT NULL DEFAULT 'ACTIVE',
  expires_at TIMESTAMPTZ NOT NULL,
  confirmed_at TIMESTAMPTZ,
  released_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_inventory_reservations_balance ON inventory_reservations (inventory_balance_id, status);
CREATE INDEX IF NOT EXISTS idx_inventory_reservations_order ON inventory_reservations (order_id);
CREATE INDEX IF NOT EXISTS idx_inventory_reservations_expires ON inventory_reservations (expires_at) WHERE status = 'ACTIVE';

-- Stock Transfers
CREATE TABLE IF NOT EXISTS stock_transfers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  from_location_id UUID NOT NULL,
  from_location_type location_type NOT NULL,
  to_location_id UUID NOT NULL,
  to_location_type location_type NOT NULL,
  status transfer_status NOT NULL DEFAULT 'PENDING',
  requested_by UUID REFERENCES users(id) ON DELETE SET NULL,
  received_by UUID REFERENCES users(id) ON DELETE SET NULL,
  requested_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  shipped_at TIMESTAMPTZ,
  received_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_stock_transfers_from ON stock_transfers (from_location_id, from_location_type, status);
CREATE INDEX IF NOT EXISTS idx_stock_transfers_to ON stock_transfers (to_location_id, to_location_type, status);
CREATE INDEX IF NOT EXISTS idx_stock_transfers_status ON stock_transfers (status, requested_at);

-- Stock Transfer Items
CREATE TABLE IF NOT EXISTS stock_transfer_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transfer_id UUID NOT NULL REFERENCES stock_transfers(id) ON DELETE CASCADE,
  product_variant_id UUID NOT NULL REFERENCES product_variants(id) ON DELETE RESTRICT,
  quantity INT NOT NULL CHECK (quantity > 0),
  received_quantity INT NOT NULL DEFAULT 0 CHECK (received_quantity >= 0 AND received_quantity <= quantity),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (transfer_id, product_variant_id)
);

CREATE INDEX IF NOT EXISTS idx_stock_transfer_items_transfer ON stock_transfer_items (transfer_id);
CREATE INDEX IF NOT EXISTS idx_stock_transfer_items_variant ON stock_transfer_items (product_variant_id);

-- Outbox events for inventory domain events
-- Events: INVENTORY_RECEIVED, INVENTORY_RESERVED, INVENTORY_CONFIRMED, INVENTORY_RELEASED, INVENTORY_TRANSFERRED, INVENTORY_ADJUSTED, LOW_STOCK_ALERT

-- Seed default warehouse for platform operations (optional, for demo)
INSERT INTO warehouses (id, vendor_id, code, name, address, status, operating_hours, capacity_kg, created_at, updated_at)
VALUES (
  '00000000-0000-0000-0000-000000000001',
  NULL,
  'PLATFORM-WH-001',
  'Platform Central Warehouse',
  '{"line1": "Platform Warehouse", "city": "Mumbai", "state": "Maharashtra", "postalCode": "400001", "country": "IN"}'::jsonb,
  'ACTIVE',
  '{"monday": {"open": "09:00", "close": "18:00"}, "tuesday": {"open": "09:00", "close": "18:00"}, "wednesday": {"open": "09:00", "close": "18:00"}, "thursday": {"open": "09:00", "close": "18:00"}, "friday": {"open": "09:00", "close": "18:00"}, "saturday": {"open": "09:00", "close": "14:00"}, "sunday": {"closed": true}}'::jsonb,
  10000,
  now(),
  now()
)
ON CONFLICT (id) DO NOTHING;