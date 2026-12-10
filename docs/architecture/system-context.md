# PHILPZO Commerce — System Context & High-Level Architecture

## 1. System Context Diagram (`[SOURCE]`)

```mermaid
flowchart TB
  subgraph Clients
    CW[Customer Next.js Web + PWA]
    CM[Customer Flutter Android/iOS]
    VP[Vendor Portal]
    AC[Admin Console]
    DP[Delivery Flutter Android/iOS]
    WH[Warehouse and Store Portal]
  end

  Edge[CDN + WAF + Load Balancer]
  API[NestJS REST API + OpenAPI /api/v1]

  subgraph Domains[NestJS Modular Monolith]
    IAM[Identity / RBAC / MFA]
    CAT[Catalog / Media / Moderation]
    OFF[Offers / Pricing]
    INV[Inventory / Reservations]
    CART[Cart / Checkout]
    ORD[Parent + Vendor + Fulfilment Orders]
    PAY[Payment Adapter / Ledger / Refunds / Settlements]
    FUL[Fulfilment Router]
    SHIP[Courier Adapter]
    QC[Stores / Zones / Capacity / Promise]
    DEL[Delivery Assignments]
    PROMO[Coupons / Loyalty]
    REV[Reviews / Q&A]
    NOTIF[Notifications]
    SUP[Support / Disputes]
    ADM[Admin / Audit / Flags]
    ANA[Analytics Read Models]
  end

  PG[(PostgreSQL 16 + PostGIS)]
  REDIS[(Redis + BullMQ)]
  SEARCH[(Meilisearch / OpenSearch)]
  OBJ[(S3-compatible media)]
  PAYEXT[Razorpay / future Cashfree, PayU]
  COURIER[Courier provider]
  MAPS[Maps provider / OSM-OSRM dev]
  MSG[Email / SMS / Push providers]

  Clients --> Edge --> API --> Domains
  Domains --> PG
  Domains --> REDIS
  CAT --> OBJ
  CAT --> SEARCH
  PAY <--> PAYEXT
  SHIP <--> COURIER
  QC --> MAPS
  NOTIF --> MSG
```

---

## 2. Technology Baseline & Adapter Boundaries

| Layer                    | Planned Technology                                                 | Authority & Adapter Notes                                                                                                 |
| ------------------------ | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| **Web Clients**          | Next.js, React, TypeScript, Tailwind CSS, Radix UI, Storybook      | SSR/SEO for public catalog; protected routes & server authorization for account/vendor/admin/ops workspaces.              |
| **Client State & Forms** | TanStack Query, Zustand, React Hook Form, Zod                      | Server state vs transient UI state clearly separated; generated typed OpenAPI client.                                     |
| **Mobile Clients**       | Flutter / Dart (`customer-mobile`, `delivery-mobile`)              | Separate app targets sharing only appropriate domain/network/design utilities.                                            |
| **Backend Core**         | NestJS / Node.js / TypeScript (`/api/v1` REST + OpenAPI)           | Single modular monolith deployable; thin controllers; transactional outbox.                                               |
| **Transactional DB**     | PostgreSQL 16 + PostGIS                                            | Sole source of truth for identity, catalog, stock, orders, ledger, zones, and audit logs.                                 |
| **ORM**                  | Drizzle ORM (`[PHILPZO]` Approved D-11)                            | Single ORM across repo (`drizzle-kit` + reviewed PostgreSQL SQL migrations for PostGIS, locking, and ledger constraints). |
| **Cache & Queues**       | Redis + BullMQ                                                     | Disposable cache & retryable/idempotent job queues with DLQ/replay; **never** financial or stock authority.               |
| **Search**               | Meilisearch (local/low-cost dev), OpenSearch (scale)               | Rebuildable read projection synchronized via outbox events.                                                               |
| **Object Storage**       | MinIO (local dev), AWS S3 + CloudFront (cloud target)              | Private bucket for KYC docs; CDN-backed processed media for approved catalog assets.                                      |
| **Payments**             | `PaymentGateway` interface → Razorpay adapter + local simulator    | Simulated adapter blocked in production (`[EXTERNAL DEPENDENCY]`).                                                        |
| **Shipping**             | `CourierProvider` interface → one aggregator adapter / simulator   | Sandbox/contract pending (`[EXTERNAL DEPENDENCY]`).                                                                       |
| **Maps / Routing**       | Maps adapter → OSM/OSRM local dev; Google Maps optional prod       | Billing/terms review required for production (`[EXTERNAL DEPENDENCY]`).                                                   |
| **Observability**        | OpenTelemetry, Prometheus, Grafana, Sentry                         | Structured logs with `X-Correlation-Id` and strict PII/secret redaction.                                                  |
| **Cloud Target**         | AWS `ap-south-1` (Mumbai) — ECS Fargate, RDS, ElastiCache, S3, WAF | Terraform + GitHub Actions; **no cloud deployment or spend without owner approval** (`[DECISION REQUIRED]`).              |

---

## 3. API Contract Baseline (`/api/v1`)

All REST endpoints are versioned under `/api/v1` and documented via OpenAPI generated from implemented DTOs:

- **Standard Request Headers:**
  - `Authorization: Bearer <access-token>`
  - `Idempotency-Key: <unique-client-operation-key>` (mandatory for checkout confirm, payment intents, refunds, settlement batches)
  - `X-Correlation-Id: <opaque-request-id>`
- **Success Envelope:** `{ "data": { ... }, "meta": { "requestId": "..." } }`
- **Error Envelope:** `{ "error": { "code": "...", "message": "...", "details": [...] }, "meta": { "requestId": "..." } }`
- **HTTP Status Discipline:** `400` malformed input, `401` unauthenticated, `403` unauthorized, `404` not found / tenant-safe inaccessible, `409` state/idempotency/concurrency conflict, `422` domain validation, `429` rate limit, `5xx` generic safe error (no stack traces, secrets, or internal PII).

---

## 4. Planned Monorepo Directory Layout (`[SOURCE]` Section 7)

> **Phase 0 Status:** Layout documented as target blueprint; **no files under `apps/`, `packages/`, `database/`, or `infra/` are scaffolded in Phase 0**.

```text
philpzo-commerce/
  apps/
    customer-web/        # Next.js storefront + PWA
    vendor-portal/       # Vendor workspace
    admin-console/       # Platform operations, moderation, finance, audit UI
    operations-portal/   # Warehouse and store manager workflows
    customer-mobile/     # Flutter customer Android/iOS
    delivery-mobile/     # Flutter delivery Android/iOS
    api/                 # NestJS modular monolith
  packages/
    design-tokens/       # PHILPZO Commerce color, type, spacing tokens
    ui-web/              # Accessible Radix + Tailwind shared components
    api-client/          # Generated typed REST client from OpenAPI
    contracts/           # Shared schemas & error/envelope contracts
    config/              # Shared lint, tsconfig, formatting
    observability/       # Logging, correlation ID, OTel conventions
  database/
    drizzle/             # Drizzle ORM schema and migrations (Approved D-11)
    sql/                 # Reviewed PostGIS/constraint/index SQL
    seeds/               # Explicitly labelled DEMO-only fixtures
  docs/                  # Requirements, architecture, ADRs, decisions, runbooks, modules
  infra/                 # Docker Compose (local), Terraform (AWS), monitoring
  tests/                 # Cross-app E2E, k6 performance, synthetic fixtures
```
