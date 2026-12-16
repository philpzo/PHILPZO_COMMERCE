# PHILPZO Commerce — Deployment Guide

## Overview
This document describes the complete deployment process for PHILPZO Commerce platform.

## Architecture
```
┌─────────────────────────────────────────────────────────────────┐
│                      Cloudflare CDN                             │
├─────────────┬─────────────┬─────────────┬─────────────────────┤
│ philpzo.com │vendor.p.com │ admin.p.com │ ops.philpzo.com       │
│  (Pages)    │  (Pages)    │  (Pages)    │    (Pages)            │
└──────┬──────┴──────┬──────┴──────┬──────┴──────────┬───────────┘
       │             │             │                 │
       └─────────────┼─────────────┼─────────────────┘
                     │             │
           ┌─────────▼─────────────▼─────────┐
           │     Render (NestJS API)         │
           │  api.philpzo.com (port 4000)    │
           └─────────────┬───────────────────┘
                         │
        ┌────────────────┼────────────────┐
        ▼                ▼                ▼
   ┌─────────┐    ┌───────────┐    ┌────────────┐
   │ Neon PG │    │ Upstash   │    │ Backblaze  │
   │(PostGIS)│    │  Redis    │    │     B2     │
   └─────────┘    └───────────┘    └────────────┘
```

## Prerequisites
- GitHub repository with main branch
- Neon account (PostgreSQL + PostGIS)
- Upstash account (Redis)
- Backblaze B2 account
- Cloudflare account (Pages + DNS)
- Render account (Web Service)
- Domain: philpzo.com (optional, can use provider URLs)

## Step 1: Database (Neon)
1. Create Neon project: `philpzo-commerce`
2. Enable PostGIS extension
3. Create database: `philpzo_commerce`
4. Create branch for staging: `staging`
5. Note connection strings

## Step 2: Redis (Upstash)
1. Create Redis database: `philpzo-redis`
2. Region: Singapore (closest to India)
3. Enable TLS
4. Note connection URL

## Step 3: Object Storage (Backblaze B2)
1. Create buckets:
   - `philpzo-media` (public)
   - `philpzo-kyc-private` (private)
2. Configure CORS on `philpzo-media`
3. Create application key with required permissions
3. Note key ID, application key, endpoint

## Step 4: API Deployment (Render)
1. Connect GitHub repo
2. Use Render Blueprint (`apps/api/render.yaml`) or manual setup
3. Environment: Node.js 22
4. Build: `pnpm install --frozen-lockfile && pnpm build`
5. Start: `node dist/main.js`
6. Health check: `/api/v1/health`
7. Connect to Neon PostgreSQL and Upstash Redis
8. Add environment variables from `.env.production`

## Step 5: Next.js Apps (Cloudflare Pages)
For each app (customer-web, vendor-portal, admin-console, operations-portal):
1. Connect GitHub repo
2. Framework: Next.js
3. Build command: `pnpm build`
4. Output directory: `.next`
5. Root directory: `apps/<app-name>`
6. Add environment variables from `.env.production`
7. Custom domains: Configure in Cloudflare DNS

## Step 6: DNS Configuration (Cloudflare)
```
Type    Name           Target
CNAME   philpzo.com    philpzo-customer-web.pages.dev
CNAME   vendor         philpzo-vendor-portal.pages.dev
CNAME   admin          philpzo-admin-console.pages.dev
CNAME   ops            philpzo-operations-portal.pages.dev
CNAME   api            philpzo-api.onrender.com
```

## Step 7: Secrets Management
Set these in respective platform secret stores:

### Render (API)
- `JWT_ACCESS_SECRET` (32+ chars)
- `JWT_REFRESH_SECRET` (32+ chars)
- `MFA_ENCRYPTION_KEY` (64 hex chars)
- `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`
- `S3_ACCESS_KEY`, `S3_SECRET_KEY`
- `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER`

### Cloudflare Pages (each app)
- `NEXT_PUBLIC_API_BASE_URL`

## Step 8: CI/CD (GitHub Actions)
1. Add secrets to GitHub repository:
   - `RENDER_API_KEY_STAGING`, `RENDER_API_KEY_PROD`
   - `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`
   - `PNPM_VERSION`: `10.34.9`
2. Workflow runs on push to main
3. Runs lint, typecheck, tests, build
4. Tests migrations against ephemeral PostgreSQL
5. Deploys to staging on main branch
6. Manual approval for production

## Verification Checklist
- [ ] API health endpoint: `https://api.philpzo.com/api/v1/health`
- [ ] Customer web: `https://philpzo.com`
- [ ] Vendor portal: `https://vendor.philpzo.com`
- [ ] Admin console: `https://admin.philpzo.com`
- [ ] Operations portal: `https://ops.philpzo.com`
- [ ] Database migrations applied
- [ ] Redis connectivity
- [ ] S3 upload/download works
- [ ] Auth flows work (login, register, MFA)
- [ ] Webhooks receive events

## Rollback Procedure
1. Render: `render services rollback philpzo-api`
2. Cloudflare Pages: Revert to previous deployment in dashboard
3. Database: Run down migrations if needed

## Free Tier Limits
| Service | Limit |
|---------|-------|
| Neon | 0.5 GB, 190 hrs compute/mo |
| Upstash Redis | 256 MB, 10K cmds/day |
| Cloudflare Pages | Unlimited requests, 500 builds/mo |
| Render Web Service | 750 hrs/mo, sleeps after 15min inactive |
| Backblaze B2 | 10 GB free storage |

## Support Contacts
- Neon: support@neon.tech
- Upstash: support@upstash.com
- Render: support@render.com
- Cloudflare: support.cloudflare.com
- Backblaze: support@backblaze.com
