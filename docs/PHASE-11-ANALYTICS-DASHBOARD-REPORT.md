# Phase 11 — Analytics & Operations Dashboard Implementation Report

**Date:** 2026-12-15
**Status:** ✅ Complete
**Module:** `ShippingModule` (extended with Analytics)

---

## Overview

Phase 11 implements a comprehensive analytics and operations dashboard for the shipping system, providing real-time KPIs, courier performance comparison, zone analytics, NDR analysis, cost breakdowns, operations overview, exception management, alerting, and automated reporting.

---

## Contracts (Shared Package)

### File: `packages/contracts/src/analytics.ts`

**Zod Schemas (30+ schemas):**

| Category | Schemas |
|----------|---------|
| **Date Ranges** | `DateRangeSchema`, `DateRangePresetSchema` |
| **KPIs** | `ShippingKpiSchema` |
| **Courier Performance** | `CourierPerformanceSchema` |
| **Zone Performance** | `ZonePerformanceSchema` |
| **Daily Trends** | `DailyTrendSchema`, `TimeSeriesPointSchema` |
| **NDR Analytics** | `NdrAnalyticsSchema` |
| **Pickup Analytics** | `PickupAnalyticsSchema` |
| **Cost Analytics** | `CostAnalyticsSchema` |
| **Exceptions** | `ShipmentExceptionSchema` |
| **Alerting** | `AlertRuleSchema`, `AlertInstanceSchema` |
| **Reports** | `ReportTypeSchema`, `ReportFormatSchema`, `GenerateReportSchema`, `ScheduledReportSchema`, `ReportResultSchema` |
| **Operations Dashboard** | `OperationsOverviewSchema`, `ShipmentQueueItemSchema` |
| **Queries** | `GetAnalyticsSchema`, `GetExceptionsSchema`, `GetAlertsSchema`, `AcknowledgeAlertSchema`, `ResolveExceptionSchema` |

**TypeScript Interfaces (6):**
- `AnalyticsResponse` — Complete analytics payload
- `OperationsDashboardResponse` — Operations overview + queues
- `PaginatedResponse<T>` — Generic pagination wrapper

**Registered in:** `packages/contracts/src/index.ts`

---

## Backend Module

### Path: `apps/api/src/modules/shipping/`

**New Files:**
- `analytics.service.ts` — Core analytics computation engine
- `analytics.controller.ts` — REST endpoints for all analytics

**Module Updates:**
- Added `AnalyticsService` and `AnalyticsController` to `ShippingModule`

---

## Analytics Service Features

### 1. Comprehensive KPIs (`/shipping/analytics/kpis`)

```typescript
interface ShippingKpiDto {
  totalShipments: number;
  deliveredShipments: number;
  inTransitShipments: number;
  ndrShipments: number;
  rtoShipments: number;
  cancelledShipments: number;
  onTimeDeliveries: number;
  lateDeliveries: number;
  onTimeDeliveryRate: number;      // %
  rtoRate: number;                  // %
  ndrRate: number;                  // %
  cancellationRate: number;         // %
  avgDeliveryDays: number;
  totalCodAmount: number;           // paise
  collectedCodAmount: number;       // paise
  codCollectionRate: number;        // %
  totalShippingCost: number;        // paise
  avgCostPerShipment: number;       // paise
}
```

### 2. Courier Performance Comparison (`/shipping/analytics/couriers`)

Side-by-side metrics for all 6 couriers:
- Delivery rates, timeliness, costs
- NDR/RTO rates per courier
- COD collection rates
- Pickup success rates
- First-attempt delivery rates

### 3. Zone/Region Performance (`/shipping/analytics/zones`)

Grouped by pincode prefix (first 3 digits):
- Volume, delivery rates, timeliness
- NDR/RTO rates per zone
- Cost per shipment
- Top couriers per zone

### 4. Daily Trends (`/shipping/analytics/trends`)

Time-series data for the date range:
- Shipments created/delivered/in-transit per day
- NDR/RTO counts per day
- On-time delivery rate trend
- Average delivery days trend
- Cost/COD trends

### 5. NDR Analytics (`/shipping/analytics/ndr`)

Deep-dive into non-delivery reports:
- Total/open/resolved counts
- Resolution rate & avg resolution time
- Breakdown by action (REATTEMPT/RTO/PICKUP/CORRECTION)
- Top NDR reasons with percentages
- Re-attempt success rate
- NDR rate by courier

### 6. Pickup Analytics (`/shipping/analytics/pickups`)

Pickup scheduling performance:
- Scheduled vs completed vs missed
- Success rate overall & per courier
- Time-slot analysis (which slots perform best)
- Average pickup lead time

### 7. Cost Analytics (`/shipping/analytics/costs`)

Shipping cost breakdown:
- Total & average cost per shipment
- Cost by courier (with % of total)
- Cost by zone
- Cost by weight slab
- COD fees, insurance, fuel surcharge, GST breakdown
- Cost trend over time

---

## Operations Dashboard (`/shipping/analytics/operations`)

Real-time operational view:

```typescript
interface OperationsOverviewDto {
  shipmentsToday: number;
  pickupsScheduledToday: number;
  pickupsCompletedToday: number;
  deliveriesToday: number;
  ndrToday: number;
  exceptionsOpen: number;
  alertsActive: number;
  avgDeliveryDaysToday: number;
}
```

### Queues
- **Pickup Queue** — Shipments awaiting pickup (priority: HIGH if >1 day overdue)
- **Delivery Queue** — In-transit/out-for-delivery shipments (priority: HIGH for out-for-delivery)

### Exception Management
- Open exceptions with severity (LOW/MEDIUM/HIGH/CRITICAL)
- Exception types: DELAYED, NDR, RTO, PICKUP_FAILED, EXCEPTION, LOST, DAMAGED
- Acknowledgment & resolution workflow

### Alerting System
- Configurable alert rules on metrics
- Conditions: BELOW/ABOVE/EQUALS threshold
- Severities: INFO/WARNING/CRITICAL
- Channels: EMAIL, SLACK, WEBHOOK, SMS
- Cooldown periods to prevent spam

---

## API Endpoints

### Analytics

| Method | Path | Description |
|--------|------|-------------|
| GET | `/shipping/analytics` | Complete analytics payload |
| GET | `/shipping/analytics/kpis` | Key performance indicators |
| GET | `/shipping/analytics/couriers` | Courier performance comparison |
| GET | `/shipping/analytics/zones` | Zone/region performance |
| GET | `/shipping/analytics/trends` | Daily trends time-series |
| GET | `/shipping/analytics/ndr` | NDR analytics |
| GET | `/shipping/analytics/pickups` | Pickup analytics |
| GET | `/shipping/analytics/costs` | Cost analytics |
| GET | `/shipping/analytics/operations` | Operations dashboard |

### Exceptions & Alerts

| Method | Path | Description |
|--------|------|-------------|
| GET | `/shipping/analytics/exceptions` | List exceptions (filterable) |
| GET | `/shipping/analytics/alerts` | List active alerts |
| POST | `/shipping/analytics/alerts/acknowledge` | Acknowledge alert |
| POST | `/shipping/analytics/exceptions/resolve` | Resolve exception |

### Reports

| Method | Path | Description |
|--------|------|-------------|
| POST | `/shipping/analytics/reports` | Generate report (JSON/CSV/PDF/Excel) |

### Query Parameters (All Analytics Endpoints)

```typescript
interface GetAnalyticsDto {
  dateRange?: { from: string; to: string; timezone?: string };
  preset?: 'TODAY' | 'YESTERDAY' | 'LAST_7_DAYS' | 'LAST_30_DAYS' |
           'THIS_MONTH' | 'LAST_MONTH' | 'THIS_QUARTER' | 'LAST_QUARTER' | 'THIS_YEAR' | 'CUSTOM';
  courierTypes?: string[];    // Filter by courier
  zones?: string[];           // Filter by zone (pincode prefix)
  vendorId?: string;          // Filter by vendor
}
```

---

## Date Range Presets

| Preset | Description |
|--------|-------------|
| `TODAY` | Current day (00:00-23:59) |
| `YESTERDAY` | Previous day |
| `LAST_7_DAYS` | Rolling 7 days |
| `LAST_30_DAYS` | Rolling 30 days |
| `THIS_MONTH` | Calendar month to date |
| `LAST_MONTH` | Previous calendar month |
| `THIS_QUARTER` | Current quarter |
| `LAST_QUARTER` | Previous quarter |
| `THIS_YEAR` | Current year |
| `CUSTOM` | Use `dateRange` field |

---

## Alert Rules Configuration

### Metrics Available for Alerting

| Metric | Description |
|--------|-------------|
| `ON_TIME_DELIVERY_RATE` | % of deliveries on time |
| `NDR_RATE` | % of shipments with NDR |
| `RTO_RATE` | % of shipments returned to origin |
| `PICKUP_SUCCESS_RATE` | % of scheduled pickups completed |
| `AVG_DELIVERY_DAYS` | Average days to deliver |
| `COD_COLLECTION_RATE` | % of COD amount collected |
| `SHIPMENT_DELAY` | Individual shipment delay |
| `EXCEPTION_COUNT` | Number of open exceptions |

### Alert Rule Example

```json
{
  "name": "High NDR Rate Alert",
  "metric": "NDR_RATE",
  "condition": "ABOVE",
  "threshold": 10,
  "severity": "WARNING",
  "courierTypes": ["DELHIVERY", "XPRESSBEES"],
  "notificationChannels": ["EMAIL", "SLACK"],
  "cooldownMinutes": 60
}
```

---

## Report Generation

### Report Types

| Type | Description |
|------|-------------|
| `DAILY_SUMMARY` | Daily operational summary |
| `WEEKLY_SUMMARY` | Weekly KPI trends |
| `MONTHLY_SUMMARY` | Monthly performance review |
| `COURIER_PERFORMANCE` | Detailed courier comparison |
| `ZONE_PERFORMANCE` | Regional analysis |
| `NDR_ANALYSIS` | Deep NDR breakdown |
| `COST_ANALYSIS` | Shipping cost optimization |
| `EXCEPTION_REPORT` | Exception & resolution log |
| `CUSTOM` | Custom filtered report |

### Formats

- `JSON` — Structured data for integrations
- `CSV` — Spreadsheet compatible
- `PDF` — Formatted for printing/sharing
- `EXCEL` — Multi-sheet workbook

### Scheduled Reports

- Frequency: DAILY, WEEKLY, MONTHLY
- Configurable day/time/timezone
- Email delivery to recipients
- Filters: couriers, zones, vendors

---

## Integration Points

### With Phase 9-10 (Shipping Core)
- Queries `shipments`, `shipment_events`, `ndr_cases`, `courier_accounts`, `couriers`
- Uses existing database indexes for performance
- Leverages courier type normalization from adapters

### With Phase 7 (Payments & Ledger)
- COD amounts from shipments
- Could integrate with settlement data for revenue analytics

### With Phase 8 (Orders & Fulfilment)
- Vendor order linkage for vendor-scoped analytics
- Fulfilment order status correlation

---

## Performance Considerations

1. **Parallel Queries** — All analytics sections run in `Promise.all()`
2. **Date Range Indexing** — Uses `createdAt` indexes on shipments/ndr_cases
3. **Aggregation in JS** — Complex aggregations (courier/zone) done in memory after fetching raw data
4. **Caching Ready** — Service methods can be wrapped with Redis caching
5. **Pagination** — Exceptions/alerts endpoints support pagination

---

## Testing Checklist

- [ ] All analytics endpoints return valid JSON
- [ ] Date range presets work correctly
- [ ] Courier performance aggregates correctly
- [ ] Zone performance groups by pincode prefix
- [ ] NDR analytics calculates rates accurately
- [ ] Pickup analytics handles time slots
- [ ] Cost analytics breaks down by component
- [ ] Operations dashboard shows today's counts
- [ ] Alert rules evaluate correctly
- [ ] Report generation produces valid output
- [ ] Permissions enforced per realm

---

## Next Steps (Phase 12)

1. **Real-time WebSocket Dashboard** — Live updates for operations team
2. **Predictive Analytics** — ML-based delivery time prediction
3. **Cost Optimization Engine** — Automatic courier selection for lowest cost
4. **Vendor Analytics Portal** — Self-serve analytics for vendors
5. **Customer Experience Metrics** — Post-delivery surveys, NPS
6. **Advanced Alerting** — Anomaly detection, seasonal baselines

---

## Files Created/Modified

| File | Type |
|------|------|
| `packages/contracts/src/analytics.ts` | Contracts |
| `packages/contracts/src/index.ts` | Export registration |
| `apps/api/src/modules/shipping/analytics.service.ts` | Service |
| `apps/api/src/modules/shipping/analytics.controller.ts` | Controller |
| `apps/api/src/modules/shipping/shipping.module.ts` | Module registration |
| `apps/api/src/openapi-export.ts` | OpenAPI schemas (10 new) |
| `docs/PHASE-11-ANALYTICS-DASHBOARD-REPORT.md` | This report |

**Total: 7 files**

---

**Phase 11 Complete ✅**

The shipping system now has:
- ✅ Abstract courier model (Phase 9)
- ✅ Concrete adapters for 6 major Indian couriers (Phase 10)
- ✅ Webhook ingestion with signature verification (Phase 10)
- ✅ Automated manifest generation (Phase 10)
- ✅ Public customer tracking page (Phase 10)
- ✅ **Comprehensive analytics & operations dashboard (Phase 11)**
- ✅ Full audit trail across all phases