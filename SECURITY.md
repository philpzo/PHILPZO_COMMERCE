# Security Policy — PHILPZO Commerce

## Security Baseline

- **Authentication:** Argon2id password hashing, short-lived JWT access tokens, rotating refresh tokens with reuse detection and session family revocation, mandatory Admin MFA (TOTP), and distinct authorization realms (`customer`, `vendor`, `admin`, `delivery`, `operations`).
- **Authorization:** Server-side RBAC + ABAC policy enforcement and strict `vendor_id` / `location_id` tenant isolation on API and SSR routes. UI-only guards are prohibited.
- **Data Integrity:** Integer paise for all INR amounts, immutable double-entry financial ledger, append-only audit logs (`audit_logs`), and transactional outbox.
- **Secrets & Logs:** Never commit `.env` or real credentials. Logs redact authorization headers, cookies, OTPs, refresh tokens, passwords, payment secrets, and KYC identifiers.
- **Local Simulations:** Local payment/OTP/courier simulators are unmistakably labelled and blocked when `NODE_ENV=production`.

## Reporting Vulnerabilities

Report security issues directly to the PHILPZO Proprietor / Engineering Lead (`sujannotagain@gmail.com`) and do not disclose exploits publicly prior to remediation.
