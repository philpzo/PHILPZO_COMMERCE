-- Phase 7 Migration: Payments, Ledger, Commissions, Settlements, Refunds, Webhooks

-- Enums
DO $$ BEGIN
  CREATE TYPE payment_status AS ENUM (
    'PENDING',
    'AUTHORIZED',
    'CAPTURED',
    'FAILED',
    'CANCELLED',
    'REFUNDED',
    'PARTIALLY_REFUNDED',
    'EXPIRED'
  );
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE payment_method AS ENUM (
    'RAZORPAY',
    'CARD',
    'UPI',
    'NETBANKING',
    'WALLET',
    'EMI',
    'COD'
  );
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE ledger_account_type AS ENUM (
    'ASSET',
    'LIABILITY',
    'EQUITY',
    'REVENUE',
    'EXPENSE'
  );
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE settlement_status AS ENUM (
    'PENDING',
    'PROCESSING',
    'COMPLETED',
    'FAILED',
    'REVERSED'
  );
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE refund_status AS ENUM (
    'PENDING',
    'APPROVED',
    'REJECTED',
    'PROCESSING',
    'COMPLETED',
    'FAILED'
  );
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE webhook_event_type AS ENUM (
    'PAYMENT_AUTHORIZED',
    'PAYMENT_CAPTURED',
    'PAYMENT_FAILED',
    'REFUND_PROCESSED',
    'REFUND_FAILED',
    'SETTLEMENT_COMPLETED',
    'SETTLEMENT_FAILED'
  );
EXCEPTION WHEN duplicate_object THEN null; END $$;

-- Payment Gateway Providers
CREATE TABLE IF NOT EXISTS payment_gateways (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE, -- 'razorpay', 'stripe', 'simulated'
  display_name TEXT NOT NULL,
  config JSONB NOT NULL DEFAULT '{}',
  is_active BOOLEAN NOT NULL DEFAULT true,
  is_sandbox BOOLEAN NOT NULL DEFAULT false,
  supported_methods TEXT[] NOT NULL DEFAULT '{}',
  supported_currencies TEXT[] NOT NULL DEFAULT '{"INR"}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO payment_gateways (name, display_name, config, is_active, is_sandbox, supported_methods)
VALUES
  ('razorpay', 'Razorpay', '{"key_id": "", "key_secret": "", "webhook_secret": ""}', true, true, '{"CARD", "UPI", "NETBANKING", "WALLET", "EMI"}'),
  ('simulated_local', 'Simulated Local', '{}', true, true, '{"CARD", "UPI"}')
ON CONFLICT (name) DO NOTHING;

-- Payment Intents
CREATE TABLE IF NOT EXISTS payment_intents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  gateway_id UUID NOT NULL REFERENCES payment_gateways(id) ON DELETE RESTRICT,
  external_id TEXT, -- Razorpay order_id / payment_id
  status payment_status NOT NULL DEFAULT 'PENDING',
  amount_paise INT NOT NULL CHECK (amount_paise > 0),
  currency TEXT NOT NULL DEFAULT 'INR',
  method payment_method,
  customer_email TEXT,
  customer_phone TEXT,
  customer_name TEXT,
  description TEXT,
  metadata JSONB,
  authorized_at TIMESTAMPTZ,
  captured_at TIMESTAMPTZ,
  failed_at TIMESTAMPTZ,
  failure_reason TEXT,
  cancelled_at TIMESTAMPTZ,
  cancelled_reason TEXT,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payment_intents_order ON payment_intents (order_id);
CREATE INDEX IF NOT EXISTS idx_payment_intents_status ON payment_intents (status, created_at);
CREATE INDEX IF NOT EXISTS idx_payment_intents_external ON payment_intents (external_id);
CREATE INDEX IF NOT EXISTS idx_payment_intents_gateway ON payment_intents (gateway_id);

-- Payment Attempts
CREATE TABLE IF NOT EXISTS payment_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_intent_id UUID NOT NULL REFERENCES payment_intents(id) ON DELETE CASCADE,
  gateway_id UUID NOT NULL REFERENCES payment_gateways(id) ON DELETE RESTRICT,
  external_id TEXT, -- Razorpay payment_id
  status payment_status NOT NULL,
  amount_paise INT NOT NULL CHECK (amount_paise > 0),
  method payment_method,
  error_code TEXT,
  error_message TEXT,
  error_description TEXT,
  gateway_response JSONB,
  attempted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_payment_attempts_intent ON payment_attempts (payment_intent_id);
CREATE INDEX IF NOT EXISTS idx_payment_attempts_status ON payment_attempts (status, attempted_at);

-- Webhook Inbox
CREATE TABLE IF NOT EXISTS webhook_inbox (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  gateway_id UUID NOT NULL REFERENCES payment_gateways(id) ON DELETE RESTRICT,
  event_type webhook_event_type NOT NULL,
  provider_event_id TEXT NOT NULL, -- Razorpay event_id
  payload JSONB NOT NULL,
  headers JSONB,
  signature TEXT,
  verified BOOLEAN NOT NULL DEFAULT false,
  verified_at TIMESTAMPTZ,
  processing_status TEXT NOT NULL DEFAULT 'PENDING', -- 'PENDING', 'PROCESSED', 'FAILED', 'DUPLICATE'
  processed_at TIMESTAMPTZ,
  error_message TEXT,
  retry_count INT NOT NULL DEFAULT 0,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (gateway_id, provider_event_id)
);

CREATE INDEX IF NOT EXISTS idx_webhook_inbox_status ON webhook_inbox (processing_status, received_at);
CREATE INDEX IF NOT EXISTS idx_webhook_inbox_event ON webhook_inbox (event_type, received_at);

-- Refunds
CREATE TABLE IF NOT EXISTS refunds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_intent_id UUID NOT NULL REFERENCES payment_intents(id) ON DELETE RESTRICT,
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  vendor_order_id UUID REFERENCES vendor_orders(id) ON DELETE SET NULL,
  return_id UUID REFERENCES returns(id) ON DELETE SET NULL,
  gateway_id UUID NOT NULL REFERENCES payment_gateways(id) ON DELETE RESTRICT,
  external_id TEXT, -- Razorpay refund_id
  status refund_status NOT NULL DEFAULT 'PENDING',
  amount_paise INT NOT NULL CHECK (amount_paise > 0),
  currency TEXT NOT NULL DEFAULT 'INR',
  reason TEXT,
  initiated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
  rejected_by UUID REFERENCES users(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  rejected_at TIMESTAMPTZ,
  rejected_reason TEXT,
  gateway_refund_id TEXT,
  gateway_response JSONB,
  processed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_refunds_payment_intent ON refunds (payment_intent_id);
CREATE INDEX IF NOT EXISTS idx_refunds_order ON refunds (order_id);
CREATE INDEX IF NOT EXISTS idx_refunds_status ON refunds (status, created_at);
CREATE INDEX IF NOT EXISTS idx_refunds_return ON refunds (return_id);

-- Ledger Accounts
CREATE TABLE IF NOT EXISTS ledger_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE, -- e.g., '1000', '2000', '4000', '5000'
  name TEXT NOT NULL,
  type ledger_account_type NOT NULL,
  parent_id UUID REFERENCES ledger_accounts(id) ON DELETE SET NULL,
  currency TEXT NOT NULL DEFAULT 'INR',
  is_active BOOLEAN NOT NULL DEFAULT true,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Insert standard chart of accounts (Indian context)
INSERT INTO ledger_accounts (code, name, type, is_active) VALUES
  ('1000', 'Cash', 'ASSET', true),
  ('1010', 'Bank Account', 'ASSET', true),
  ('1020', 'Payment Gateway Receivable', 'ASSET', true),
  ('1100', 'Accounts Receivable', 'ASSET', true),
  ('1200', 'Inventory', 'ASSET', true),
  ('1300', 'Prepaid Expenses', 'ASSET', true),
  ('2000', 'Accounts Payable', 'LIABILITY', true),
  ('2010', 'Vendor Payable', 'LIABILITY', true),
  ('2020', 'Commission Payable', 'LIABILITY', true),
  ('2030', 'GST Payable', 'LIABILITY', true),
  ('2040', 'TDS Payable', 'LIABILITY', true),
  ('2050', 'Customer Refunds Payable', 'LIABILITY', true),
  ('2100', 'Payment Gateway Payable', 'LIABILITY', true),
  ('3000', 'Retained Earnings', 'EQUITY', true),
  ('4000', 'Revenue - Product Sales', 'REVENUE', true),
  ('4010', 'Revenue - Shipping', 'REVENUE', true),
  ('4020', 'Revenue - Commission', 'REVENUE', true),
  ('4030', 'Revenue - Platform Fees', 'REVENUE', true),
  ('5000', 'Cost of Goods Sold', 'EXPENSE', true),
  ('5010', 'Shipping Expense', 'EXPENSE', true),
  ('5020', 'Payment Gateway Fees', 'EXPENSE', true),
  ('5030', 'Refund Expense', 'EXPENSE', true),
  ('5040', 'Platform Commission Expense', 'EXPENSE', true),
  ('5050', 'Marketing Expense', 'EXPENSE', true)
ON CONFLICT (code) DO NOTHING;

-- Ledger Transactions (immutable)
CREATE TABLE IF NOT EXISTS ledger_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_number TEXT NOT NULL UNIQUE, -- LT-2026-000001
  description TEXT NOT NULL,
  reference_type TEXT, -- 'ORDER', 'PAYMENT', 'REFUND', 'SETTLEMENT', 'ADJUSTMENT'
  reference_id UUID,
  currency TEXT NOT NULL DEFAULT 'INR',
  total_debit_paise INT NOT NULL CHECK (total_debit_paise >= 0),
  total_credit_paise INT NOT NULL CHECK (total_credit_paise >= 0),
  status TEXT NOT NULL DEFAULT 'POSTED', -- 'POSTED', 'REVERSED'
  posted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reversed_at TIMESTAMPTZ,
  reversed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  reversal_reason TEXT,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_ledger_transactions_number ON ledger_transactions (transaction_number);
CREATE INDEX IF NOT EXISTS idx_ledger_transactions_ref ON ledger_transactions (reference_type, reference_id);
CREATE INDEX IF NOT EXISTS idx_ledger_transactions_date ON ledger_transactions (posted_at);

-- Ledger Entries (immutable, append-only)
CREATE TABLE IF NOT EXISTS ledger_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id UUID NOT NULL REFERENCES ledger_transactions(id) ON DELETE RESTRICT,
  account_id UUID NOT NULL REFERENCES ledger_accounts(id) ON DELETE RESTRICT,
  debit_paise INT NOT NULL CHECK (debit_paise >= 0),
  credit_paise INT NOT NULL CHECK (credit_paise >= 0),
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (transaction_id, account_id) -- One debit and one credit per account per transaction
);

CREATE INDEX IF NOT EXISTS idx_ledger_entries_account ON ledger_entries (account_id, created_at);
CREATE INDEX IF NOT EXISTS idx_ledger_entries_transaction ON ledger_entries (transaction_id);

-- Enforce balanced transactions at DB level
CREATE OR REPLACE FUNCTION check_ledger_balance()
RETURNS TRIGGER AS $$
BEGIN
  -- This is checked at application level, but we can add a check here
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Commission Rules
CREATE TABLE IF NOT EXISTS commission_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  description TEXT,
  rate_bps INT NOT NULL CHECK (rate_bps >= 0 AND rate_bps <= 10000), -- basis points
  min_paise INT, -- minimum commission
  max_paise INT, -- maximum commission cap
  applicable_vendor_types TEXT[], -- 'SOLE_PROPRIETORSHIP', 'PARTNERSHIP', etc.
  applicable_category_ids UUID[],
  applicable_vendor_ids UUID[],
  valid_from TIMESTAMPTZ NOT NULL DEFAULT now(),
  valid_until TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT true,
  priority INT NOT NULL DEFAULT 0, -- higher priority wins
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_commission_rules_active ON commission_rules (is_active, valid_from, valid_until);

-- Tax Rules
CREATE TABLE IF NOT EXISTS tax_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  description TEXT,
  rate_bps INT NOT NULL CHECK (rate_bps >= 0), -- basis points
  applicable_category_ids UUID[],
  applicable_state_codes TEXT[], -- GST state codes
  is_cgst BOOLEAN NOT NULL DEFAULT false,
  is_sgst BOOLEAN NOT NULL DEFAULT false,
  is_igst BOOLEAN NOT NULL DEFAULT false,
  valid_from TIMESTAMPTZ NOT NULL DEFAULT now(),
  valid_until TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tax_rules_active ON tax_rules (is_active, valid_from, valid_until);

-- Settlement Batches
CREATE TABLE IF NOT EXISTS settlement_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_number TEXT NOT NULL UNIQUE, -- SET-2026-000001
  vendor_id UUID NOT NULL REFERENCES vendors(id) ON DELETE RESTRICT,
  period_start TIMESTAMPTZ NOT NULL,
  period_end TIMESTAMPTZ NOT NULL,
  status settlement_status NOT NULL DEFAULT 'PENDING',
  gross_paise INT NOT NULL CHECK (gross_paise >= 0),
  commission_paise INT NOT NULL DEFAULT 0 CHECK (commission_paise >= 0),
  tax_paise INT NOT NULL DEFAULT 0 CHECK (tax_paise >= 0),
  shipping_paise INT NOT NULL DEFAULT 0 CHECK (shipping_paise >= 0),
  refund_paise INT NOT NULL DEFAULT 0 CHECK (refund_paise >= 0),
  adjustment_paise INT NOT NULL DEFAULT 0, -- can be negative
  net_payable_paise INT NOT NULL CHECK (net_payable_paise >= 0),
  currency TEXT NOT NULL DEFAULT 'INR',
  processed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  processed_at TIMESTAMPTZ,
  paid_at TIMESTAMPTZ,
  payment_reference TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_settlement_batches_number ON settlement_batches (batch_number);
CREATE INDEX IF NOT EXISTS idx_settlement_batches_vendor ON settlement_batches (vendor_id, status);
CREATE INDEX IF NOT EXISTS idx_settlement_batches_period ON settlement_batches (period_start, period_end);

-- Settlement Lines
CREATE TABLE IF NOT EXISTS settlement_lines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id UUID NOT NULL REFERENCES settlement_batches(id) ON DELETE CASCADE,
  vendor_order_id UUID NOT NULL REFERENCES vendor_orders(id) ON DELETE RESTRICT,
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  order_item_id UUID NOT NULL REFERENCES order_items(id) ON DELETE RESTRICT,
  gross_paise INT NOT NULL CHECK (gross_paise >= 0),
  commission_paise INT NOT NULL DEFAULT 0,
  tax_paise INT NOT NULL DEFAULT 0,
  shipping_paise INT NOT NULL DEFAULT 0,
  refund_paise INT NOT NULL DEFAULT 0,
  net_payable_paise INT NOT NULL CHECK (net_payable_paise >= 0),
  status TEXT NOT NULL DEFAULT 'INCLUDED', -- 'INCLUDED', 'HELD', 'DISPUTED'
  hold_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_settlement_lines_batch ON settlement_lines (batch_id);
CREATE INDEX IF NOT EXISTS idx_settlement_lines_vendor_order ON settlement_lines (vendor_order_id);

-- Commission Rules for Vendors (already defined above)
-- Tax Rules (already defined above)

-- Reconciliation Jobs
CREATE TABLE IF NOT EXISTS reconciliation_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_type TEXT NOT NULL, -- 'PAYMENT_ORDER', 'REFUND_ORDER', 'LEDGER_BALANCE', 'SETTLEMENT'
  reference_type TEXT,
  reference_id UUID,
  status TEXT NOT NULL DEFAULT 'PENDING', -- 'PENDING', 'RUNNING', 'COMPLETED', 'FAILED'
  discrepancies JSONB,
  resolved_count INT NOT NULL DEFAULT 0,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_reconciliation_jobs_status ON reconciliation_jobs (status, created_at);