# Contributing to PHILPZO Commerce

1. Follow the phase-gated architecture in `docs/PHILPZO-COMMERCE-MASTER-EXECUTION-PACKAGE.txt` and `docs/decisions/decision-register.md`.
2. Use `pnpm` workspaces (`pnpm install`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`).
3. Keep modular monolith boundaries strict: a NestJS module must never read or mutate another module's database tables directly.
4. Store all money amounts as integer paise (`₹1 = 100 paise`). Never use floating-point arithmetic for currency.
5. All schema changes require Drizzle schema updates plus reviewed PostgreSQL SQL migrations under `database/sql/`.
6. Never commit secrets, real PII, or scraped third-party catalog assets.
