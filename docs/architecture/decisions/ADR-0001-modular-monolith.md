# ADR-0001: Modular Monolith Architecture with Transactional Outbox

- **Status:** Accepted (Preserved `[SOURCE]` Architectural Decision D-02)
- **Date:** 2026-12-05
- **Owners:** PHILPZO Engineering / Sujan S (Founder & Proprietor)

---

## 1. Context

PHILPZO Commerce spans three tightly coupled commerce models (standard marketplace e-commerce, multi-vendor offer competition, and capacity-aware hyperlocal quick commerce) across five product families and 17 domain modules.

At checkout, order splitting, inventory reservation, payment capture, and double-entry ledger posting, operations require **ACID consistency across domains** (e.g., reserving store stock, creating parent/vendor/fulfilment orders, and recording payment intents/ledger entries atomically) while keeping initial team velocity, local development cost, and operational simplicity high.

---

## 2. Decision

We will build the backend as a **single NestJS modular monolith deployable** (`apps/api`) backed by **PostgreSQL 16 + PostGIS** as the single transactional source of truth and **Redis + BullMQ** for disposable caching and retryable background jobs:

1. **Strict Module Ownership:** Each domain module in NestJS owns its entities, persistence repositories, and business logic. Direct cross-module database table reads or writes are prohibited.
2. **Explicit Module Interfaces:** Synchronous cross-module interactions occur only through exported NestJS application service interfaces / ports.
3. **Transactional Outbox:** Cross-module asynchronous events and projection updates (Meilisearch indexing, analytics aggregates, notifications, webhooks) are recorded in an `outbox_events` table within the **same ACID database transaction** as the business mutation. Background workers publish outbox events with retry and consumer-side `event_id` deduplication.
4. **External Adapters:** Payments (Razorpay), shipping couriers, maps/routing (OSM/OSRM dev; optional production provider), SMS/email/push, search (Meilisearch/OpenSearch), and object storage (MinIO/S3) are isolated behind clean interfaces so local development runs cleanly without live credentials.
5. **No Premature Distributed Infrastructure:** At launch, we explicitly reject Kafka, Kubernetes, service meshes, multi-region active-active replication, and graph databases (`[SOURCE]` Section 5.4).

---

## 3. Consequences

### Positive

- **ACID Multi-Domain Integrity:** Cart checkout, atomic inventory reservation, order splitting, and balanced double-entry ledger postings execute in local PostgreSQL transactions without distributed sagas/2PC.
- **Low Operational Overhead & Cost:** Single backend build, single ECS Fargate service target (plus worker process if separated later), and simple Docker Compose local bootstrap.
- **Future Extraction Path:** Because modules communicate via explicit ports and outbox domain events rather than shared table joins, a high-scale module (e.g., search indexing, notifications, or location ping ingestion) can be extracted later if justified by independent scaling, release cadence, or reliability isolation.

### Negative / Risks & Mitigations

- **Risk — Accidental Coupling:** Developers might import another module's ORM repository directly.
  - _Mitigation:_ Enforce module import boundaries via ESLint/dependency-cruiser rules and code review gates starting in Phase 1.
- **Risk — Long Transactions / Lock Contention:** Mixing external HTTP calls inside DB transactions holding `SELECT FOR UPDATE` locks on `inventory_balances`.
  - _Mitigation:_ Never perform external gateway/courier/maps network I/O inside an open PostgreSQL transaction; keep stock & ledger transactions short and ordered consistently to prevent deadlocks.
- **Risk — Outbox Lag or Duplicate Delivery:**
  - _Mitigation:_ At-least-once outbox publisher with exponential backoff, dead-letter visibility, and mandatory idempotent consumers keyed by `event_id`.
