-- Phase 9 Migration: Standard Shipping — Couriers, Shipments, AWB, Tracking, NDR, Labels, Rules

-- Enums
DO $$ BEGIN
  CREATE TYPE courier_type AS ENUM (
    'DELHIVERY',
    'BLUEDART',
    'EKART',
    'XPRESSBEES',
    'SHADOWFAX',
    'DTDC',
    'FEDEX',
    'OTHER'
  );
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE courier_account_status AS ENUM (
    'ACTIVE',
    'INACTIVE',
    'SUSPENDED'
  );
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE shipment_status AS ENUM (
    'CREATED',
    'AWB_ASSIGNED',
    'PICKUP_SCHEDULED',
    'PICKED_UP',
    'IN_TRANSIT',
    'OUT_FOR_DELIVERY',
    'DELIVERED',
    'RTO_INITIATED',
    'RTO_DELIVERED',
    'NDR',
    'CANCELLED',
    'EXCEPTION'
  );
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE shipping_rule_type AS ENUM (
    'ZONE_BASED',
    'WEIGHT_BASED',
    'VALUE_BASED',
    'CATEGORY_BASED',
    'COURIER_PRIORITY'
  );
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE ndr_action AS ENUM (
    'REATTEMPT',
    'RTO',
    'CUSTOMER_PICKUP',
    'ADDRESS_CORRECTION'
  );
EXCEPTION WHEN duplicate_object THEN null; END $$;

-- Couriers
CREATE TABLE IF NOT EXISTS couriers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  type courier_type NOT NULL UNIQUE,
  name TEXT NOT NULL,
  display_name TEXT NOT NULL,
  logo_url TEXT,
  website_url TEXT,
  api_base_url TEXT,
  supported_services JSONB NOT NULL DEFAULT '[]',
  supported_features JSONB NOT NULL DEFAULT '{}',
  config_schema JSONB NOT NULL DEFAULT '{}',
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_couriers_active ON couriers (is_active);

-- Courier Accounts (tenant-specific configurations)
CREATE TABLE IF NOT EXISTS courier_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  courier_id UUID NOT NULL REFERENCES couriers(id) ON DELETE RESTRICT,
  vendor_id UUID REFERENCES vendors(id) ON DELETE SET NULL, -- null = platform-wide account
  account_name TEXT NOT NULL,
  credentials JSONB NOT NULL DEFAULT '{}', -- encrypted at rest
  settings JSONB NOT NULL DEFAULT '{}',
  pickup_location JSONB, -- { name, address, contact, pincode }
  is_default BOOLEAN NOT NULL DEFAULT false,
  status courier_account_status NOT NULL DEFAULT 'ACTIVE',
  daily_pickup_cutoff TIME WITH TIME ZONE, -- e.g., '16:00+05:30'
  rate_card_id UUID, -- reference to external rate card
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (courier_id, vendor_id, account_name)
);

CREATE INDEX IF NOT EXISTS idx_courier_accounts_courier ON courier_accounts (courier_id, status);
CREATE INDEX IF NOT EXISTS idx_courier_accounts_vendor ON courier_accounts (vendor_id, status);
CREATE INDEX IF NOT EXISTS idx_courier_accounts_default ON courier_accounts (vendor_id, is_default);

-- Shipping Rules (determine which courier/service to use)
CREATE TABLE IF NOT EXISTS shipping_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id UUID REFERENCES vendors(id) ON DELETE CASCADE, -- null = platform default
  name TEXT NOT NULL,
  description TEXT,
  rule_type shipping_rule_type NOT NULL,
  priority INTEGER NOT NULL DEFAULT 0, -- higher = evaluated first
  conditions JSONB NOT NULL DEFAULT '{}', -- { zones, weight_range, value_range, categories, couriers }
  action JSONB NOT NULL DEFAULT '{}', -- { courier_account_id, service_type, cod_enabled, insurance_enabled }
  is_active BOOLEAN NOT NULL DEFAULT true,
  valid_from TIMESTAMPTZ NOT NULL DEFAULT now(),
  valid_until TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_shipping_rules_vendor ON shipping_rules (vendor_id, is_active, priority);
CREATE INDEX IF NOT EXISTS idx_shipping_rules_type ON shipping_rules (rule_type, is_active);

-- Shipments
CREATE TABLE IF NOT EXISTS shipments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shipment_number TEXT NOT NULL UNIQUE,
  vendor_order_id UUID NOT NULL REFERENCES vendor_orders(id) ON DELETE RESTRICT,
  fulfilment_order_id UUID REFERENCES fulfilment_orders(id) ON DELETE SET NULL,
  courier_account_id UUID NOT NULL REFERENCES courier_accounts(id) ON DELETE RESTRICT,
  service_type TEXT NOT NULL, -- e.g., 'SURFACE', 'AIR', 'EXPRESS'
  status shipment_status NOT NULL DEFAULT 'CREATED',
  awb_number TEXT,
  awb_assigned_at TIMESTAMPTZ,
  pickup_scheduled_at TIMESTAMPTZ,
  pickup_code TEXT,
  pickup_attempts INTEGER NOT NULL DEFAULT 0,
  picked_up_at TIMESTAMPTZ,
  first_scan_at TIMESTAMPTZ,
  out_for_delivery_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  delivery_attempts INTEGER NOT NULL DEFAULT 0,
  rto_initiated_at TIMESTAMPTZ,
  rto_delivered_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  cancellation_reason TEXT,
  exception_reason TEXT,
  cod_amount_paise INTEGER NOT NULL DEFAULT 0,
  cod_collected_paise INTEGER NOT NULL DEFAULT 0,
  insurance_paise INTEGER NOT NULL DEFAULT 0,
  weight_grams INTEGER,
  dimensions JSONB, -- { length, breadth, height }
  pickup_location JSONB NOT NULL, -- { name, address, contact, pincode }
  delivery_location JSONB NOT NULL, -- { name, address, contact, pincode }
  tracking_url TEXT,
  estimated_delivery_date DATE,
  metadata JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_shipments_number ON shipments (shipment_number);
CREATE UNIQUE INDEX IF NOT EXISTS uq_shipments_awb ON shipments (awb_number) WHERE awb_number IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_shipments_vendor_order ON shipments (vendor_order_id);
CREATE INDEX IF NOT EXISTS idx_shipments_fulfilment_order ON shipments (fulfilment_order_id);
CREATE INDEX IF NOT EXISTS idx_shipments_courier_account ON shipments (courier_account_id, status);
CREATE INDEX IF NOT EXISTS idx_shipments_status ON shipments (status, created_at);
CREATE INDEX IF NOT EXISTS idx_shipments_pickup ON shipments (pickup_scheduled_at) WHERE pickup_scheduled_at IS NOT NULL;

-- Shipment Events (normalized tracking history)
CREATE TABLE IF NOT EXISTS shipment_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shipment_id UUID NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL, -- e.g., 'PICKUP_SCHEDULED', 'PICKED_UP', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED', 'EXCEPTION', 'NDR'
  event_time TIMESTAMPTZ NOT NULL,
  location TEXT,
  status shipment_status NOT NULL,
  description TEXT,
  raw_payload JSONB, -- original courier webhook payload
  is_milestone BOOLEAN NOT NULL DEFAULT false, -- key state changes
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_shipment_events_shipment ON shipment_events (shipment_id, event_time DESC);
CREATE INDEX IF NOT EXISTS idx_shipment_events_type ON shipment_events (event_type, event_time);

-- NDR (Non-Delivery Report) Cases
CREATE TABLE IF NOT EXISTS ndr_cases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shipment_id UUID NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
  courier_ndr_id TEXT, -- courier's internal NDR reference
  ndr_reason TEXT NOT NULL, -- courier-provided reason code
  ndr_reason_description TEXT,
  action_taken ndr_action,
  action_reason TEXT,
  reattempt_scheduled_at TIMESTAMPTZ,
  reattempt_count INTEGER NOT NULL DEFAULT 0,
  max_reattempts INTEGER NOT NULL DEFAULT 3,
  resolved_at TIMESTAMPTZ,
  resolution TEXT,
  assigned_to UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ndr_cases_shipment ON ndr_cases (shipment_id);
CREATE INDEX IF NOT EXISTS idx_ndr_cases_status ON ndr_cases (action_taken, resolved_at);
CREATE INDEX IF NOT EXISTS idx_ndr_cases_assigned ON ndr_cases (assigned_to, resolved_at);

-- Shipping Labels
CREATE TABLE IF NOT EXISTS shipping_labels (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shipment_id UUID NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
  label_type TEXT NOT NULL DEFAULT 'SHIPPING', -- 'SHIPPING', 'RETURN', 'MANIFEST'
  format TEXT NOT NULL DEFAULT 'PDF', -- 'PDF', 'ZPL', 'PNG'
  file_url TEXT NOT NULL,
  file_size_bytes INTEGER,
  generated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  generated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  print_count INTEGER NOT NULL DEFAULT 0,
  last_printed_at TIMESTAMPTZ,
  is_void BOOLEAN NOT NULL DEFAULT false,
  voided_at TIMESTAMPTZ,
  voided_reason TEXT
);

CREATE INDEX IF NOT EXISTS idx_shipping_labels_shipment ON shipping_labels (shipment_id, label_type);
CREATE INDEX IF NOT EXISTS idx_shipping_labels_generated ON shipping_labels (generated_at);

-- Rate Cards (optional, for cost calculation)
CREATE TABLE IF NOT EXISTS rate_cards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  courier_account_id UUID NOT NULL REFERENCES courier_accounts(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  zones JSONB NOT NULL DEFAULT '{}', -- zone -> rate structure
  weight_slabs JSONB NOT NULL DEFAULT '[]',
  cod_charges JSONB NOT NULL DEFAULT '{}',
  insurance_charges JSONB NOT NULL DEFAULT '{}',
  fuel_surcharge_bps INTEGER NOT NULL DEFAULT 0,
  gst_rate_bps INTEGER NOT NULL DEFAULT 1800,
  valid_from TIMESTAMPTZ NOT NULL DEFAULT now(),
  valid_until TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_rate_cards_account ON rate_cards (courier_account_id, is_active);