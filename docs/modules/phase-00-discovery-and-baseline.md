# Phase 0 — Discovery, Source Traceability & Architecture Baseline Report

## 1. Repository Discovery & Implementation Evidence Matrix

**Inspection Timestamp:** 2026-12-05T21:20+05:30
**Workspace Path:** `d:\PROJECTS\Projects\PHILPZO_COMMERCE`

| Artifact / Layer                          | Pre-Inspection State                                                                                                                                                                          | Phase 0 End State                                               | Verification Evidence                       |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ------------------------------------------- |
| Workspace files                           | Empty (`ITEM_COUNT=0`)                                                                                                                                                                        | Baseline docs + `README.md` only                                | `Get-ChildItem -Force`                      |
| Git repository                            | None (`NO_GIT_REPO`)                                                                                                                                                                          | Initialized on `main` (`No commits yet`)                        | `git init -b main` (`git 2.55.0.windows.5`) |
| Application code (`apps/*`, `packages/*`) | None                                                                                                                                                                                          | **None** (intentionally deferred to Phase 1+)                   | Confirmed zero code/scaffolding             |
| Database schema / migrations              | None                                                                                                                                                                                          | **None** (planned for Phase 1/2+)                               | Confirmed zero migrations                   |
| Local toolchains (`PATH` & disk check)    | `git` (`2.55.0.windows.5`) & `choco` present; `C:\Program Files\nodejs\` exists without `node.exe` (breaking `npm` and `pnpm`); Docker Desktop & Flutter not installed; WSL2 Ubuntu available | Documented exact remediation steps as Phase 1 prerequisite      | PowerShell command check                    |
| Git author config                         | `user.name=SujanS-B-Tech`, `user.email=you@example.com` (in `C:/Users/Asus/.gitconfig`)                                                                                                       | Unmodified (must replace placeholder email before first commit) | `git config --list --show-origin`           |

### Status Truth Matrix

| Dimension               | Phase 0 Status             | Notes                                                                                                                                                                                                         |
| ----------------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **IMPLEMENTED**         | **Phase 0 Docs Only**      | Specification archived verbatim; requirements, architecture, ADR-0001, threat model, state machines, launch tiers, decision register, traceability, and README created. Zero application modules implemented. |
| **TESTED**              | **Docs/Git Verified Only** | No application code or test suites exist yet. Verified file creation, internal consistency, and `git status`.                                                                                                 |
| **INTEGRATED**          | **Not Started**            | No local containers or external adapters built yet.                                                                                                                                                           |
| **DEPLOYED**            | **Not Deployed**           | Zero cloud resources or deployments exist.                                                                                                                                                                    |
| **EXTERNALLY APPROVED** | **Not Approved**           | No Razorpay, courier, maps, DLT SMS, AWS, or Indian legal/CA sign-offs exist.                                                                                                                                 |

---

## 2. Approved Phase 1 Foundation Plan (Awaiting Approval to Start)

Decisions `D-11` (Drizzle ORM + reviewed PostgreSQL SQL migrations) and `D-12` (`pnpm` workspaces without a heavy monorepo orchestrator) are approved. Once local prerequisites are verified and you reply `APPROVED – START NEXT MODULE`, Phase 1 will establish only the reproducible monorepo foundation:

1. **Repository Hygiene & Dev Config Conventions (Root & `packages/config`):**
   - `.gitignore`: ignore `node_modules/`, `.next/`, `dist/`, `build/`, `.dart_tool/`, `.flutter-plugins*`, `.env` and `.env.*.local` (never ignore `.env.example`), Docker volumes/logs, OS/IDE artifacts.
   - `.editorconfig`: UTF-8, LF line endings (`end_of_line = lf`, `insert_final_newline = true`, 2-space indentation for TS/JS/JSON/YAML/Dart, trimmed trailing whitespace).
   - `.env.example`: complete placeholder-only reference for API, PostgreSQL/PostGIS, Redis, MinIO, optional Meilisearch, Mailpit, and web/mobile public base URLs (zero real secrets).
   - Shared development configuration conventions in `packages/config`: strict `tsconfig.base.json`, ESLint (enforcing modular monolith boundary imports), Prettier formatting rules, and standard root `pnpm` scripts (`lint`, `format:check`, `typecheck`, `test`, `build`).
2. **Workspace & Tooling:** `pnpm` workspaces (`pnpm-workspace.yaml`) + `package.json` without a heavy monorepo orchestrator (Turborepo/Nx deferred unless build bottlenecks later justify it).
3. **Database Layer (`database/drizzle`, `database/sql`):** Drizzle ORM + `drizzle-kit` + reviewed PostgreSQL SQL migrations for PostGIS extensions, spatial `GiST` indexes, `SELECT FOR UPDATE` locking helpers, `CHECK` invariants, and append-only ledger/audit protections.
4. **Backend Shell (`apps/api`):** NestJS `/api/v1` shell with Zod/DTO validation, OpenAPI (`/api/docs`), structured logging with `X-Correlation-Id` and PII/secret redaction, `/api/v1/health` and `/api/v1/ready` probes, and environment schema validation.
5. **Web Shells (`apps/customer-web`, `apps/vendor-portal`, `apps/admin-console`, `apps/operations-portal`):** Minimal runnable Next.js TypeScript apps wired to `packages/design-tokens` (PHILPZO palette & typography) and `packages/ui-web`. No fake commerce flows.
6. **Mobile Shells (`apps/customer-mobile`, `apps/delivery-mobile`):** Minimal runnable Flutter shells matching PHILPZO tokens and environment configuration.
7. **Local Infrastructure (`infra/docker/docker-compose.yml`):** PostgreSQL 16 + PostGIS, Redis, MinIO (S3-compatible), optional Meilisearch, and Mailpit/Mailhog with healthchecks.
8. **CI Pipeline (`.github/workflows/ci.yml`):** Format check, lint, typecheck, unit/health tests, migration verification, production build, and secret scan.

---

## 3. Identified Risks & Conflicts

1. **Local Toolchain Remediation Needed:** `C:\Program Files\nodejs\` is missing `node.exe` (breaking `npm` and `pnpm`), and Docker Desktop / Flutter are not installed yet. Phase 1 verification cannot run until these are installed and verified on `PATH`.
2. **Git Placeholder Email:** `git config user.email` is `you@example.com` in `C:/Users/Asus/.gitconfig`. Must be replaced with the owner's real email before the initial commit.
3. **PostGIS & Ledger SQL Discipline (`D-11`):** Even with Drizzle ORM approved, PostGIS polygons, `SELECT FOR UPDATE`, and immutable ledger constraints must live in reviewed PostgreSQL SQL migrations.
4. **Scope & Compliance Boundary:** Tier 1–3 represents a multi-year commercial roadmap; local simulated adapters must remain unmistakably labelled and blocked from production, and statutory GST/TCS/TDS/KYC/regulated-goods rules must not be guessed prior to qualified Indian CA/legal review.
