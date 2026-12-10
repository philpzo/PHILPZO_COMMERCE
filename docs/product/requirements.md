# PHILPZO Commerce — Product Requirements Baseline

- **Company / Owner:** PHILPZO (`[PHILPZO]`)
- **Founder & Proprietor:** Sujan S (`[PHILPZO]`)
- **Product Name:** PHILPZO Commerce (`[PHILPZO]`)
- **Tagline:** THINK BEYOND. CREATE BEYOND. (`[PHILPZO]`)
- **Initial Market & Currency:** India-first | INR (`₹`), stored as integer paise (`₹1 = 100 paise`) (`[SOURCE]`)
- **Status:** Phase 0 Discovery & Architecture Baseline — **Software product under development**; no live commercial marketplace, customer base, vendor partnerships, revenue, registrations, or production deployments are claimed (`[PHILPZO]`).

---

## 1. Executive Vision & Hybrid Commerce Model

PHILPZO Commerce combines three commerce models into one coherent customer experience while separating operational workspaces by authorization realm (`[SOURCE]`, `[PHILPZO]`):

1. **Multi-category marketplace e-commerce (Standard Shipping):** Nationwide/regional shipping via courier adapters (`[SOURCE]`).
2. **Multi-vendor offer competition:** Multiple vendors can list independent offers (price, stock, SLA, seller quality indicators) against a single approved platform master product/variant, ranked on transparent deterministic factors (`[SOURCE]`).
3. **Hyperlocal quick commerce:** Store/dark-store fulfilment within PostGIS-defined service zones using local delivery partners, with capacity-aware delivery promises (never a hard-coded universal 10-minute claim) (`[SOURCE]`).

A single customer checkout may span multiple vendors and both fulfilment modes (standard + quick). Internally, the customer order splits into **vendor orders** and **fulfilment orders**, each with independent lifecycle state, returns, and payout accounting (`[SOURCE]`).

---

## 2. Product Families & User Roles

### 2.1 Five Product Families (`[SOURCE]`)

| Product Family           | Target Platform              | Primary Users                                                                                                     |
| ------------------------ | ---------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Customer Web & PWA       | Next.js / React / TypeScript | Guests, Customers                                                                                                 |
| Customer Mobile          | Flutter (Android / iOS)      | Customers                                                                                                         |
| Vendor Portal            | Next.js / React / TypeScript | Vendor Owners, Vendor Staff                                                                                       |
| Admin Console            | Next.js / React / TypeScript | Super Admin, Marketplace Admin, Finance Admin, Support Agent, Catalog Moderator, Fraud Analyst, Read-Only Auditor |
| Warehouse & Store Portal | Next.js / React / TypeScript | Store Managers, Warehouse Staff                                                                                   |
| Delivery Partner App     | Flutter (Android / iOS)      | Delivery Partners                                                                                                 |

> Note: Customer Web/PWA and Customer Mobile serve the customer experience; operationally these span the five source product families (customer web/PWA/mobile, vendor portal, admin console, delivery app, warehouse/store portal) (`[SOURCE]`).

### 2.2 Stakeholder Roles & Authorization Realms (`[SOURCE]`, `[PHILPZO]`)

| Role                  | Auth Realm              | Core Responsibilities & Scope Boundaries                                                                                                                                                         |
| --------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Customer**          | `customer`              | Guest browse, register/login, addresses, serviceability check, cart, checkout, payments, tracking, partial cancel, returns, verified reviews, support tickets.                                   |
| **Vendor Owner**      | `vendor`                | Onboarding/KYC submission, vendor profile, staff invitations/roles, catalog mapping/submissions, offers, vendor-scoped inventory, order accept/reject/ready, settlements, disputes.              |
| **Vendor Staff**      | `vendor`                | Scoped permissions within owning `vendor_id` only; zero cross-vendor access.                                                                                                                     |
| **Store Manager**     | `operations` / `vendor` | Store hours, pick waves, substitution policy, packing, handover, local store inventory (`store_id` scoped).                                                                                      |
| **Warehouse Staff**   | `operations`            | Receiving, put-away, transfers, cycle counts, batches/expiry (where applicable), discrepancy handling (`warehouse_id` scoped).                                                                   |
| **Delivery Partner**  | `delivery`              | Profile/KYC status, shift on/off, assignment accept/decline, pickup checklist, navigation handoff, delivery proof, exception/NDR, earnings. Location pings only while on active duty/assignment. |
| **Super Admin**       | `admin`                 | Mandatory MFA; audited role/permission management, break-glass controls, system configuration.                                                                                                   |
| **Marketplace Admin** | `admin`                 | Mandatory MFA; marketplace operations, vendor/KYC review, order intervention.                                                                                                                    |
| **Finance Admin**     | `admin`                 | Mandatory MFA; refund approvals, commission rules, settlement batches, reconciliation, tax reports.                                                                                              |
| **Support Agent**     | `admin`                 | Minimum required customer/order PII view, ticket handling, bounded refund authority.                                                                                                             |
| **Catalog Moderator** | `admin`                 | Approve/reject product, variant, and media submissions with mandatory reason & audit.                                                                                                            |
| **Fraud Analyst**     | `admin`                 | Risk queues, flags, holds, reasoned manual decisions (no opaque irreversible AI automation).                                                                                                     |
| **Read-Only Auditor** | `admin`                 | Read-only inspection of append-only audit logs, ledger/settlement reports, and configuration history.                                                                                            |

---

## 3. Functional Requirements by Domain

### 3.1 Identity, Auth & Access Control (`[SOURCE]`)

- Separate authorization realms (`customer`, `vendor`, `admin`, `delivery`, plus scoped `operations` store/warehouse access).
- Argon2id password hashing; short-lived JWT access tokens; rotating refresh tokens with family tracking and reuse detection/revocation.
- OTP authentication behind a provider adapter (dev mail/log catcher only locally; disabled in production until SMS provider/DLT compliance `[EXTERNAL DEPENDENCY]` `[LEGAL REVIEW]`).
- Mandatory MFA for privileged admin access; every role assignment and privileged action logged to append-only `audit_logs`.
- Strict server-side `vendor_id` / `store_id` / `warehouse_id` enforcement on all queries and mutations (never UI-only).

### 3.2 Catalog, Taxonomy & Media Provenance (`[SOURCE]`, `[PHILPZO]`)

- Configurable hierarchical category tree (not hard-coded). Seed data must be explicitly labelled `DEMO` with non-real vendor identities.
- Suggested initial demo categories: Electronics, Fashion, Home & Kitchen, Beauty & Personal Care, Grocery, Books & Stationery, Sports & Outdoors, Toys, Pet Supplies, Daily Essentials.
- **Regulated/restricted categories** (medicines, alcohol, tobacco, weapons, and similar) **disabled by default** until qualified legal review, licensing workflows, and operational controls are approved (`[LEGAL REVIEW]`).
- Strict separation between **platform master product/variant** and **vendor offer**; multiple vendors can compete on the same approved variant.
- Category-driven attribute schemas (`JSONB` only for variable attributes), SKU, barcode, dimensions/weight, country of origin, and compliance metadata.
- Media provenance: every asset tracks source, uploader, rights/licence basis, moderation status, checksum, dimensions, alt text, and object key. Public APIs serve only approved products and approved media.
- Upload pipeline contract: signed URL, content-type/size validation, malware scanning hook, decode/re-encode, EXIF stripping, responsive derivatives, CDN cache, retention/deletion. No scraped competitor catalogs or broken hotlinks.

### 3.3 Vendor Onboarding, KYC & Offers (`[SOURCE]`, `[PHILPZO]`)

- Vendor application & onboarding state machine; KYC documents stored in private object storage with restricted access and audit.
- No auto-approval or false KYC completion claims; admin KYC decisions require reason and audit trail.
- Explainable deterministic baseline for offer ranking (price, availability, delivery estimate, seller quality inputs); `offer_price_history` recorded append-only.

### 3.4 Inventory & Warehouse Operations (`[SOURCE]`)

- Location-scoped `inventory_balances` (`on_hand`, `reserved`, `safety_stock`) derived/updated atomically under row lock (`SELECT FOR UPDATE` or atomic conditional update) with `on_hand >= reserved >= 0` invariants.
- Append-only `inventory_movements` ledger as source of truth for adjustments, receiving, put-away, transfers, cycle counts, and discrepancy reasons.
- Idempotent, expiring `inventory_reservations` to prevent oversell under concurrent checkout; safe release on timeout, payment failure, or cancellation.

### 3.5 Cart, Pricing & Mixed-Mode Checkout (`[SOURCE]`)

- Cart supports items across multiple vendors and both fulfilment modes.
- Server-generated, versioned quote (`checkout_sessions`, `quote_lines`); client-supplied prices, taxes, commissions, stock, or delivery promises are never trusted.
- All monetary values in integer paise (`₹1 = 100 paise`).
- Coupon/promotion evaluation, address validation, PostGIS serviceability check, multi-vendor & fulfilment-mode split preview, atomic stock reservation, quote expiry, and `Idempotency-Key` enforcement on checkout confirmation.

### 3.6 Payments, Ledger, Commissions & Settlements (`[SOURCE]`, `[LEGAL REVIEW]`)

- Provider-neutral `PaymentGateway` adapter: Razorpay primary adapter behind configuration (`[EXTERNAL DEPENDENCY]`), plus unmistakably labelled local-only simulated adapter blocked in production.
- Raw-body webhook signature verification, timestamp/replay protection, durable `webhook_inbox`, idempotent processing, and reconciliation jobs.
- **Immutable double-entry ledger** (`ledger_accounts`, `ledger_transactions`, `ledger_entries`): every transaction balances debit = credit per currency; corrections use reversal entries; posted entries cannot be edited or deleted. Never use a mutable vendor balance column as financial authority.
- Effective-dated `commission_rules` (category/vendor/campaign overrides and min/max caps) and `tax_rules` (GST/TCS/TDS structures configurable only after CA/legal review; never hard-code statutory tax rates `[LEGAL REVIEW]`).
- Preserved worked accounting example:
  - Item A `₹1,000` (`100000` paise) at `10%` commission → `₹900` (`90000` paise) vendor payable, `₹100` (`10000` paise) commission.
  - Item B `₹500` (`50000` paise) at `6%` commission → `₹470` (`47000` paise) vendor payable, `₹30` (`3000` paise) commission.
  - Total commission `₹130` (`13000` paise); customer delivery fee `₹40` (`4000` paise).
  - If Item B is returned: refund `₹500` (`50000` paise) and reverse vendor payable (`₹470`) and commission (`₹30`) per configured policy.
- Settlement eligibility gated on delivery confirmation, return window hold, and risk/legal holds; itemised `settlement_batches` and `settlement_lines`.
- COD eligibility configurable by category, value cap, geography, vendor, and risk score — **disabled by default until policy approval** (`[DECISION REQUIRED]`).

### 3.7 Orders, Standard Shipping, Quick Commerce & Delivery (`[SOURCE]`)

- Three-tier order hierarchy: `orders` (parent aggregate) → `vendor_orders` → `fulfilment_orders` → `order_items` with immutable line snapshots.
- Item-level cancellation, partial dispatch/delivery, and item-level return/refund orchestration without corrupting sibling lines.
- **Standard shipping:** `CourierProvider` adapter contract, AWB/label booking, tracking/NDR normalized events with source & last-updated timestamps (never fabricated live tracking).
- **Quick commerce:** Stores, PostGIS zone polygons (`GiST` indexed), operating hours, delivery slots, store pick/pack capacity, distance/ETA adapter (OSM/OSRM dev), and capacity-derived per-zone delivery promises.
- **Delivery partners:** Shift management, fairness/capacity/distance-aware dispatch assignment, accept/decline race safety, pickup/drop proof, NDR/exception reporting, consented duty-only location pings with retention limits.

### 3.8 Customer Engagement, Admin, Notifications & Analytics (`[SOURCE]`)

- Verified-purchase reviews and product Q&A with moderation.
- Support tickets/disputes with SLA tracking and PII-minimised agent views.
- Notification preferences, consent/suppression, and multi-channel adapters (email/SMS/push) via transactional outbox + BullMQ.
- Feature flags, effective-dated configuration versions, and append-only audit logs.
- Analytics read models/materialized projections sourced solely from real events with explicit date range, timezone, denominator, and watermark — zero hardcoded or fabricated metrics.

---

## 4. Non-Functional & UX Requirements

### 4.1 Design System (`[PHILPZO]`)

- **Color Palette:** Burgundy `#55263A` (primary actions, nav anchors), Antique Gold `#D6A84B` (sparingly for premium accents, never low-contrast small text), Warm Ivory `#F3EBDD` & White `#FFFFFF` (surfaces), Charcoal `#34302D` (typography).
- **Typography:** Plus Jakarta Sans (UI), Cormorant Garamond (selective editorial display), JetBrains Mono (IDs/technical metadata).
- **Required UI States:** Every screen must implement loading/skeleton, empty, error/retry, success, disabled, validation, and permission-denied states, plus WCAG-aligned keyboard navigation, semantic labels, and contrast.

### 4.2 Target Operational Metrics (`[SOURCE]` — Not Launch Claims)

| Area           | Metric                                             | Source Target | Measurement Rule                                                     |
| -------------- | -------------------------------------------------- | ------------- | -------------------------------------------------------------------- |
| Reliability    | Checkout success (excl. customer abandonment)      | `>98%`        | Define denominator, time window, and source events before reporting. |
| Payments       | Unreconciled payment-to-order mismatches after T+1 | `0`           | Daily reconciliation job watermark.                                  |
| Fulfilment     | Vendor acceptance within SLA                       | `>90%`        | Vendor order accept/reject timestamps.                               |
| Quick commerce | On-time delivery vs displayed promise              | `>90%`        | Promise snapshot vs delivery confirmation timestamp.                 |
| Catalog        | Live SKUs with verified images & attributes        | `>95%`        | Moderation & provenance status.                                      |
| Performance    | Product page p95 server time                       | `<300 ms`     | Measured under agreed load test profile.                             |
| Security       | Critical/high vulnerabilities open at launch       | `0`           | Verified pre-launch scan & triage.                                   |

### 4.3 Security, Privacy & Compliance (`[SOURCE]`, `[LEGAL REVIEW]`)

- OWASP ASVS/Top 10 alignment, CSP, CORS allowlist, CSRF where cookies are used, SSRF/XSS/SQLi controls, rate limiting, PII/secret log redaction.
- India legal/CA review required prior to commercial launch (`[LEGAL REVIEW]`): Consumer Protection (E-Commerce) Rules, GST/TCS/TDS, RBI/payment aggregation & marketplace settlement rules, DPDP Act privacy/consent/retention/deletion, KYC/AML, product licensing, grievance officer workflows.
