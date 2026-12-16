# PHILPZO Commerce — Cloud Infrastructure Setup

## 1. Neon PostgreSQL (Primary Database)

### Production Project
- **Project Name**: `philpzo-commerce-prod`
- **Region**: `aws-ap-south-1` (Mumbai) - closest to India users
- **PostgreSQL Version**: 16
- **PostGIS**: Enabled (version 3.4+)
- **Database Name**: `philpzo_commerce`
- **User**: `philpzo_prod`
- **Compute**: Auto-scaling (0.5-2 CU)
- **Storage**: Auto-scaling (0.5-10 GB)
- **Branch Protection**: Main branch protected
- **Point-in-Time Recovery**: 7 days

### Staging Branch
- **Branch Name**: `staging`
- **Parent**: `main`
- **Database Name**: `philpzo_commerce_staging`
- **Compute**: Fixed 0.25 CU (free tier)
- **Auto-suspend**: After 5 minutes idle

### Connection Strings
```
# Production
postgresql://philpzo_prod:<password>@ep-xxx.ap-south-1.aws.neon.tech/philpzo_commerce?sslmode=require

# Staging
postgresql://philpzo_staging:<password>@ep-yyy.ap-south-1.aws.neon.tech/philpzo_commerce_staging?sslmode=require
```

### Required Extensions
```sql
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS pgcrypto;
```

### Migration Commands
```bash
# Run on production
DATABASE_URL="postgresql://..." pnpm db:migrate

# Run on staging
DATABASE_URL="postgresql://..." pnpm db:migrate
```

---

## 2. Upstash Redis (Cache + BullMQ)

### Production Database
- **Name**: `philpzo-redis-prod`
- **Region**: `ap-south-1` (Mumbai)
- **Type**: Regional (not global)
- **TLS**: Required
- **Max Size**: 256 MB (free tier) / 1 GB (paid)
- **Eviction Policy**: `allkeys-lru`
- **Daily Request Limit**: 100K (free) / Unlimited (paid)

### Staging Database
- **Name**: `philpzo-redis-staging`
- **Region**: `ap-south-1`
- **Max Size**: 256 MB (free tier)
- **Eviction Policy**: `allkeys-lru`

### Connection Strings
```
# Production (TLS)
rediss://default:<token>@philpzo-redis-prod.upstash.io:6379

# Staging (TLS)
rediss://default:<token>@philpzo-redis-staging.upstash.io:6379
```

### BullMQ Queue Configuration
```typescript
// Queue names used by PHILPZO
const QUEUES = {
  OUTBOX: 'outbox-events',
  EMAIL: 'email-notifications',
  SMS: 'sms-notifications',
  WEBHOOK: 'webhook-delivery',
  SHIPPING: 'shipping-operations',
  ANALYTICS: 'analytics-aggregation',
  SETTLEMENT: 'settlement-processing',
};
```

---

## 3. Backblaze B2 (Object Storage)

### Buckets

#### philpzo-media (Public)
- **Bucket Name**: `philpzo-media`
- **Type**: Public
- **Region**: `us-west-004` (Sacramento - closest to Asia via CDN)
- **CORS**: Configured for philpzo.com subdomains
- **Default Retention**: Keep all versions
- **Lifecycle Rules**: None (manual cleanup)

#### philpzo-kyc-private (Private)
- **Bucket Name**: `philpzo-kyc-private`
- **Type**: Private
- **Region**: `us-west-004`
- **Encryption**: SSE-B2 (AES-256)
- **Default Retention**: 7 years (compliance)
- **Lifecycle Rules**: Delete after 7 years + 30 days grace

### Application Key
```json
{
  "keyName": "philpzo-commerce-app",
  "capabilities": [
    "listBuckets",
    "listFiles",
    "readFiles",
    "writeFiles",
    "deleteFiles",
    "readBucketEncryption",
    "writeBucketEncryption"
  ],
  "bucketName": "philpzo-media,philpzo-kyc-private",
  "namePrefix": ""
}
```

### S3-Compatible Endpoint
- **Endpoint**: `https://s3.us-west-004.backblazeb2.com`
- **Region**: `us-west-004`
- **Force Path Style**: `false` (virtual-hosted style)

### CORS Configuration (philpzo-media)
```json
[
  {
    "allowedOrigins": [
      "https://philpzo.com",
      "https://vendor.philpzo.com",
      "https://admin.philpzo.com",
      "https://ops.philpzo.com",
      "https://staging.philpzo.com",
      "https://vendor-staging.philpzo.com",
      "https://admin-staging.philpzo.com",
      "https://ops-staging.philpzo.com"
    ],
    "allowedHeaders": ["*"],
    "allowedOperations": ["s3_get", "s3_head", "s3_put", "s3_post"],
    "exposeHeaders": ["ETag"],
    "maxAgeSeconds": 3600
  }
]
```

---

## 4. Render (NestJS API Hosting)

### Production Service
- **Name**: `philpzo-api`
- **Type**: Web Service
- **Runtime**: Node.js 22
- **Region**: Singapore (closest to India)
- **Plan**: Free (750 hrs/mo) → Starter ($7/mo) for production
- **Auto-Deploy**: Yes (on main branch)
- **Health Check**: `GET /api/v1/health`
- **Build Command**: `pnpm install --frozen-lockfile && pnpm build`
- **Start Command**: `node dist/main.js`

### Staging Service
- **Name**: `philpzo-api-staging`
- **Plan**: Free
- **Auto-Deploy**: Yes (on main branch)

### Environment Variables (Production)
```bash
NODE_ENV=production
API_PORT=4000
API_PREFIX=api/v1
LOG_LEVEL=info
CORS_ALLOWED_ORIGINS=https://philpzo.com,https://vendor.philpzo.com,https://admin.philpzo.com,https://ops.philpzo.com
DATABASE_URL=<from Neon>
REDIS_URL=<from Upstash>
JWT_ACCESS_SECRET=<generate: 32+ chars>
JWT_REFRESH_SECRET=<generate: 32+ chars>
MFA_ENCRYPTION_KEY=<generate: 64 hex chars>
AUTH_ISSUER=philpzo-commerce
AUTH_COOKIE_SECURE=true
PAYMENT_GATEWAY_PROVIDER=razorpay
RAZORPAY_KEY_ID=<from Razorpay>
RAZORPAY_KEY_SECRET=<from Razorpay>
RAZORPAY_WEBHOOK_SECRET=<from Razorpay>
S3_ENDPOINT=https://s3.us-west-004.backblazeb2.com
S3_REGION=us-west-004
S3_BUCKET_MEDIA=philpzo-media
S3_BUCKET_KYC_PRIVATE=philpzo-kyc-private
S3_ACCESS_KEY=<from B2>
S3_SECRET_KEY=<from B2>
S3_FORCE_PATH_STYLE=false
```

---

## 5. Cloudflare Pages (Next.js Apps)

### Projects
| App | Project Name | Custom Domain |
|-----|--------------|---------------|
| Customer Web | `philpzo-customer-web` | philpzo.com |
| Vendor Portal | `philpzo-vendor-portal` | vendor.philpzo.com |
| Admin Console | `philpzo-admin-console` | admin.philpzo.com |
| Operations Portal | `philpzo-operations-portal` | ops.philpzo.com |

### Staging Projects
| App | Project Name | Custom Domain |
|-----|--------------|---------------|
| Customer Web | `philpzo-customer-web-staging` | staging.philpzo.com |
| Vendor Portal | `philpzo-vendor-portal-staging` | vendor-staging.philpzo.com |
| Admin Console | `philpzo-admin-console-staging` | admin-staging.philpzo.com |
| Operations Portal | `philpzo-operations-portal-staging` | ops-staging.philpzo.com |

### Build Configuration
- **Framework**: Next.js
- **Build Command**: `pnpm build`
- **Output Directory**: `.next`
- **Root Directory**: `apps/<app-name>`
- **Node Version**: 22
- **Compatibility Date**: 2024-12-01

### Environment Variables (Production)
```bash
NEXT_PUBLIC_API_BASE_URL=https://api.philpzo.com/api/v1
NEXT_PUBLIC_APP_ENV=production
```

### Environment Variables (Staging)
```bash
NEXT_PUBLIC_API_BASE_URL=https://api-staging.philpzo.com/api/v1
NEXT_PUBLIC_APP_ENV=staging
```

---

## 6. DNS Configuration (Cloudflare)

### Production Records
```
Type    Name                Target
CNAME   philpzo.com         philpzo-customer-web.pages.dev
CNAME   www                 philpzo.com
CNAME   vendor              philpzo-vendor-portal.pages.dev
CNAME   admin               philpzo-admin-console.pages.dev
CNAME   ops                 philpzo-operations-portal.pages.dev
CNAME   api                 philpzo-api.onrender.com
TXT     _dmarc              v=DMARC1; p=quarantine; rua=mailto:dmarc@philpzo.com
```

### Staging Records
```
Type    Name                    Target
CNAME   staging.philpzo.com     philpzo-customer-web-staging.pages.dev
CNAME   vendor-staging          philpzo-vendor-portal-staging.pages.dev
CNAME   admin-staging           philpzo-admin-console-staging.pages.dev
CNAME   ops-staging             philpzo-operations-portal-staging.pages.dev
CNAME   api-staging             philpzo-api-staging.onrender.com
```

### SSL/TLS
- **Mode**: Full (Strict)
- **Always Use HTTPS**: On
- **Automatic HTTPS Rewrites**: On
- **Minimum TLS Version**: 1.2

---

## 7. External Service Integrations

### Razorpay (Payments)
- **Production Account**: Live mode
- **Webhook URL**: `https://api.philpzo.com/api/v1/webhooks/razorpay`
- **Events**: `payment.captured`, `payment.failed`, `refund.processed`, `refund.failed`

### Twilio (SMS/OTP)
- **Account SID**: `<from Twilio>`
- **Auth Token**: `<from Twilio>`
- **Phone Number**: `+91xxxxxxxxxx` (Indian number)
- **Template**: Pre-approved OTP template

### Google Maps (Operations)
- **API Key**: `<from Google Cloud>`
- **Restrictions**: HTTP referrers (philpzo.com/*), APIs: Maps JavaScript, Geocoding, Directions

---

## 8. Monitoring & Alerting

### Health Checks
- **API**: `GET /api/v1/health` (returns DB, Redis, S3 status)
- **Next.js Apps**: `GET /` (should return 200)
- **Database**: `pg_isready` via Neon health check
- **Redis**: `PING` via Upstash health check

### Key Metrics to Monitor
- API response time (p95 < 500ms)
- Error rate (< 0.1%)
- Database connections (< 80% of max)
- Redis memory (< 80% of limit)
- B2 storage usage
- Queue processing lag (< 30s)

### Alert Thresholds
- API down > 1 min → PagerDuty/Slack
- DB connections > 90% → Slack
- Redis memory > 85% → Slack
- Failed webhook deliveries > 5/min → Slack
- Settlement processing lag > 1 hr → Email

---

## 9. Backup & Disaster Recovery

### Database (Neon)
- **Point-in-Time Recovery**: 7 days (free) / 30 days (pro)
- **Branch-based**: Create recovery branch from any timestamp
- **Manual Backup**: `pg_dump` to B2 weekly

### Redis (Upstash)
- **Persistence**: AOF enabled (every 1 sec)
- **Backup**: Manual export via Upstash CLI weekly

### Object Storage (B2)
- **Versioning**: Enabled on both buckets
- **Cross-region Replication**: Not in free tier
- **Manual Backup**: Sync critical KYC to secondary region monthly

### RTO/RPO Targets
| Component | RTO | RPO |
|-----------|-----|-----|
| API | 5 min | 0 (stateless) |
| Database | 15 min | < 1 sec (Neon PITR) |
| Redis | 5 min | 1 sec (AOF) |
| Object Storage | 10 min | 0 (versioned) |

---

## 10. Cost Estimation (Monthly)

| Service | Free Tier | Production Estimate |
|---------|-----------|---------------------|
| Neon PostgreSQL | 0.5 GB, 190 hrs | $19/mo (2 CU, 4 GB) |
| Upstash Redis | 256 MB, 100K req | $40/mo (1 GB, unlimited) |
| Render Web Service | 750 hrs | $7/mo (Starter) |
| Cloudflare Pages | Unlimited | Free |
| Backblaze B2 | 10 GB | $5/mo (1 TB) |
| Razorpay | Transaction fees | ~2% + GST |
| Twilio | Pay per use | ~$10/mo (OTP) |
| **Total** | **$0** | **~$81/mo** |

---

## Deployment Commands Summary

```bash
# 1. Build all packages
pnpm install --frozen-lockfile
pnpm build

# 2. Run migrations on Neon
DATABASE_URL="postgresql://..." pnpm db:migrate

# 3. Deploy API to Render (via Git push or Render CLI)
git push origin main

# 4. Deploy Next.js apps to Cloudflare Pages
npx wrangler pages deploy apps/customer-web/.next --project-name philpzo-customer-web
npx wrangler pages deploy apps/vendor-portal/.next --project-name philpzo-vendor-portal
npx wrangler pages deploy apps/admin-console/.next --project-name philpzo-admin-console
npx wrangler pages deploy apps/operations-portal/.next --project-name philpzo-operations-portal

# 5. Configure DNS in Cloudflare
# (Manual or via API)

# 6. Verify all URLs
curl https://api.philpzo.com/api/v1/health
curl https://philpzo.com
curl https://vendor.philpzo.com
curl https://admin.philpzo.com
curl https://ops.philpzo.com
```
