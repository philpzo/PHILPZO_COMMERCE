-- Phase 6 Migration: Cart, Checkout, Promotions, Orders & Order Items

-- Enums
DO $$ BEGIN
  CREATE TYPE cart_status AS ENUM ('ACTIVE', 'ABANDONED', 'CONVERTED', 'EXPIRED');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE checkout_session_status AS ENUM ('DRAFT', 'PENDING_PAYMENT', 'PAYMENT_FAILED', 'CONFIRMED', 'CANCELLED', 'EXPIRED');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE order_status AS ENUM (
    'PENDING',
    'CONFIRMED',
    'PROCESSING',
    'PACKED',
    'SHIPPED',
    'OUT_FOR_DELIVERY',
    'DELIVERED',
    'CANCELLED',
    'RETURNED',
    'REFUNDED'
  );
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE vendor_order_status AS ENUM (
    'PENDING',
    'ACCEPTED',
    'REJECTED',
    'READY_TO_SHIP',
    'SHIPPED',
    'DELIVERED',
    'CANCELLED',
    'RETURNED'
  );
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE fulfilment_order_status AS ENUM (
    'PENDING',
    'PICKING',
    'PACKED',
    'HANDOVER',
    'IN_TRANSIT',
    'DELIVERED',
    'FAILED',
    'RETURNED'
  );
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE coupon_type AS ENUM (
    'PERCENTAGE_OFF',
    'FLAT_AMOUNT_OFF',
    'FREE_SHIPPING',
    'BUY_X_GET_Y'
  );
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE promotion_status AS ENUM (
    'DRAFT',
    'SCHEDULED',
    'ACTIVE',
    'PAUSED',
    'EXPIRED',
    'EXHAUSTED'
  );
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE return_status AS ENUM (
    'REQUESTED',
    'APPROVED',
    'REJECTED',
    'RECEIVED',
    'INSPECTED',
    'REFUNDED',
    'REJECTED'
  );
EXCEPTION WHEN duplicate_object THEN null; END $$;

-- Carts
CREATE TABLE IF NOT EXISTS carts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  session_id UUID,
  status cart_status NOT NULL DEFAULT 'ACTIVE',
  currency TEXT NOT NULL DEFAULT 'INR',
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '7 days'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_carts_user ON carts (user_id);
CREATE INDEX IF NOT EXISTS idx_carts_session ON carts (session_id);
CREATE INDEX IF NOT EXISTS idx_carts_status_expires ON carts (status, expires_at);

-- Cart Items
CREATE TABLE IF NOT EXISTS cart_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cart_id UUID NOT NULL REFERENCES carts(id) ON DELETE CASCADE,
  product_variant_id UUID NOT NULL REFERENCES product_variants(id) ON DELETE RESTRICT,
  quantity INT NOT NULL CHECK (quantity > 0),
  unit_price_paise INT NOT NULL CHECK (unit_price_paise >= 0),
  compare_at_price_paise INT,
  seller_id UUID REFERENCES vendors(id) ON DELETE SET NULL,
  fulfilment_type TEXT NOT NULL DEFAULT 'STANDARD', -- 'STANDARD' | 'QUICK'
  store_id UUID REFERENCES stores(id) ON DELETE SET NULL,
  added_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (cart_id, product_variant_id, seller_id, fulfilment_type, store_id)
);

CREATE INDEX IF NOT EXISTS idx_cart_items_cart ON cart_items (cart_id);
CREATE INDEX IF NOT EXISTS idx_cart_items_variant ON cart_items (product_variant_id);

-- Checkout Sessions
CREATE TABLE IF NOT EXISTS checkout_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cart_id UUID NOT NULL REFERENCES carts(id) ON DELETE RESTRICT,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  idempotency_key TEXT NOT NULL UNIQUE,
  status checkout_session_status NOT NULL DEFAULT 'DRAFT',
  currency TEXT NOT NULL DEFAULT 'INR',

  -- Address snapshot
  shipping_address JSONB NOT NULL,
  billing_address JSONB,

  -- Pricing breakdown (all in paise)
  subtotal_paise INT NOT NULL CHECK (subtotal_paise >= 0),
  discount_paise INT NOT NULL DEFAULT 0 CHECK (discount_paise >= 0),
  shipping_paise INT NOT NULL DEFAULT 0 CHECK (shipping_paise >= 0),
  tax_paise INT NOT NULL DEFAULT 0 CHECK (tax_paise >= 0),
  total_paise INT NOT NULL CHECK (total_paise >= 0),

  -- Coupon
  coupon_code TEXT,
  coupon_id UUID REFERENCES coupons(id) ON DELETE SET NULL,

  -- Shipping
  shipping_method TEXT,
  shipping_estimate_days INT,

  -- Payment
  payment_intent_id UUID,
  payment_method TEXT,

  -- Timing
  expires_at TIMESTAMPTZ NOT NULL,
  confirmed_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_checkout_sessions_user ON checkout_sessions (user_id);
CREATE INDEX IF NOT EXISTS idx_checkout_sessions_status ON checkout_sessions (status, expires_at);
CREATE INDEX IF NOT EXISTS idx_checkout_sessions_idempotency ON checkout_sessions (idempotency_key);

-- Quote Lines (price snapshot at checkout)
CREATE TABLE IF NOT EXISTS quote_lines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  checkout_session_id UUID NOT NULL REFERENCES checkout_sessions(id) ON DELETE CASCADE,
  cart_item_id UUID NOT NULL REFERENCES cart_items(id) ON DELETE RESTRICT,
  product_variant_id UUID NOT NULL REFERENCES product_variants(id) ON DELETE RESTRICT,
  seller_id UUID REFERENCES vendors(id) ON DELETE SET NULL,
  fulfilment_type TEXT NOT NULL,
  store_id UUID REFERENCES stores(id) ON DELETE SET NULL,
  quantity INT NOT NULL CHECK (quantity > 0),
  unit_price_paise INT NOT NULL CHECK (unit_price_paise >= 0),
  compare_at_price_paise INT,
  line_subtotal_paise INT NOT NULL CHECK (line_subtotal_paise >= 0),
  line_discount_paise INT NOT NULL DEFAULT 0 CHECK (line_discount_paise >= 0),
  line_tax_paise INT NOT NULL DEFAULT 0 CHECK (line_tax_paise >= 0),
  shipping_paise INT NOT NULL DEFAULT 0 CHECK (shipping_paise >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_quote_lines_session ON quote_lines (checkout_session_id);
CREATE INDEX IF NOT EXISTS idx_quote_lines_variant ON quote_lines (product_variant_id);

-- Coupons / Promotions
CREATE TABLE IF NOT EXISTS coupons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT,
  type coupon_type NOT NULL,
  value_paise INT, -- for FLAT_AMOUNT_OFF
  value_percent INT, -- for PERCENTAGE_OFF (0-100)
  max_discount_paise INT, -- max discount cap
  min_order_paise INT NOT NULL DEFAULT 0,
  max_uses_total INT,
  max_uses_per_user INT NOT NULL DEFAULT 1,
  used_count INT NOT NULL DEFAULT 0,
  valid_from TIMESTAMPTZ NOT NULL DEFAULT now(),
  valid_until TIMESTAMPTZ,
  status promotion_status NOT NULL DEFAULT 'DRAFT',
  applicable_vendor_ids UUID[],
  applicable_category_ids UUID[],
  applicable_variant_ids UUID[],
  stackable BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_coupons_code ON coupons (code);
CREATE INDEX IF NOT EXISTS idx_coupons_status_valid ON coupons (status, valid_from, valid_until);

-- Coupon Redemptions
CREATE TABLE IF NOT EXISTS coupon_redemptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  coupon_id UUID NOT NULL REFERENCES coupons(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  checkout_session_id UUID NOT NULL REFERENCES checkout_sessions(id) ON DELETE RESTRICT,
  discount_paise INT NOT NULL CHECK (discount_paise >= 0),
  redeemed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (coupon_id, checkout_session_id)
);

CREATE INDEX IF NOT EXISTS idx_coupon_redemptions_coupon ON coupon_redemptions (coupon_id);
CREATE INDEX IF NOT EXISTS idx_coupon_redemptions_user ON coupon_redemptions (user_id);

-- Campaigns (for complex promotions)
CREATE TABLE IF NOT EXISTS campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  description TEXT,
  start_at TIMESTAMPTZ NOT NULL,
  end_at TIMESTAMPTZ,
  budget_paise INT,
  spent_paise INT NOT NULL DEFAULT 0,
  status promotion_status NOT NULL DEFAULT 'DRAFT',
  coupon_ids UUID[],
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Orders (Parent)
CREATE TABLE IF NOT EXISTS orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  order_number TEXT NOT NULL UNIQUE, -- human-readable: PH-2026-000001
  status order_status NOT NULL DEFAULT 'PENDING',
  currency TEXT NOT NULL DEFAULT 'INR',

  -- Address snapshots
  shipping_address JSONB NOT NULL,
  billing_address JSONB,

  -- Pricing (all paise)
  subtotal_paise INT NOT NULL CHECK (subtotal_paise >= 0),
  discount_paise INT NOT NULL DEFAULT 0 CHECK (discount_paise >= 0),
  shipping_paise INT NOT NULL DEFAULT 0 CHECK (shipping_paise >= 0),
  tax_paise INT NOT NULL DEFAULT 0 CHECK (tax_paise >= 0),
  total_paise INT NOT NULL CHECK (total_paise >= 0),

  -- Coupon
  coupon_code TEXT,
  coupon_id UUID REFERENCES coupons(id) ON DELETE SET NULL,
  discount_paise_breakdown JSONB, -- {coupon: X, campaign: Y, loyalty: Z}

  -- Shipping
  shipping_method TEXT,
  shipping_estimate_days INT,
  shipping_address JSONB,

  -- Payment
  payment_intent_id UUID,
  payment_method TEXT,
  payment_status TEXT NOT NULL DEFAULT 'PENDING',
  paid_at TIMESTAMPTZ,

  -- Timing
  confirmed_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  cancel_reason TEXT,

  -- Metadata
  idempotency_key TEXT NOT NULL UNIQUE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_orders_number ON orders (order_number);
CREATE INDEX IF NOT EXISTS idx_orders_user ON orders (user_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders (status, created_at);
CREATE INDEX IF NOT EXISTS idx_orders_idempotency ON orders (idempotency_key);
CREATE INDEX IF NOT EXISTS idx_orders_payment_intent ON orders (payment_intent_id);

-- Vendor Orders (sub-orders)
CREATE TABLE IF NOT EXISTS vendor_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  vendor_id UUID NOT NULL REFERENCES vendors(id) ON DELETE RESTRICT,
  status vendor_order_status NOT NULL DEFAULT 'PENDING',

  -- Pricing
  subtotal_paise INT NOT NULL CHECK (subtotal_paise >= 0),
  commission_paise INT NOT NULL DEFAULT 0 CHECK (commission_paise >= 0),
  tax_paise INT NOT NULL DEFAULT 0 CHECK (tax_paise >= 0),
  shipping_paise INT NOT NULL DEFAULT 0 CHECK (shipping_paise >= 0),
  total_paise INT NOT NULL CHECK (total_paise >= 0),

  -- Commission
  commission_rate_bps INT NOT NULL DEFAULT 0, -- basis points
  commission_rule_id UUID,

  -- Timing
  accepted_at TIMESTAMPTZ,
  rejected_at TIMESTAMPTZ,
  ready_to_ship_at TIMESTAMPTZ,
  shipped_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  cancel_reason TEXT,

  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_vendor_orders_order ON vendor_orders (order_id);
CREATE INDEX IF NOT EXISTS idx_vendor_orders_vendor ON vendor_orders (vendor_id, status);
CREATE UNIQUE INDEX IF NOT EXISTS uq_vendor_orders_order_vendor ON vendor_orders (order_id, vendor_id);

-- Fulfilment Orders
CREATE TABLE IF NOT EXISTS fulfilment_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_order_id UUID NOT NULL REFERENCES vendor_orders(id) ON DELETE CASCADE,
  store_id UUID REFERENCES stores(id) ON DELETE SET NULL,
  warehouse_id UUID REFERENCES warehouses(id) ON DELETE SET NULL,
  status fulfilment_order_status NOT NULL DEFAULT 'PENDING',

  -- Assignment
  delivery_partner_id UUID REFERENCES users(id) ON DELETE SET NULL,
  assigned_at TIMESTAMPTZ,
  accepted_at TIMESTAMPTZ,

  -- Tracking
  tracking_number TEXT,
  tracking_url TEXT,
  carrier_name TEXT,

  -- Timing
  picked_at TIMESTAMPTZ,
  packed_at TIMESTAMPTZ,
  handed_over_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  failed_at TIMESTAMPTZ,
  failure_reason TEXT,

  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_fulfilment_orders_vendor ON fulfilment_orders (vendor_order_id);
CREATE INDEX IF NOT EXISTS idx_fulfilment_orders_partner ON fulfilment_orders (delivery_partner_id, status);
CREATE INDEX IF NOT EXISTS idx_fulfilment_orders_store ON fulfilment_orders (store_id, status);

-- Order Items
CREATE TABLE IF NOT EXISTS order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  vendor_order_id UUID REFERENCES vendor_orders(id) ON DELETE CASCADE,
  fulfilment_order_id UUID REFERENCES fulfilment_orders(id) ON DELETE SET NULL,
  product_variant_id UUID NOT NULL REFERENCES product_variants(id) ON DELETE RESTRICT,
  seller_id UUID REFERENCES vendors(id) ON DELETE SET NULL,

  -- Snapshots
  product_name TEXT NOT NULL,
  variant_title TEXT NOT NULL,
  variant_sku TEXT NOT NULL,
  seller_sku TEXT,

  quantity INT NOT NULL CHECK (quantity > 0),
  unit_price_paise INT NOT NULL CHECK (unit_price_paise >= 0),
  compare_at_price_paise INT,
  line_subtotal_paise INT NOT NULL CHECK (line_subtotal_paise >= 0),
  line_discount_paise INT NOT NULL DEFAULT 0,
  line_tax_paise INT NOT NULL DEFAULT 0,

  -- Fulfilment
  fulfilment_type TEXT NOT NULL DEFAULT 'STANDARD', -- 'STANDARD' | 'QUICK'
  store_id UUID REFERENCES stores(id) ON DELETE SET NULL,
  warehouse_id UUID REFERENCES warehouses(id) ON DELETE SET NULL,

  -- Status
  status TEXT NOT NULL DEFAULT 'PENDING', -- mirrors parent or vendor_order
  fulfilled_quantity INT NOT NULL DEFAULT 0,
  cancelled_quantity INT NOT NULL DEFAULT 0,
  returned_quantity INT NOT NULL DEFAULT 0,

  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items (order_id);
CREATE INDEX IF NOT EXISTS idx_order_items_vendor ON order_items (vendor_order_id);
CREATE INDEX IF NOT EXISTS idx_order_items_fulfilment ON order_items (fulfilment_order_id);
CREATE INDEX IF NOT EXISTS idx_order_items_variant ON order_items (product_variant_id);

-- Returns
CREATE TABLE IF NOT EXISTS returns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  vendor_order_id UUID REFERENCES vendor_orders(id) ON DELETE SET NULL,
  order_item_id UUID NOT NULL REFERENCES order_items(id) ON DELETE RESTRICT,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  vendor_id UUID REFERENCES vendors(id) ON DELETE SET NULL,
  status return_status NOT NULL DEFAULT 'REQUESTED',
  reason TEXT NOT NULL,
  quantity INT NOT NULL CHECK (quantity > 0),
  refund_paise INT CHECK (refund_paise >= 0),
  approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  rejected_by UUID REFERENCES users(id) ON DELETE SET NULL,
  rejected_at TIMESTAMPTZ,
  reject_reason TEXT,
  received_at TIMESTAMPTZ,
  inspected_at TIMESTAMPTZ,
  inspected_by UUID REFERENCES users(id) ON DELETE SET NULL,
  refunded_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_returns_order ON returns (order_id);
CREATE INDEX IF NOT EXISTS idx_returns_user ON returns (user_id);
CREATE INDEX IF NOT EXISTS idx_returns_vendor ON returns (vendor_id, status);

-- Checkout outbox events
-- Events: CART_UPDATED, CHECKOUT_STARTED, CHECKOUT_CONFIRMED, ORDER_PLACED, ORDER_CANCELLED, PAYMENT_CAPTURED, PAYMENT_FAILED, REFUND_INITIATED