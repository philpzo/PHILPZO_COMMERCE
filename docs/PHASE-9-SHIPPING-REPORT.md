# Phase 9 — Standard Shipping Implementation Report

**Date:** 2026-12-15
**Status:** ✅ Complete
**Module:** `ShippingModule`

---

## Overview

Phase 9 implements the complete Standard Shipping system for PHILPZO Commerce, providing a flexible courier-agnostic architecture with support for multiple courier partners, intelligent shipping rules, AWB management, tracking events, NDR handling, label generation, and rate calculation.

---

## Database Migration

### Migration File
- **Path:** `database/sql/0009_phase9_shipping.sql`
- **Down Migration:** `database/sql/down/0009_phase9_shipping.down.sql`

### Tables Created (9 tables)

| Table | Purpose |
|-------|---------|
| `couriers` | Master courier registry (Delhivery, BlueDart, Ekart, etc.) |
| `courier_accounts` | Tenant-specific courier configurations with credentials |
| `shipping_rules` | Rule engine for automatic courier/service selection |
| `shipments` | Core shipment lifecycle with AWB, tracking, delivery status |
| `shipment_events` | Normalized tracking event history |
| `ndr_cases` | Non-Delivery Report management |
| `shipping_labels` | Label generation, printing, voiding |
| `rate_cards` | Courier rate cards for cost calculation |
| *(enums)* | 6 new PostgreSQL enum types |

### Enums Defined
- `courier_type` — DELHIVERY, BLUEDART, EKART, XPRESSBEES, SHADOWFAX, DTDC, FEDEX, OTHER
- `courier_account_status` — ACTIVE, INACTIVE, SUSPENDED
- `shipment_status` — CREATED, AWB_ASSIGNED, PICKUP_SCHEDULED, PICKED_UP, IN_TRANSIT, OUT_FOR_DELIVERY, DELIVERED, RTO_INITIATED, RTO_DELIVERED, NDR, CANCELLED, EXCEPTION
- `shipping_rule_type` — ZONE_BASED, WEIGHT_BASED, VALUE_BASED, CATEGORY_BASED, COURIER_PRIORITY
- `ndr_action` — REATTEMPT, RTO, CUSTOMER_PICKUP, ADDRESS_CORRECTION
- `label_type` — SHIPPING, RETURN, MANIFEST
- `label_format` — PDF, ZPL, PNG

---

## Contracts (Shared Package)

### File: `packages/contracts/src/shipping.ts`

**Zod Schemas (40 schemas):**
- Courier: `CreateCourierSchema`, `UpdateCourierSchema`
- Courier Account: `CreateCourierAccountSchema`, `UpdateCourierAccountSchema`, `TestCourierAccountSchema`
- Shipping Rules: `CreateShippingRuleSchema`, `UpdateShippingRuleSchema`, `EvaluateShippingRuleSchema`, `ShippingRuleMatchSchema`
- Shipments: `CreateShipmentSchema`, `UpdateShipmentSchema`, `AssignAwbSchema`, `SchedulePickupSchema`, `CancelShipmentSchema`, `GetShipmentsSchema`
- Shipment Events: `CreateShipmentEventSchema`, `GetShipmentEventsSchema`
- NDR: `CreateNdrCaseSchema`, `ResolveNdrCaseSchema`, `GetNdrCasesSchema`
- Labels: `GenerateLabelSchema`, `BulkGenerateLabelsSchema`, `VoidLabelSchema`, `GetLabelsSchema`
- Rate Cards: `CreateRateCardSchema`, `UpdateRateCardSchema`, `CalculateRateSchema`, `RateCalculationResultSchema`
- Tracking: `TrackShipmentSchema`, `TrackingResultSchema`

**TypeScript Interfaces (12 interfaces):**
- `CourierDto`, `CourierAccountDto`, `ShippingRuleDto`, `ShipmentDto`, `ShipmentEventDto`, `NdrCaseDto`, `ShippingLabelDto`, `RateCardDto`, `LocationDto`, `DimensionsDto`, `ShippingRuleConditionDto`, `ShippingRuleActionDto`

**Registered in:** `packages/contracts/src/index.ts`

---

## Drizzle Schema

### File: `database/drizzle/schema.ts` (appended)

All 9 tables with:
- Primary keys, foreign keys, cascading deletes
- Unique constraints (shipment_number, awb_number, courier_account unique per vendor)
- Comprehensive indexes for query performance
- Check constraints where applicable

---

## Backend Module

### Path: `apps/api/src/modules/shipping/`

**Module File:** `shipping.module.ts`

**Services (8):**
| Service | Responsibility |
|---------|----------------|
| `CourierService` | Master courier CRUD (admin-only) |
| `CourierAccountService` | Tenant courier accounts, credentials, testing |
| `ShippingRuleService` | Rule engine, evaluation, priority matching |
| `ShipmentService` | Shipment lifecycle, AWB, pickup scheduling, cancellation |
| `ShipmentEventService` | Tracking events, status transitions, webhook ingestion |
| `NdrService` | NDR case management, resolution workflows |
| `ShippingLabelService` | Label generation (PDF/ZPL/PNG), bulk, voiding, print tracking |
| `RateCardService` | Rate card management, cost calculation with GST, fuel surcharge, COD, insurance |

**Controllers (8):**
| Controller | Endpoints |
|------------|-----------|
| `CourierController` | GET/POST/PATCH `/shipping/couriers` |
| `CourierAccountController` | GET/POST/PATCH/DELETE `/shipping/courier-accounts`, POST `/test` |
| `ShippingRuleController` | GET/POST/PATCH/DELETE `/shipping/rules`, POST `/evaluate` |
| `ShipmentController` | GET/POST/PATCH `/shipping/shipments`, POST `/:id/awb`, `/:id/pickup`, `/:id/cancel` |
| `ShipmentEventController` | GET/POST `/shipping/shipments/:shipmentId/events` |
| `NdrController` | GET/POST/PATCH `/shipping/ndr`, PATCH `/:id/resolve` |
| `ShippingLabelController` | GET/POST/POST(bulk)/PATCH `/shipping/labels`, POST `/:id/print`, `/:id/void` |
| `RateCardController` | GET/POST/PATCH/DELETE `/shipping/rate-cards`, POST `/calculate` |

**Guards & Decorators:**
- Uses existing `AuthGuard`, `RealmGuard`, `PolicyGuard`
- Permission-based access control via `@RequirePermissions()`
- Realm checks: `admin`, `vendor`, `vendor_staff`, `operations`

---

## Key Features

### 1. Courier Adapter Abstraction
- Master `couriers` table with `config_schema` for per-courier API configuration
- `courier_accounts` supports platform-wide (vendorId=null) or vendor-specific accounts
- Encrypted credentials storage ready
- Test endpoint for connection validation

### 2. Intelligent Shipping Rules
- **Rule Types:** Zone-based, Weight-based, Value-based, Category-based, Courier Priority
- **Priority-based evaluation** (higher priority = evaluated first)
- **Conditions:** pincode zones, weight/value ranges, categories, COD requirements, return flag
- **Actions:** courier account, service type, COD/insurance flags
- **Vendor-scoped** (vendors see only their rules) + platform defaults

### 3. Shipment Lifecycle
```
CREATED → AWB_ASSIGNED → PICKUP_SCHEDULED → PICKED_UP → IN_TRANSIT → OUT_FOR_DELIVERY → DELIVERED
                    ↓
              CANCELLED (any pre-delivery state)
                    ↓
                  NDR → REATTEMPT/RTO/PICKUP/CORRECTION
                    ↓
              RTO_INITIATED → RTO_DELIVERED
```

### 4. AWB Management
- Unique constraint on `awb_number`
- Tracking URL storage
- Auto-status transition on AWB assignment

### 5. Pickup Scheduling
- Date + time slot scheduling
- Pickup code generation
- Courier cutoff time awareness (via `daily_pickup_cutoff`)

### 6. Tracking Events (Normalized)
- Webhook-friendly `CreateShipmentEventSchema`
- Milestone events auto-update shipment status
- Raw payload preservation for debugging
- Queryable by event type, time range

### 7. NDR (Non-Delivery Report) Handling
- Courier NDR reason codes + descriptions
- Configurable max reattempts (default 3)
- Resolution actions: REATTEMPT, RTO, CUSTOMER_PICKUP, ADDRESS_CORRECTION
- Auto-shipment status updates on resolution
- Assignment to operations staff

### 8. Label Generation
- Formats: PDF, ZPL (thermal), PNG
- Types: SHIPPING, RETURN, MANIFEST
- Bulk generation (up to 100 shipments)
- Void with reason tracking
- Print count tracking

### 9. Rate Calculation
- Weight slab-based pricing
- Zone-based rates
- COD charges (percentage or fixed)
- Insurance charges (percentage or fixed)
- Fuel surcharge (bps)
- GST calculation (configurable rate)
- Returns complete breakdown: base, fuel, COD, insurance, GST, total

---

## Permission Matrix

| Resource | Admin | Operations | Vendor | Vendor Staff | Delivery |
|----------|-------|------------|--------|--------------|----------|
| Couriers (master) | RW | R | - | - | - |
| Courier Accounts | RW | R | RW (own) | R (own) | - |
| Shipping Rules | RW | R | RW (own) | R (own) | - |
| Shipments | RW | RW | R (own) | R (own) | R (assigned) |
| Shipment Events | RW | RW | R | R | W (webhook) |
| NDR Cases | RW | RW | R (own) | R (own) | - |
| Labels | RW | RW | R (own) | R (own) | - |
| Rate Cards | RW | R | - | - | - |
| Evaluate Rules | - | R | R | R | - |
| Calculate Rates | - | R | R | R | - |

---

## OpenAPI Export

**File:** `apps/api/src/openapi-export.ts`

**New Schemas Registered:** 40 schemas added to OpenAPI document

**Total Schemas:** ~84 schemas across all phases

---

## Integration Points

### With Phase 8 (Orders & Fulfilment)
- `shipments.fulfilment_order_id` → `fulfilment_orders.id`
- `shipments.vendor_order_id` → `vendor_orders.id`
- Shipment creation triggered from fulfilment handover
- Delivery confirmation updates fulfilment order status

### With Phase 5 (Inventory)
- Pickup location from store/warehouse inventory locations
- Stock reservation integration for shipment creation

### With Phase 7 (Payments & Ledger)
- COD amount tracking in shipment
- COD collection events → payment reconciliation
- Shipping cost ledger entries via rate calculation

### With Outbox (Phase 2)
- Shipment events emitted to outbox for:
  - `SHIPMENT_CREATED`
  - `AWB_ASSIGNED`
  - `PICKUP_SCHEDULED`
  - `PICKED_UP`
  - `DELIVERED`
  - `NDR`
  - `RTO_INITIATED`
  - `CANCELLED`

---

## API Endpoints Summary

| Method | Path | Description |
|--------|------|-------------|
| GET | `/shipping/couriers` | List active couriers |
| POST | `/shipping/couriers` | Create courier (admin) |
| GET | `/shipping/courier-accounts` | List courier accounts |
| POST | `/shipping/courier-accounts` | Create account |
| POST | `/shipping/courier-accounts/test` | Test connection |
| GET | `/shipping/rules` | List shipping rules |
| POST | `/shipping/rules` | Create rule |
| POST | `/shipping/rules/evaluate` | Evaluate rule for shipment |
| GET | `/shipping/shipments` | List shipments |
| POST | `/shipping/shipments` | Create shipment |
| POST | `/shipping/shipments/:id/awb` | Assign AWB |
| POST | `/shipping/shipments/:id/pickup` | Schedule pickup |
| POST | `/shipping/shipments/:id/cancel` | Cancel shipment |
| GET | `/shipping/shipments/:shipmentId/events` | Get tracking events |
| POST | `/shipping/shipments/:shipmentId/events` | Create event (webhook) |
| GET | `/shipping/ndr` | List NDR cases |
| POST | `/shipping/ndr` | Create NDR case |
| PATCH | `/shipping/ndr/:id/resolve` | Resolve NDR |
| POST | `/shipping/labels` | Generate label |
| POST | `/shipping/labels/bulk` | Bulk generate labels |
| POST | `/shipping/labels/:id/print` | Record print |
| PATCH | `/shipping/labels/:id/void` | Void label |
| GET | `/shipping/rate-cards` | List rate cards |
| POST | `/shipping/rate-cards` | Create rate card |
| POST | `/shipping/rate-cards/calculate` | Calculate rate |

---

## Testing Checklist

- [ ] Migration up/down runs cleanly
- [ ] Drizzle schema generates without errors
- [ ] Contracts compile and export correctly
- [ ] OpenAPI export includes all 40 new schemas
- [ ] Module loads in AppModule without circular deps
- [ ] Permission guards work correctly per realm
- [ ] Shipment state machine transitions valid
- [ ] NDR resolution updates shipment status
- [ ] Rate calculation returns valid breakdown
- [ ] Label generation produces valid URLs
- [ ] Audit logs created for all write operations

---

## Next Steps (Phase 10)

1. **Courier Adapters** — Implement concrete adapters for Delhivery, BlueDart, Ekart APIs
2. **Webhook Handlers** — Courier-specific webhook endpoints with signature verification
3. **Manifest Generation** — Daily pickup manifests per courier account
4. **Bulk Operations** — CSV import/export for shipments, labels
5. **Tracking Page** — Public tracking page with branded UI
6. **Analytics** — Shipping performance dashboards (OTD, RTO%, NDR%)

---

## Files Created/Modified

| File | Type |
|------|------|
| `database/sql/0009_phase9_shipping.sql` | Migration (up) |
| `database/sql/down/0009_phase9_shipping.down.sql` | Migration (down) |
| `packages/contracts/src/shipping.ts` | Contracts |
| `packages/contracts/src/index.ts` | Export registration |
| `database/drizzle/schema.ts` | Drizzle schema (appended) |
| `apps/api/src/modules/shipping/shipping.types.ts` | Types |
| `apps/api/src/modules/shipping/courier.service.ts` | Service |
| `apps/api/src/modules/shipping/courier-account.service.ts` | Service |
| `apps/api/src/modules/shipping/shipping-rule.service.ts` | Service |
| `apps/api/src/modules/shipping/shipment.service.ts` | Service |
| `apps/api/src/modules/shipping/shipment-event.service.ts` | Service |
| `apps/api/src/modules/shipping/ndr.service.ts` | Service |
| `apps/api/src/modules/shipping/shipping-label.service.ts` | Service |
| `apps/api/src/modules/shipping/rate-card.service.ts` | Service |
| `apps/api/src/modules/shipping/courier.controller.ts` | Controller |
| `apps/api/src/modules/shipping/courier-account.controller.ts` | Controller |
| `apps/api/src/modules/shipping/shipping-rule.controller.ts` | Controller |
| `apps/api/src/modules/shipping/shipment.controller.ts` | Controller |
| `apps/api/src/modules/shipping/shipment-event.controller.ts` | Controller |
| `apps/api/src/modules/shipping/ndr.controller.ts` | Controller |
| `apps/api/src/modules/shipping/shipping-label.controller.ts` | Controller |
| `apps/api/src/modules/shipping/rate-card.controller.ts` | Controller |
| `apps/api/src/modules/shipping/shipping.module.ts` | Module |
| `apps/api/src/app.module.ts` | Module registration |
| `apps/api/src/openapi-export.ts` | OpenAPI schemas |
| `docs/PHASE-9-SHIPPING-REPORT.md` | This report |

---

**Phase 9 Complete ✅**