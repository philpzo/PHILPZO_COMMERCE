# ADR-0002: Private Vendor KYC Isolation, Staff Revocation & Deterministic Offer Ranking

- **Status:** Accepted for Phase 4 (Internal Review Only — External Gov KYC & Legal Retention Pending)
- **Date:** 2026-12-08
- **Scope:** `apps/api/src/modules/vendors`, `database/sql/0004_phase4_vendor_ecosystem.sql`

## 1. Context

Phase 4 introduces multi-vendor onboarding applications, KYC document submission, scoped vendor staff access, vendor INR offers against Phase 3 master catalog variants, and customer offer comparison. Three security and honesty boundaries are critical:

1. KYC compliance documents must never mingle with public catalog media or leak via public URLs/logs.
2. Manually reviewed onboarding documents must never claim government or statutory verification without authorized external API providers.
3. Offer ranking on customer pages must be deterministic, explainable, and free of fabricated stock, delivery, or seller rating data before Phases 5 and 10.

## 2. Decisions

1. **Bucket-Separated Private KYC Storage:** KYC files (`image/jpeg`, `image/png`, `image/webp`, `application/pdf`, max 10 MB) are uploaded to `S3_BUCKET_KYC_PRIVATE` (`philpzo-dev-kyc-private`) under `kyc/private/<vendorId>/<applicationId>/<docId>-v<version>.<ext>` with magic-byte and SHA-256 verification. Public `/api/v1/catalog/media/*` endpoints never query `vendor_kyc_documents`, and object keys are omitted from API responses and redacted by `@philpzo/observability`.
2. **Explicit Separation of Internal vs External Verification:** `vendor_kyc_documents.verification_status` tracks `PENDING_REVIEW | VERIFIED_INTERNALLY | NEEDS_CHANGES | REJECTED`, while `external_verification_status` and `vendors.external_gov_kyc_status` explicitly record `NOT_AVAILABLE_EXTERNAL_DEPENDENCY`.
3. **Dual-Table Transactional Staff Revocation:** Inviting or updating scoped roles (`vendor_admin`, `vendor_catalog_manager`, `vendor_offer_manager`, `vendor_readonly`) synchronizes `vendor_memberships` and `user_role_assignments` inside a single PostgreSQL transaction. Revoking or suspending membership immediately revokes `user_role_assignments.revoked_at`, terminating access on the next request even for non-expired JWTs.
4. **Deterministic Baseline Offer Ranking:** Eligible customer comparison excludes unapproved/inactive offers, non-approved/suspended vendors, and unpublished products, sorting strictly by `price_paise ASC`, then `approved_at ASC` (nulls last), then `offer_id ASC`, with explicit INR ranking deltas and a Phase 4 inventory/SLA disclaimer.
