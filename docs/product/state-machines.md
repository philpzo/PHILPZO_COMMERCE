# PHILPZO Commerce — Core State Machines & Transition Rules

All state machines are enforced **server-side** inside database transactions with explicit allowed transitions, actor/realm authorization checks, and append-only audit/outbox emission (`[SOURCE]`).

---

## 1. End-to-End Checkout & Fulfilment Flow

```mermaid
flowchart TD
  A[Cart] --> B[Server Quote + Serviceability]
  B --> C[Atomic Inventory Reservations]
  C --> D[Payment Intent / Eligible COD]
  D --> E[Parent Customer Order]
  E --> F[Vendor Order Split]
  F --> G{Fulfilment Decision per Line}
  G -->|Standard| H[Pack + Courier Shipment]
  G -->|Quick| I[Store Pick + Local Dispatch]
  H --> J[Tracking / Delivery Confirmation]
  I --> J
  J --> K[Return Window / Hold]
  K --> L[Ledger Payable Eligibility]
  L --> M[Settlement Batch]
  J --> N[Review Eligible Items]
```

---

## 2. Vendor Onboarding & KYC State Machine

| State               | Allowed Next States                               | Actor / Gate                                                           |
| ------------------- | ------------------------------------------------- | ---------------------------------------------------------------------- |
| `DRAFT`             | `SUBMITTED`                                       | Vendor Applicant submits profile + required private KYC document keys. |
| `SUBMITTED`         | `UNDER_REVIEW`, `CHANGES_REQUESTED`               | Marketplace/Admin Reviewer begins review or requests fixes.            |
| `UNDER_REVIEW`      | `CHANGES_REQUESTED`, `APPROVED`, `REJECTED`       | Admin decision with mandatory reason & audit entry.                    |
| `CHANGES_REQUESTED` | `SUBMITTED`, `WITHDRAWN`                          | Vendor Applicant updates documents/details.                            |
| `APPROVED`          | `SUSPENDED`                                       | Admin with MFA + reason + audit; enables vendor catalog/offer actions. |
| `SUSPENDED`         | `APPROVED`, `TERMINATED`                          | Admin governance intervention.                                         |
| `REJECTED`          | `DRAFT` _(if re-application permitted by policy)_ | Policy-configurable `[DECISION REQUIRED]`.                             |

> **Invariant:** `SUBMITTED`, `UNDER_REVIEW`, and `CHANGES_REQUESTED` never grant live selling privileges or imply real-world KYC verification (`[PHILPZO]`).

---

## 3. Catalog Product & Media Moderation State Machine

| State               | Allowed Next States                         | Visibility & Rules                                                          |
| ------------------- | ------------------------------------------- | --------------------------------------------------------------------------- |
| `DRAFT`             | `PENDING_REVIEW`, `ARCHIVED`                | Visible only to submitting vendor/admin; hidden from public catalog.        |
| `PENDING_REVIEW`    | `APPROVED`, `CHANGES_REQUESTED`, `REJECTED` | Catalog Moderator reviews product attributes, rights/provenance, and media. |
| `CHANGES_REQUESTED` | `PENDING_REVIEW`, `ARCHIVED`                | Vendor edits and resubmits.                                                 |
| `APPROVED`          | `SUSPENDED`, `ARCHIVED`                     | Eligible for public catalog read APIs (provided approved media exists).     |
| `REJECTED`          | `DRAFT` _(new revision)_                    | Reason stored in moderation audit log.                                      |
| `SUSPENDED`         | `APPROVED`, `ARCHIVED`                      | Removed immediately from public search/catalog views.                       |

---

## 4. Inventory Reservation State Machine

| State       | Allowed Next States                  | Trigger / Invariant                                                                                   |
| ----------- | ------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| `ACTIVE`    | `COMMITTED`, `RELEASED`, `EXPIRED`   | Created atomically with `expires_at`; increments `inventory_balances.reserved`.                       |
| `COMMITTED` | `RETURNED_TO_STOCK` _(via movement)_ | Order confirmed/paid; decrements both `on_hand` and `reserved` atomically with `inventory_movements`. |
| `RELEASED`  | _(terminal)_                         | Checkout failure or pre-commit cancellation; decrements `reserved` idempotently.                      |
| `EXPIRED`   | _(terminal)_                         | Background reaper job after `expires_at`; safe & idempotent release of `reserved`.                    |

---

## 5. Payment Intent & Refund State Machine

### 5.1 Payment Intent

`CREATED` → `PENDING_PROVIDER` → `AUTHORIZED` _(optional capture step)_ → `CAPTURED`

- Failure paths: `CREATED` / `PENDING_PROVIDER` → `FAILED` | `EXPIRED` | `CANCELLED`
- Late webhook reconciliation: `EXPIRED`/`FAILED` + late `CAPTURED` webhook raises reconciliation alert/refund policy path rather than silently overwriting closed order state (`[SOURCE]`).

### 5.2 Refund

`REQUESTED` → `PENDING_APPROVAL` _(if above support threshold)_ → `APPROVED` → `PROCESSING_PROVIDER` → `SUCCEEDED` | `FAILED`

- Terminal `SUCCEEDED` posts balanced reversal entries in `ledger_transactions` (reversing vendor payable, commission, and fee/tax components per policy).

---

## 6. Three-Tier Order Hierarchy State Machines

> **Principle:** `orders` (parent) status is an **aggregate projection** derived from child `vendor_orders` and `fulfilment_orders`. Partial cancellation, dispatch, or return on one child must never corrupt sibling lines (`[SOURCE]`).

### 6.1 Parent Customer Order (`orders`)

`AWAITING_PAYMENT` → `CONFIRMED` → `PARTIALLY_IN_PROGRESS` / `IN_PROGRESS` → `PARTIALLY_DELIVERED` / `DELIVERED` → `COMPLETED`

- Cancellation / Refund aggregates: `CANCELLED`, `PARTIALLY_CANCELLED`, `PARTIALLY_RETURNED`, `RETURNED`

### 6.2 Vendor Order (`vendor_orders`)

| State                            | Allowed Transitions                                      | Notes                                                                     |
| -------------------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------- |
| `PENDING_PAYMENT`                | `PENDING_ACCEPTANCE`, `CANCELLED`                        | Wait for payment capture or COD eligibility confirmation.                 |
| `PENDING_ACCEPTANCE`             | `ACCEPTED`, `REJECTED`, `AUTO_REJECTED_SLA`, `CANCELLED` | Vendor SLA timer tracked; rejection requires reason.                      |
| `ACCEPTED`                       | `PARTIALLY_READY`, `READY_FOR_FULFILMENT`, `CANCELLED`   | Item-level cancellation allowed only before handover/dispatch per policy. |
| `READY_FOR_FULFILMENT`           | `IN_FULFILMENT`, `PARTIALLY_DELIVERED`, `DELIVERED`      | Hands off to standard shipping or quick-commerce fulfilment order.        |
| `REJECTED` / `AUTO_REJECTED_SLA` | _(terminal; triggers refund/re-route)_                   | Triggers item-level refund orchestration.                                 |

### 6.3 Fulfilment Order (`fulfilment_orders`)

**Standard Shipping Mode:**
`PENDING_PACK` → `PACKED` → `MANIFESTED` → `IN_TRANSIT` → `OUT_FOR_DELIVERY` → `DELIVERED`

- Exception paths: `OUT_FOR_DELIVERY` → `NDR_PENDING` → (`REATTEMPT_SCHEDULED` | `RTO_INITIATED` → `RTO_DELIVERED`)
- Pre-dispatch cancellation: `PENDING_PACK` / `PACKED` → `CANCELLED`

**Quick Commerce Mode:**
`PENDING_PICK` → `PICKING` → `PACKED` → `AWAITING_RIDER` → `RIDER_ASSIGNED` → `PICKED_UP` → `OUT_FOR_DELIVERY` → `DELIVERED`

- Exception paths: `RIDER_ASSIGNED` → `AWAITING_RIDER` _(audited reassignment)_; `OUT_FOR_DELIVERY` → `DELIVERY_FAILED` → (`REATTEMPT` | `RETURNED_TO_STORE`)

---

## 7. Delivery Assignment & Return State Machines

### 7.1 Delivery Assignment (`delivery_assignments`)

`OFFERED` → `ACCEPTED` _(race-safe atomic lock)_ → `ARRIVED_AT_STORE` → `PICKED_UP` → `ARRIVED_AT_DROP` → `DELIVERED`

- Alternate paths: `OFFERED` → `DECLINED` | `EXPIRED`; active assignment → `FAILED_EXCEPTION` | `REASSIGNED` (all audited).

### 7.2 Return Request (`returns`)

`REQUESTED` → `UNDER_REVIEW` → `APPROVED` | `REJECTED`

- `APPROVED` → `PICKUP_SCHEDULED` → `PICKED_UP` → `INSPECTED_PASSED` | `INSPECTED_FAILED`
- `INSPECTED_PASSED` → `REFUND_TRIGGERED` → `CLOSED` (triggers ledger reversal and restock decision where applicable).

---

## 8. Settlement Batch State Machine

`DRAFT` _(system collects eligible delivered + past-return-hold ledger lines)_ → `PENDING_FINANCE_APPROVAL` → `APPROVED` → `PAYOUT_INITIATED` → `SETTLED` | `PARTIALLY_FAILED` → `RECONCILED`

- Requires Finance Admin MFA approval before `PAYOUT_INITIATED` (`[SOURCE]`).
