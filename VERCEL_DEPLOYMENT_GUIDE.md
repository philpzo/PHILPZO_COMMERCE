# PHILPZO Commerce - Vercel Multi-Zone Deployment Guide

## Overview
Deploy 4 Next.js applications as a unified application under a single Vercel URL using Vercel's Multi-Zone feature with rewrites.

## Architecture: Vercel Multi-Zone with Rewrites

```
https://philpzo-commerce.vercel.app/
├── /                    → Customer Storefront (primary zone)
├── /vendor/*           → Vendor Portal (rewrite to vendor zone)
├── /admin/*            → Admin Console (rewrite to admin zone)
└── /operations/*       → Operations Portal (rewrite to operations zone)
```

## Prerequisites
- Vercel account with GitHub integration
- GitHub repository: `philpzo/philpzo-commerce`
- 4 Next.js apps already configured with `output: 'export'`

## Step 1: Verify Local Builds

First, ensure all 4 apps build successfully locally:

```bash
# From project root
cd apps/customer-web && npm run build
cd ../vendor-portal && npm run build
cd ../admin-console && npm run build
cd ../operations-portal && npm run build
```

**Expected**: Each app generates an `out/` directory with static files.

## Step 2: Deploy 4 Separate Vercel Projects

Deploy each app as a separate Vercel project. You'll need the production URLs for each.

### 2.1 Customer Storefront (Primary Zone)
1. **Vercel Dashboard** → Add New → Project
2. **Import Git Repository**: `philpzo/philpzo-commerce`
3. **Configure**:
   - **Framework Preset**: Next.js
   - **Root Directory**: `apps/customer-web`
   - **Build Command**: `npm run build`
   - **Output Directory**: `out`
   - **Install Command**: `pnpm install` (or `npm install`)
4. **Environment Variables** (Production):
   ```
   NEXT_PUBLIC_API_BASE_URL = https://api.philpzo.com/api/v1
   NEXT_PUBLIC_APP_ENV = production
   NODE_ENV = production
   ```
5. **Deploy** → Note the production URL (e.g., `https://philpzo-customer-web.vercel.app`)

### 2.2 Vendor Portal
1. **Add New Project** → Same repo
2. **Root Directory**: `apps/vendor-portal`
3. **Build Command**: `npm run build`
4. **Output Directory**: `out`
5. **Environment Variables**:
   ```
   NEXT_PUBLIC_API_BASE_URL = https://api.philpzo.com/api/v1
   NEXT_PUBLIC_APP_ENV = production
   NODE_ENV = production
   ```
5. **Deploy** → Note URL (e.g., `https://philpzo-vendor-portal.vercel.app`)

### 2.3 Admin Console
1. **Root Directory**: `apps/admin-console`
5. **Deploy** → Note URL (e.g., `https://philpzo-admin-console.vercel.app`)

### 2.4 Operations Portal
1. **Root Directory**: `apps/operations-portal`
5. **Deploy** → Note URL (e.g., `https://philpzo-operations-portal.vercel.app`)

## Step 3: Configure Primary Zone with Rewrites

The **Customer Storefront** will be the primary zone. We'll configure rewrites in its `vercel.json` to route sub-paths to other zones.

### 3.1 Create `vercel.json` in Customer Storefront

Create `/apps/customer-web/vercel.json`:

```json
{
  "rewrites": [
    {
      "source": "/vendor/:path*",
      "destination": "https://philpzo-vendor-portal.vercel.app/:path*"
    },
    {
      "source": "/admin/:path*",
      "destination": "https://philpzo-admin-console.vercel.app/:path*"
    },
    {
      "source": "/operations/:path*",
      "destination": "https://philpzo-operations-portal.vercel.app/:path*"
    }
  ]
}
```

**Replace the destination URLs** with your actual Vercel deployment URLs from Step 2.

### 3.2 Add `basePath` to Sub-Applications

Each sub-application needs `basePath` configured in their `next.config.ts`:

#### Vendor Portal (`apps/vendor-portal/next.config.ts`)
```typescript
const nextConfig: NextConfig = {
  // ... existing config
  basePath: '/vendor',
  assetPrefix: '/vendor/',
  output: 'export',
  images: { unoptimized: true },
  // ... rest of config
};
```

#### Admin Console (`apps/admin-console/next.config.ts`)
```typescript
const nextConfig: NextConfig = {
  // ... existing config
  basePath: '/admin',
  assetPrefix: '/admin/',
  output: 'export',
  images: { unoptimized: true },
};
```

#### Operations Portal (`apps/operations-portal/next.config.ts`)
```typescript
const nextConfig: NextConfig = {
  // ... existing config
  basePath: '/operations',
  assetPrefix: '/operations/',
  output: 'export',
  images: { unoptimized: true },
};
```

**Note**: After adding `basePath`, you'll need to rebuild and redeploy the sub-applications.

## Step 4: Rebuild and Redeploy Sub-Applications

After adding `basePath` and `assetPrefix`:

```bash
cd apps/vendor-portal && npm run build
cd ../admin-console && npm run build
cd ../operations-portal && npm run build
```

Then trigger redeployments on Vercel for the 3 sub-applications (Vendor, Admin, Operations).

## Step 5: Redeploy Primary Zone

After sub-applications are redeployed with correct `basePath`:

1. Add `vercel.json` to `apps/customer-web/`
2. Commit and push (or trigger redeploy in Vercel dashboard)
2. Vercel will automatically pick up the rewrites

## Step 5: Environment Variables (All Projects)

### Primary (Customer Storefront)
```
NEXT_PUBLIC_API_BASE_URL = https://api.philpzo.com/api/v1
NEXT_PUBLIC_APP_ENV = production
NODE_ENV = production
```

### Vendor Portal
```
NEXT_PUBLIC_API_BASE_URL = https://api.philpzo.com/api/v1
NEXT_PUBLIC_APP_ENV = production
NODE_ENV = production
```

### Admin Console
```
NEXT_PUBLIC_API_BASE_URL = https://api.philpzo.com/api/v1
NEXT_PUBLIC_APP_ENV = production
NODE_ENV = production
```

### Operations Portal
```
NEXT_PUBLIC_API_BASE_URL = https://api.philpzo.com/api/v1
NEXT_PUBLIC_APP_ENV = production
NODE_ENV = production
```

## Step 6: Verification Checklist

After all deployments:

### Primary Zone (Customer Storefront)
- [ ] `https://philpzo-commerce.vercel.app/` loads customer storefront
- [ ] Navigation works
- [ ] Images, CSS, JS load correctly

### Vendor Portal (via rewrite)
- [ ] `https://philpzo-commerce.vercel.app/vendor` loads vendor portal
- [ ] `https://philpzo-commerce.vercel.app/vendor/offers` works
- [ ] Nested routes work: `/vendor/offers/123`
- [ ] Direct URL access works (refresh on nested routes)
- [ ] Assets (CSS, JS, images) load correctly
- [ ] Navigation within vendor portal works

### Admin Console (via rewrite)
- [ ] `https://philpzo-commerce.vercel.app/admin` loads admin console
- [ ] Nested routes work: `/admin/vendors`, `/admin/catalog`
- [ ] Direct URL access and refresh works

### Operations Portal (via rewrite)
- [ ] `https://philpzo-commerce.vercel.app/operations` loads operations portal
- [ ] Nested routes work: `/operations/location`, `/operations/workspace`
- [ ] Direct URL access and refresh works

## Step 7: Custom Domain (Optional)

After verification, add custom domain in Vercel:
1. Vercel Dashboard → Project (Customer Storefront) → Settings → Domains
2. Add `philpzo.com` (or your domain)
3. Configure DNS as instructed by Vercel
4. All rewrites will work under the custom domain automatically

## Production URLs Summary

After deployment, you'll have:

| Route | Served By |
|-------|-----------|
| `https://philpzo-commerce.vercel.app/` | Customer Storefront (primary) |
| `https://philpzo-commerce.vercel.app/vendor/*` | Vendor Portal (rewrite) |
| `https://philpzo-commerce.vercel.app/admin/*` | Admin Console (rewrite) |
| `https://philpzo-commerce.vercel.app/operations/*` | Operations Portal (rewrite) |

## Rollback Plan

If issues arise:
1. Vercel Dashboard → Deployments → Rollback to previous deployment
2. Or revert `vercel.json` and `basePath` changes, redeploy

## Troubleshooting

### Assets not loading on sub-applications
- Ensure `basePath` and `assetPrefix` are correctly set
- Rebuild and redeploy sub-applications after config changes

### Rewrites not working
- Verify `vercel.json` is in the primary zone (customer-web)
- Check Vercel deployment logs for rewrite errors
- Ensure destination URLs are correct (use actual Vercel URLs)

### Nested routes 404 on refresh
- Ensure `output: 'export'` is set on all apps
- Vercel handles SPA routing for static exports automatically

## Demo Mode Notes

All apps are configured for demo mode:
- No real backend required (uses localStorage/mock data)
- `NEXT_PUBLIC_API_BASE_URL` points to demo API (or can be mocked)
- Authentication flows work in demo mode
- No real payments, orders, or transactions

## Cost
- Vercel Hobby plan: Free for personal projects
- 4 projects = still free on Hobby plan
- No additional cost for rewrites

## Next Steps After Deployment

1. Test all 4 routes thoroughly
2. Verify mobile responsiveness
2. Check browser console for errors
3. Set up custom domain (optional)
4. Configure analytics (optional)
5. Set up monitoring (optional)
