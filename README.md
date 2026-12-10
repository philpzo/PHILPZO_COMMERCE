# PHILPZO Commerce

> **THINK BEYOND. CREATE BEYOND.**
> Owner / Developer: **PHILPZO** | Founder & Proprietor: **Sujan S** | Target Market: **India (INR `₹`)**

**Project Status:** **Phases 1–4 Implemented (Awaiting Approval for Phase 5)**
This repository contains the Phase 1 monorepo foundation, Phase 2 Identity/Auth/MFA/RBAC/ABAC/Audit modules, Phase 3 Product Catalog, and Phase 4 Vendor Ecosystem (onboarding applications, private S3 KYC documents & internal admin review, scoped vendor staff lifecycle/revocation, vendor INR offers against master variants, offer moderation, and deterministic customer offer comparison). No live inventory, cart, checkout, payments, orders, real commercial sellers, or government KYC providers exist yet.

---

## Overview

PHILPZO Commerce is an India-first hybrid multi-vendor commerce platform combining three models into a unified customer experience with realm-separated operational portals:

1. **Multi-category marketplace e-commerce** (standard shipping via courier adapter)
2. **Multi-vendor offer competition** (multiple sellers competing on shared master product variants)
3. **Capacity-aware hyperlocal quick commerce** (PostGIS service zones, store capacity, local delivery partner dispatch)

---

## Repository Documentation Index

- **Archived Master Package (Verbatim):** [PHILPZO-COMMERCE-MASTER-EXECUTION-PACKAGE.txt](file:///d:/PROJECTS/Projects/PHILPZO_COMMERCE/docs/PHILPZO-COMMERCE-MASTER-EXECUTION-PACKAGE.txt)
- **Product Requirements:** [requirements.md](file:///d:/PROJECTS/Projects/PHILPZO_COMMERCE/docs/product/requirements.md)
- **Domain Glossary:** [domain-glossary.md](file:///d:/PROJECTS/Projects/PHILPZO_COMMERCE/docs/product/domain-glossary.md)
- **Core State Machines:** [state-machines.md](file:///d:/PROJECTS/Projects/PHILPZO_COMMERCE/docs/product/state-machines.md)
- **Launch Tiers & Roadmap:** [launch-tiers.md](file:///d:/PROJECTS/Projects/PHILPZO_COMMERCE/docs/product/launch-tiers.md)
- **System Context & Target Monorepo:** [system-context.md](file:///d:/PROJECTS/Projects/PHILPZO_COMMERCE/docs/architecture/system-context.md)
- **Domain Boundaries & Data Invariants:** [domain-boundaries.md](file:///d:/PROJECTS/Projects/PHILPZO_COMMERCE/docs/architecture/domain-boundaries.md)
- **ADR-0001 (Modular Monolith):** [ADR-0001-modular-monolith.md](file:///d:/PROJECTS/Projects/PHILPZO_COMMERCE/docs/architecture/decisions/ADR-0001-modular-monolith.md)
- **ADR-0002 (Private KYC & Offer Ranking):** [ADR-0002-vendor-kyc-and-offer-ranking.md](file:///d:/PROJECTS/Projects/PHILPZO_COMMERCE/docs/architecture/decisions/ADR-0002-vendor-kyc-and-offer-ranking.md)
- **Threat Model & Security Baseline:** [threat-model.md](file:///d:/PROJECTS/Projects/PHILPZO_COMMERCE/docs/architecture/threat-model.md)
- **Decision Register (`D-01`–`D-18`):** [decision-register.md](file:///d:/PROJECTS/Projects/PHILPZO_COMMERCE/docs/decisions/decision-register.md)
- **Source-to-Build Traceability:** [source-to-build.md](file:///d:/PROJECTS/Projects/PHILPZO_COMMERCE/docs/traceability/source-to-build.md)
- **Phase 0 Discovery & Completion Report:** [phase-00-discovery-and-baseline.md](file:///d:/PROJECTS/Projects/PHILPZO_COMMERCE/docs/modules/phase-00-discovery-and-baseline.md)
- **Phase 1 Completion Report:** [phase-01-project-foundation.md](file:///d:/PROJECTS/Projects/PHILPZO_COMMERCE/docs/modules/phase-01-project-foundation.md)
- **Phase 2 Completion Report:** [phase-02-auth-and-rbac.md](file:///d:/PROJECTS/Projects/PHILPZO_COMMERCE/docs/modules/phase-02-auth-and-rbac.md)
- **Phase 3 Completion Report:** [phase-03-product-catalog.md](file:///d:/PROJECTS/Projects/PHILPZO_COMMERCE/docs/modules/phase-03-product-catalog.md)
- **Phase 4 Completion Report:** [phase-04-vendor-ecosystem.md](file:///d:/PROJECTS/Projects/PHILPZO_COMMERCE/docs/modules/phase-04-vendor-ecosystem.md)
- **Exported OpenAPI Contract:** [openapi.json](file:///d:/PROJECTS/Projects/PHILPZO_COMMERCE/docs/api/openapi.json)

---

## Planned Architecture & Stack

- **Backend:** NestJS / TypeScript modular monolith (`/api/v1` REST + OpenAPI), transactional outbox
- **Database:** PostgreSQL 16 + PostGIS (`Drizzle ORM` + reviewed PostgreSQL SQL migrations — Approved `D-11`)
- **Workspace Tooling:** `pnpm` workspaces without a heavy monorepo orchestrator (`Approved D-12`)
- **Cache & Jobs:** Redis + BullMQ
- **Web Clients:** Next.js, React, TypeScript, Tailwind CSS, Radix UI (`customer-web`, `vendor-portal`, `admin-console`, `operations-portal`)
- **Mobile Clients:** Flutter / Dart (`customer-mobile`, `delivery-mobile`)
- **Local Services (Planned for Phase 1):** Docker Compose (PostgreSQL 16 + PostGIS, Redis, MinIO, optional Meilisearch, Mailpit/Mailhog)

---

## Local Prerequisites (Required Before Phase 1)

During Phase 0 inspection on Windows:

- `git` (`2.55.0.windows.5`) and WSL 2 (Ubuntu) are present.
- `C:\Program Files\nodejs\` exists without `node.exe`, causing `npm` and the installed `pnpm` wrapper (`%APPDATA%\npm\pnpm.ps1`) to fail.
- **Docker Desktop** and **Flutter / Dart SDK** are not installed yet.

Before approving Phase 1 scaffolding and running local verification:

1. Reinstall **Node.js LTS** (v22 LTS) so `node.exe` is restored, and verify `node --version` and `pnpm --version`.
2. Install **Docker Desktop** (WSL 2 backend) for local PostgreSQL/PostGIS, Redis, and MinIO.
3. Install **Flutter SDK (stable)** + Dart + Android toolchain (needed for Phase 1 Flutter shells and Phases 11/13).
4. Replace your placeholder Git author email before the first commit (`git config --global user.email "<your-real-email>"`; currently `you@example.com`).

---

## Approval-Gated Workflow

Development proceeds strictly one phase at a time. Phase 1 must **not** begin until Phase 0 deliverables, technical decisions (`D-11`, `D-12` — now approved), and local prerequisites are verified and the owner issues:

```text
APPROVED – START NEXT MODULE
```

---

## Windows One-Click Development Launcher

For local Windows 10/11 development preview (without deploying or modifying production behavior):

- **Start:** Double-click [START.bat](file:///d:/PROJECTS/Projects/PHILPZO_COMMERCE/START.bat) in the repository root. It verifies Node.js, pnpm, Docker Compose, `.env`, and free ports; starts Docker PostgreSQL/Redis/SeaweedFS safely (`infra/docker/docker-compose.yml` without deleting data or resetting DBs); launches the NestJS API (`4000`) and all four Next.js portals (`3000`–`3003`); waits for health/readiness; writes per-app logs to `logs/dev-launcher/*.log`; and offers an optional prompt to open `http://localhost:3000`.
- **Stop:** Double-click [STOP.bat](file:///d:/PROJECTS/Projects/PHILPZO_COMMERCE/STOP.bat) to terminate **only** the launcher-tracked server process trees recorded in `logs/dev-launcher/pids.json`, leaving unrelated Node.js processes and Docker containers/volumes untouched.
- **Orchestrator script:** Uses [dev-launcher.mjs](file:///d:/PROJECTS/Projects/PHILPZO_COMMERCE/scripts/dev-launcher.mjs) with PowerShell `Get-CimInstance Win32_Process` (verification check only before `taskkill /F /T`) for safe Windows process-tree management across paths with spaces.
