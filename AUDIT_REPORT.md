# PHILPZO Commerce - Vercel Deployment Audit Report

## Executive Summary

**Status: NOT READY FOR DEPLOYMENT** - Critical issues found that prevent successful static export deployment.

---

## Critical Issues Found

### 1. ❌ API Routes Incompatible with `output: 'export'`
All four Next.js applications contain API routes (`/api/*`) that are **incompatible with `output: 'export'`**. Next.js static export does not support API routes - they must be moved to a separate backend (NestJS API in `apps/api`) or removed.

**Affected routes:**
- Customer Web: `/api/session/login`, `/api/session/logout`, `/api/session/register`, `/api/media/[assetId]`
- Vendor Portal: `/api/session/*`, `/api/vendor/*`
- Admin Console: `/api/session/*`, `/api/catalog/*`, `/api/offers/*`, `/api/vendors/*`
- Operations Portal: `/api/session/*`

### 2. ❌ Server Components with `fetch()` API Calls
Multiple pages use server-side `fetch()` calls to external APIs. For static export to work, these must either:
- Use fallback data when API is unreachable
- Be converted to client-side data fetching
- Have proper error boundaries with fallback data

### 3. ⚠️ `assetPrefix` Redundancy (FIXED)
Removed redundant `assetPrefix` from sub-applications. Next.js automatically sets `assetPrefix` to match `basePath` when `basePath` is set.

### 3. ⚠️ `experimental.swcWasm` Not Stable
Customer-web uses experimental `swcWasm: true` which is not recommended for production.

### 4. ⚠️ API Environment Variables Not Needed for Demo Mode
All apps have `NEXT_PUBLIC_API_BASE_URL` pointing to a backend API. Since the demo should work without a real backend, these should either be removed or have proper fallback data.

### 5. ⚠️ `NODE_ENV=production` Not Needed
Next.js automatically sets `NODE_ENV=production` during build.

---

## Required Fixes Before Deployment

### 1. Move API Routes to Backend (apps/api)
All `/api/*` routes must be moved to the NestJS backend in `apps/api`.

### 2. Add Fallback Data for Static Export
Pages that fetch from API need fallback data when API is unreachable.

### 3. Fix Next.js Configs
- Remove `experimental.swcWasm` from customer-web
- Remove redundant `assetPrefix` (already fixed)

### 5. Add Fallback Data to Pages
Pages that fetch from API need proper fallback data when API is unreachable.

---

## Vercel Deployment Settings

### Project 1: Customer Storefront (Primary Zone)
| Setting | Value |
|---------|-------|
| Project Name | `philpzo-commerce` |
| Framework Preset | Next.js |
| Root Directory | `apps/customer-web` |
| Build Command | `npm run build` |
| Output Directory | `out` |
| Install Command | `pnpm install` |
| Node.js Version | 22.x |

**Environment Variables (Production):**
```
NEXT_PUBLIC_APP_ENV = production
```

### Project 2: Vendor Portal
| Setting | Value |
|---------|-------|
| Project Name | `philpzo-vendor-portal` |
| Root Directory | `apps/vendor-portal` |
| Build Command | `npm run build` |
| Output Directory | `out` |

**Environment Variables:**
```
NEXT_PUBLIC_APP_ENV = production
```

### Project 3: Admin Console
| Setting | Value |
|---------|-------|
| Project Name | `philpzo-admin-console` |
| Root Directory | `apps/admin-console` |
| Output Directory | `out` |

**Environment Variables:**
```
NEXT_PUBLIC_APP_ENV = production
```

### Project 4: Operations Portal
| Setting | Value |
|---------|-------|
| Project Name | `philpzo-operations-portal` |
| Root Directory | `apps/operations-portal` |
| Output Directory | `out` |

**Environment Variables:**
```
NEXT_PUBLIC_APP_ENV = production
```

---

## Verification Checklist (Before Push)

- [ ] API routes moved to NestJS backend
- [ ] All pages have fallback data for static export
- [ ] `output: 'export'` works on all 4 apps
- [ ] `out/` directories generated successfully
- [ ] `basePath` and `assetPrefix` correctly set on sub-apps
- [ ] `vercel.json` rewrites configured correctly
- [ ] No `experimental.swcWasm` in production config
- [ ] No unnecessary `NODE_ENV` or API env vars
- [ ] Builds pass locally: `npm run build` on all 4 apps
- [ ] `out/` directories generated with static assets

---

## Free Tier Compatibility
✅ **Vercel Hobby Plan** - All 4 projects fit within free tier limits:
- 100GB bandwidth/month
- Unlimited personal projects
- 100 deployments/day
- Rewrites included

No paid upgrades required.
