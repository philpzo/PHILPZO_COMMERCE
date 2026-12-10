# PHILPZO Commerce — Launch Tiers & Phased Roadmap Scope

This document reconciles the blueprint's three launch tiers (`[SOURCE]` Section 2.1) with the 17-phase (Phase 0–16) approval-gated execution roadmap (`[SOURCE]` Section 14).

---

## 1. Launch Tier Classification (`[SOURCE]`)

### Tier 1 — Core Marketplace Launch Baseline

- **Identity & Access:** Auth, realms (`customer`, `vendor`, `admin`, `delivery`), RBAC/ABAC scopes, rotating refresh tokens, admin MFA, audit logs.
- **Catalog:** Configurable category tree, brands, master products/variants, category attribute schemas, media metadata & moderation workflow, explicitly labelled demo seeds.
- **Vendor Ecosystem:** Vendor onboarding & KYC review workflow, vendor staff permissions, offer creation/management, explainable offer ranking baseline.
- **Inventory:** Location-scoped stock balances, append-only movements, atomic reservations & expiry.
- **Cart & Checkout:** Multi-vendor cart, server-side quote engine (integer paise), coupons, idempotent checkout, quote snapshots.
- **Payments & Finance Core:** PaymentGateway adapter + Razorpay adapter (when credentials supplied), local simulated adapter (dev only), signed webhook inbox, returns/refunds, effective-dated commissions, immutable double-entry ledger, settlement batches, reconciliation foundation.
- **Orders & Standard Shipping:** Parent/vendor/fulfilment order splitting, vendor order management, one courier aggregator adapter (sandbox/simulated until contract), tracking & NDR normalization.
- **Engagement & Governance:** Notifications (outbox + adapter), verified reviews & Q&A, coupons, support tickets, core admin console, audit logs.

### Tier 2 — Hyperlocal Quick Commerce, Native Mobile & Analytics

- **Quick Commerce:** Stores/dark stores, PostGIS service zones, operating hours, delivery slots, pick/pack capacity, capacity-aware delivery promises, mixed-mode fulfilment routing.
- **Delivery Partner App:** Flutter Android/iOS delivery app, shift management, race-safe assignment accept/decline, consented duty-only location pings, pickup/drop proof, NDR, earnings.
- **Warehouse & Store Portal:** Receiving, put-away, transfers, cycle counts, pick lists, packing, handover, discrepancy handling.
- **Customer Mobile Apps:** Flutter Android/iOS customer app with core journey parity, secure storage, push, deep links, accessibility.
- **Growth & Analytics:** Loyalty/referral foundations, query-backed operational analytics dashboards & exports, sponsored listings foundation (gated).

### Tier 3 — Intelligence, Subscriptions & Expansion (Opt-in / Flagged)

- Recommendations, semantic search adapter, demand forecasting, fraud risk scoring (human-in-the-loop only), support chatbot/ticket classification, campaign optimization, multilingual/voice search (Hindi/Tamil etc.), seller subscriptions, B2B workflows, memberships, international expansion.

---

## 2. Phase-to-Tier Execution Mapping

| Phase        | Module Name                              | Launch Tier     | Key Phase Gate                                                                                           |
| ------------ | ---------------------------------------- | --------------- | -------------------------------------------------------------------------------------------------------- |
| **Phase 0**  | Product discovery and architecture       | Foundation      | Approved docs, ADRs, threat model, traceability, decision register; zero app scaffolding.                |
| **Phase 1**  | Project foundation                       | Tier 1          | Clean clone boots locally via Docker Compose; `/health` & `/ready`; CI green; no fake commerce claims.   |
| **Phase 2**  | Authentication and authorization         | Tier 1          | Token rotation/reuse tests, privilege escalation, cross-vendor IDOR, admin MFA enforced.                 |
| **Phase 3**  | Product catalog                          | Tier 1          | Public API hides unapproved items/media; variant/attribute validation; media provenance.                 |
| **Phase 4**  | Vendor ecosystem                         | Tier 1          | Strict vendor isolation; no false KYC approval; offers mapped to master variants.                        |
| **Phase 5**  | Inventory and warehouse                  | Tier 1 / Tier 2 | Concurrency tests prove zero oversell; append-only movements; idempotent reservation expiry.             |
| **Phase 6**  | Cart and checkout                        | Tier 1          | Server-calculated integer paise totals; tampered price ignored; mixed-mode split preview.                |
| **Phase 7**  | Payments                                 | Tier 1          | Signed webhook inbox, replay protection, timeout/mismatch/partial refund & reconciliation tests.         |
| **Phase 8**  | Order management                         | Tier 1          | Multi-vendor mixed-mode E2E order; invalid state transitions blocked; item-level returns.                |
| **Phase 9**  | Standard shipping                        | Tier 1          | Courier adapter sandbox vs simulated clearly shown; duplicate webhook safe; truthful tracking.           |
| **Phase 10** | Quick commerce                           | Tier 2          | PostGIS boundary/overlap tests; closed store & exhausted capacity handled; no hard-coded 10-min promise. |
| **Phase 11** | Delivery applications                    | Tier 2          | Flutter delivery app; assignment ownership; duty-only location privacy; proof audit.                     |
| **Phase 12** | Administration and analytics             | Tier 1 / Tier 2 | Role matrix tested; finance approvals audited; query-backed metrics; read-only auditor verified.         |
| **Phase 13** | Customer Android and iOS                 | Tier 2          | Flutter customer app; analyzer/tests pass; core journey parity; no false offline checkout.               |
| **Phase 14** | Testing and security hardening           | Release Gate    | Testcontainers, Playwright, Flutter integration, k6, SAST/secrets scan, restore & webhook drills.        |
| **Phase 15** | Production infrastructure and deployment | Release Gate    | Terraform AWS `ap-south-1`, staging smoke test, DR/restore drill, external & legal sign-offs.            |
| **Phase 16** | Advanced AI and intelligence             | Tier 3          | Offline eval vs baseline, privacy/fairness review, human overrides, feature flags & rollback.            |

---

## 3. Explicit Non-Launch / Deferred Boundaries (`[PHILPZO]`, `[ASSUMPTION]`)

- **No premature distributed systems:** No Kafka, Kubernetes, service mesh, graph DB, or multi-region active-active at launch (`[SOURCE]`).
- **No external credentials assumed:** Razorpay merchant onboarding, courier contracts, DLT SMS templates, Google Maps production keys, and AWS accounts are gated external dependencies (`[EXTERNAL DEPENDENCY]`).
- **Regulated categories disabled:** Medicines, alcohol, tobacco, weapons remain inactive until independent legal/licensing controls are implemented and approved (`[LEGAL REVIEW]`).
- **COD disabled until policy approval:** Configurable eligibility matrix exists in design, inactive until owner/risk policy is approved (`[DECISION REQUIRED]`).
