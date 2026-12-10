# PHILPZO Commerce — Domain Boundaries & Data Ownership

## 1. Strict Modular Ownership Rules (`[SOURCE]`)

1. **Private Persistence Boundaries:** Each NestJS domain module owns its database tables/schemas. A module **must never** run direct SQL/ORM queries against another module's tables.
2. **Synchronous Calls via Explicit Application Interfaces:** Cross-module reads/commands (e.g., `cart-checkout` requesting price/stock validation from `offers-pricing` and `inventory`) invoke documented NestJS service interfaces/ports, never internal repositories.
3. **Asynchronous Integration via Transactional Outbox:** State changes requiring side effects across domains (e.g., order confirmed → notifications, analytics projection, search reindex) write an `outbox_events` row in the **same PostgreSQL ACID transaction** as the domain mutation. A publisher dispatches reliably, and consumers deduplicate by `event_id`.
4. **Canonical Truth vs Projections:** PostgreSQL 16 + PostGIS holds transactional truth. Redis, Meilisearch/OpenSearch, and analytics tables/materialized views are **rebuildable projections** or disposable cache.

---

## 2. Bounded Context Map

| Module                                               | Owned Entities / Tables                                                                                                                                                                                  | Core Responsibilities                                                                                                                                                                          | Public Ports / Events Emitted                                                 |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| **Identity (`identity`)**                            | `users`, `auth_sessions`, `refresh_tokens`, `roles`, `permissions`, `user_role_assignments`                                                                                                              | Registration, Argon2id credentials, OTP adapter, JWT + rotating refresh sessions, reuse detection, realms, RBAC/ABAC scopes, Admin MFA.                                                        | `AuthGuard`, `RealmGuard`, `MfaGuard`, `UserAuthAuditEvent`                   |
| **Catalog (`catalog`)**                              | `categories`, `brands`, `products`, `product_variants`, `media_assets`                                                                                                                                   | Hierarchical category tree, attribute schemas, master product/variant registry, media provenance & S3 signed upload pipeline, catalog moderation states.                                       | `CatalogReadPort`, `ProductApprovedEvent`, `ProductSuspendedEvent`            |
| **Vendors (`vendors`)**                              | `vendors`, `vendor_memberships`, `vendor_documents`                                                                                                                                                      | Vendor onboarding applications, private KYC metadata/review workflow, vendor staff roles & `vendor_id` scoping.                                                                                | `VendorScopePort`, `VendorApprovedEvent`, `VendorSuspendedEvent`              |
| **Offers & Pricing (`offers-pricing`)**              | `vendor_offers`, `offer_price_history`                                                                                                                                                                   | Seller-specific pricing/SLA against master variants, deterministic offer ranking, append-only price history.                                                                                   | `OfferPricingPort`, `OfferChangedEvent`                                       |
| **Inventory (`inventory`)**                          | `inventory_balances`, `inventory_movements`, `inventory_reservations`                                                                                                                                    | Location-scoped stock (`on_hand`, `reserved`, `safety_stock`), atomic locking/reservations, expiry reaper, transfers, receiving, cycle counts.                                                 | `InventoryReservationPort`, `StockChangedEvent`                               |
| **Promotions (`promotions`)**                        | `coupons`, `campaigns`, `redemptions`                                                                                                                                                                    | Effective-dated coupons, budget caps, stackability rules, per-user redemption limits.                                                                                                          | `PromotionEvalPort`                                                           |
| **Cart & Checkout (`cart-checkout`)**                | `carts`, `cart_items`, `checkout_sessions`, `quote_lines`                                                                                                                                                | Server quote engine (integer paise), serviceability & split preview, atomic stock reservation orchestration, quote expiry, idempotent confirm.                                                 | `CheckoutConfirmedEvent`                                                      |
| **Orders (`orders`)**                                | `orders`, `vendor_orders`, `fulfilment_orders`, `order_items`, `returns`                                                                                                                                 | Three-tier order split, state machines, vendor accept/reject, item-level cancel, partial fulfilment, return eligibility & orchestration.                                                       | `OrderConfirmedEvent`, `VendorOrderStateChangedEvent`, `ReturnApprovedEvent`  |
| **Payments & Ledger (`payments-ledger`)**            | `payment_intents`, `payment_attempts`, `webhook_inbox`, `refunds`, `ledger_accounts`, `ledger_transactions`, `ledger_entries`, `commission_rules`, `tax_rules`, `settlement_batches`, `settlement_lines` | `PaymentGateway` adapter (Razorpay + dev simulator), signed webhook inbox, immutable double-entry ledger, effective-dated commissions/tax config, refunds, settlement batches, reconciliation. | `PaymentCapturedEvent`, `RefundSucceededEvent`, `SettlementBatchSettledEvent` |
| **Fulfilment & Shipping (`fulfilment`, `shipping`)** | `shipments`, `tracking_events`                                                                                                                                                                           | Routes lines to standard vs quick mode; `CourierProvider` adapter, AWB/labels, normalized tracking & NDR webhook handling.                                                                     | `ShipmentStatusUpdatedEvent`                                                  |
| **Quick Commerce (`quick-commerce`)**                | `stores`, `warehouses`, `quick_commerce_zones`, `zone_capacity`                                                                                                                                          | PostGIS zone polygons (`GiST`), store spatial points, operating hours, slots, pick/pack capacity, distance/ETA adapter, capacity-aware promise calculation.                                    | `ServiceabilityPort`, `SlotCapacityReservedEvent`                             |
| **Delivery Partners (`delivery-partners`)**          | `delivery_profiles`, `shifts`, `assignments`, `location_pings`                                                                                                                                           | Driver KYC state, duty shifts, fair/capacity-aware assignment, race-safe accept/decline, proof of delivery, duty-only consented location pings.                                                | `AssignmentUpdatedEvent`                                                      |
| **Reviews & Q&A (`reviews-qa`)**                     | `reviews`, `questions`, `answers`                                                                                                                                                                        | Verified-purchase review gating (`order_item` reference), moderation.                                                                                                                          | `ReviewModeratedEvent`                                                        |
| **Support & Disputes (`support`)**                   | `support_tickets`, `disputes`                                                                                                                                                                            | Customer/vendor/order tickets, SLA tracking, bounded support refund authority, restricted internal notes.                                                                                      | `TicketUpdatedEvent`                                                          |
| **Notifications (`notifications`)**                  | `notifications`, `templates`, `preferences`                                                                                                                                                              | Multi-channel email/SMS/push adapters, consent & suppression enforcement, BullMQ retryable delivery.                                                                                           | Consumes domain events from outbox                                            |
| **Admin, Audit & Flags (`admin-audit`)**             | `audit_logs`, `outbox_events`, `feature_flags`, `configuration_versions`                                                                                                                                 | Append-only audit log, effective-dated configuration, feature flags, break-glass tracking.                                                                                                     | `ConfigVersionPublishedEvent`                                                 |
| **Analytics (`analytics`)**                          | `analytics_aggregates` (read projections)                                                                                                                                                                | Event-sourced read models with source watermark, `generated_at`, timezone, and explicit denominator definitions.                                                                               | Consumes domain events from outbox                                            |

---

## 3. Conceptual Entity-Relationship Baseline (`[SOURCE]` Section 8.2)

```mermaid
erDiagram
  CUSTOMER ||--o{ CART : owns
  CUSTOMER ||--o{ CUSTOMER_ORDER : places
  PRODUCT ||--o{ VARIANT : has
  VARIANT ||--o{ VENDOR_OFFER : listed_as
  VENDOR ||--o{ VENDOR_OFFER : creates
  VENDOR ||--o{ STORE : operates
  STORE ||--o{ INVENTORY_BALANCE : holds
  VARIANT ||--o{ INVENTORY_BALANCE : stocked
  CUSTOMER_ORDER ||--|{ VENDOR_ORDER : splits_into
  VENDOR_ORDER ||--|{ FULFILMENT_ORDER : fulfilled_by
  FULFILMENT_ORDER ||--|{ ORDER_ITEM : contains
  CUSTOMER_ORDER ||--o{ PAYMENT_INTENT : paid_by
  PAYMENT_INTENT ||--o{ PAYMENT_ATTEMPT : attempts
  PAYMENT_INTENT ||--o{ REFUND : refunded_by
  LEDGER_TRANSACTION ||--|{ LEDGER_ENTRY : posts
  VENDOR ||--o{ SETTLEMENT_BATCH : receives
  SETTLEMENT_BATCH ||--|{ SETTLEMENT_LINE : includes
  VENDOR_ORDER ||--o{ SHIPMENT : ships
  FULFILMENT_ORDER ||--o{ DELIVERY_ASSIGNMENT : dispatched_as
  VENDOR ||--o{ VENDOR_MEMBERSHIP : grants
  USER ||--o{ AUTH_SESSION : has
  USER ||--o{ AUDIT_LOG : acts
```

---

## 4. Non-Negotiable Data & Financial Invariants

1. **Integer Paise:** Every monetary column uses integer paise (`BIGINT` or `INTEGER` depending on range; `BIGINT` recommended for ledger/batch totals). Floating-point types (`FLOAT`, `DOUBLE`, `REAL`) are prohibited for money (`[SOURCE]`).
2. **UTC & UUID Strategy:** All timestamps stored in UTC (`TIMESTAMPTZ`); consistent primary-key strategy (`UUIDv7` or `UUIDv4` selected uniformly across all tables in Phase 1).
3. **Immutable Double-Entry Accounting:** Every `ledger_transaction` must sum to zero (`SUM(debit_paise) == SUM(credit_paise)`) per currency. Posted `ledger_entries` are append-only (`UPDATE`/`DELETE` forbidden at application and DB privilege/trigger level).
4. **Concurrency-Safe Stock:** `inventory_balances` mutations occur inside short, deadlock-safe transactions using `SELECT ... FOR UPDATE` (or atomic conditional updates with `CHECK (on_hand >= reserved AND reserved >= 0)`).
5. **Tenant Scoping:** Every vendor/store/warehouse-owned table enforces ownership via `vendor_id` / `location_id` FK and mandatory server-side realm/scope predicates.
