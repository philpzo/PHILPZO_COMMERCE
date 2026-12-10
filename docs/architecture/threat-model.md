# PHILPZO Commerce — Threat Model & Security Baseline

## 1. Trust Boundaries & Sensitive Assets

| Trust Boundary                   | Untrusted Input / Actor                                               | Controls Required                                                                                                                                                 |
| -------------------------------- | --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Internet → Edge / API**        | Public browsers, mobile clients, bots, webhook callers                | TLS, WAF, CORS allowlist, CSP, rate limiting, strict DTO/Zod validation, `X-Correlation-Id`.                                                                      |
| **Auth Realm Boundary**          | `customer`, `vendor`, `admin`, `delivery`, `operations` tokens        | Distinct JWT realm claims, Argon2id password hashing, short-lived access JWTs, rotating refresh tokens with reuse detection, mandatory Admin MFA.                 |
| **Tenant / Scope Boundary**      | Authenticated vendor, store, or delivery user requesting resource IDs | Server-side `vendor_id` / `store_id` / `assignment_id` scoping on every query and mutation; return `404`/`403` without leaking tenant existence.                  |
| **External Webhook Boundary**    | Razorpay, Courier aggregators                                         | Raw-body HMAC signature verification, timestamp/replay window checks, durable `webhook_inbox` with unique provider `event_id`.                                    |
| **Media Upload Boundary**        | Vendor/customer uploaded product images, KYC docs, POD photos         | Signed upload URLs, MIME/magic-byte & size checks, malware hook, image decode/re-encode + EXIF strip, private S3 bucket for KYC docs.                             |
| **Admin / Break-Glass Boundary** | Super Admin, Finance Admin, Fraud Analyst, Support                    | MFA mandatory, least-privilege RBAC, dual/finance approval for settlements & high-value refunds, time-bounded logged break-glass, Read-Only Auditor verification. |

**Sensitive Assets:** User credentials & refresh token families, customer addresses & PII, vendor KYC documents (PAN/GST/bank details), payment gateway secrets & webhook payloads, double-entry financial ledger & settlement batches, delivery partner duty location pings, signing keys.

---

## 2. Abuse Cases & Mitigations

| ID       | Threat / Abuse Case                                    | Mitigation Strategy                                                                                                                                                                                       |
| -------- | ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **T-01** | **Client-Side Price / Discount / Promise Tampering**   | Server ignores client prices, tax, commissions, stock, or ETA; checkout recomputes versioned server quote in integer paise and locks immutable line snapshots.                                            |
| **T-02** | **Inventory Oversell Race Condition**                  | Short ACID transactions using `SELECT FOR UPDATE` / conditional atomic stock updates + `CHECK (on_hand >= reserved >= 0)` + expiring reservations.                                                        |
| **T-03** | **Cross-Vendor IDOR & Privilege Escalation**           | Server extracts `vendor_id`/`store_id` from verified session/membership claims, never from client body overrides; automated IDOR & role-matrix tests required per module.                                 |
| **T-04** | **Refresh Token Theft / Replay**                       | Refresh tokens stored hashed with `family_id`; reuse of a rotated token immediately revokes the entire session family and emits an auth audit event.                                                      |
| **T-05** | **Webhook Spoofing & Replay / Double-Credit**          | Verify raw-body signature before parsing; enforce unique `(provider, provider_event_id)` in `webhook_inbox`; run idempotent state transitions; block simulated payment provider in `NODE_ENV=production`. |
| **T-06** | **Ledger Tampering or Rounding Drift**                 | Integer paise only; balanced debit = credit enforcement; append-only `ledger_entries` (reversals only); no mutable vendor balance column as source of truth.                                              |
| **T-07** | **Delivery Partner Stalking / Off-Duty Tracking**      | Location pings rejected unless partner has active duty shift / active assignment; explicit permission rationale; retention limits; restricted PII access.                                                 |
| **T-08** | **Regulated Goods & Unlicensed Catalog Abuse**         | Regulated categories (medicines, alcohol, tobacco, weapons) disabled by default in category tree; public catalog serves only `APPROVED` products & verified-provenance media.                             |
| **T-09** | **Secret Leakage in Logs / Repo**                      | `.env` gitignored; `.env.example` contains placeholders only; log redactor strips `Authorization`, OTPs, webhook secrets, KYC numbers, and personal addresses; CI secrets scan in Phase 1/14.             |
| **T-10** | **Opaque AI Decisions Causing Financial/Account Harm** | Tier 3 fraud scoring/recommendations cannot autonomously ban vendors, issue refunds, or block credit; human review + override + audit required.                                                           |
