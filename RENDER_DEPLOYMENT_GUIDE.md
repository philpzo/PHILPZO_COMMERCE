# PHILPZO Commerce - Render Static Sites Deployment Guide

## Overview
Deploy 4 Next.js frontend applications as static sites on Render.

## Prerequisites
- Render account (https://dashboard.render.com)
- GitHub repository connected to Render
- Builds already exist in `.next` directories

## Apps to Deploy

| App | Directory | Port (local) | Render Service Name |
|-----|-----------|--------------|---------------------|
| Customer Storefront | `apps/customer-web` | 3000 | `philpzo-customer-web` |
| Vendor Portal | `apps/vendor-portal` | 3001 | `philpzo-vendor-portal` |
| Admin Console | `apps/admin-console` | 3002 | `philpzo-admin-console` |
| Operations Portal | `apps/operations-portal` | 3003 | `philpzo-operations-portal` |

## Build Configuration

### All Apps - Next.js Config (already applied)
All 4 apps have `output: 'export'` and `images: { unoptimized: true }` in `next.config.ts`

### Build Commands
```bash
# For each app:
cd apps/<app-name>
npm install
npm run build
```

### Output Directory
- Static files generated in: `apps/<app-name>/.next/` (for static export, Next.js outputs to `out/` directory)

## Environment Variables (Per App)

### Customer Storefront (`philpzo-customer-web`)
```
NEXT_PUBLIC_API_BASE_URL=https://api.philpzo.com/api/v1
NEXT_PUBLIC_APP_ENV=production
NODE_ENV=production
```

### Vendor Portal (`philpzo-vendor-portal`)
```
NEXT_PUBLIC_API_BASE_URL=https://api.philpzo.com/api/v1
NEXT_PUBLIC_APP_ENV=production
NODE_ENV=production
```

### Admin Console (`philpzo-admin-console`)
```
NEXT_PUBLIC_API_BASE_URL=https://api.philpzo.com/api/v1
NEXT_PUBLIC_APP_ENV=production
NODE_ENV=production
```

### Operations Portal (`philpzo-operations-portal`)
```
NEXT_PUBLIC_API_BASE_URL=https://api.philpzo.com/api/v1
NEXT_PUBLIC_APP_ENV=production
NODE_ENV=production
```

## Render Static Site Configuration

### For Each App - Create New Static Site:

1. Go to Render Dashboard → New → Static Site
2. Connect GitHub repository: `philpzo/philpzo-commerce`
3. Configure each app:

#### Customer Storefront
- **Name**: `philpzo-customer-web`
- **Branch**: `main`
- **Root Directory**: `apps/customer-web`
- **Build Command**: `npm install && npm run build`
- **Publish Directory**: `out` (Next.js static export outputs to `out/`)
- **Auto-Deploy**: Yes

#### Vendor Portal
- **Name**: `philpzo-vendor-portal`
- **Root Directory**: `apps/vendor-portal`
- **Build Command**: `npm install && npm run build`
- **Publish Directory**: `out`

#### Admin Console
- **Name**: `philpzo-admin-console`
- **Root Directory**: `apps/admin-console`
- **Build Command**: `npm install && npm run build`
- **Publish Directory**: `out`

#### Operations Portal
- **Name**: `philpzo-operations-portal`
- **Root Directory**: `apps/operations-portal`
- **Build Command**: `npm install && npm run build`
- **Publish Directory**: `out`

## Environment Variables (Add in Render Dashboard)

For each static site, add these environment variables:

```
NEXT_PUBLIC_API_BASE_URL=https://api.philpzo.com/api/v1
NEXT_PUBLIC_APP_ENV=production
NODE_ENV=production
```

## Build Process Notes

### Next.js Static Export
All apps configured with:
```typescript
// next.config.ts
output: 'export',
images: { unoptimized: true },
```

This generates static files in `out/` directory after `npm run build`.

### Build Commands (run locally to verify)
```bash
# Install dependencies
pnpm install

# Build each app
cd apps/customer-web && npm run build
cd apps/vendor-portal && npm run build
cd apps/admin-console && npm run build
cd apps/operations-portal && npm run build
```

### Verify Build Output
Each app should generate an `out/` directory with static files:
```
apps/<app-name>/out/
├── index.html
├── _next/
│   ├── static/
│   └── ...
├── *.html (all routes)
└── ...
```

## Deployment Steps

1. **Push to GitHub** (if not already)
2. **Create 4 Static Sites** on Render using the configs above
3. **Wait for builds** to complete
4. **Verify deployments** by visiting the generated URLs

## Expected URLs After Deployment

| App | Render URL Pattern |
|-----|-------------------|
| Customer Storefront | `https://philpzo-customer-web.onrender.com` |
| Vendor Portal | `https://philpzo-vendor-portal.onrender.com` |
| Admin Console | `https://philpzo-admin-console.onrender.com` |
| Operations Portal | `https://philpzo-operations-portal.onrender.com` |

## Custom Domains (Optional)
After deployment, add custom domains in Render:
- `philpzo.com` → Customer Storefront
- `vendor.philpzo.com` → Vendor Portal
- `admin.philpzo.com` → Admin Console
- `ops.philpzo.com` → Operations Portal

## Verification Checklist

After deployment, verify each site:
- [ ] Homepage loads
- [ ] Navigation works
- [ ] Direct URL access works (refresh on nested routes)
- [ ] Images load correctly
- [ ] Responsive design works
- [ ] No console errors
- [ ] API calls work (will need backend deployed)

## Backend API Note
The frontend apps expect a backend at `https://api.philpzo.com/api/v1`. 
For full functionality, deploy the NestJS API (apps/api) to Render Web Service separately.

## Troubleshooting

### Build Fails
- Check Node.js version (22.x)
- Ensure all workspace dependencies install: `pnpm install`
- Check for TypeScript errors: `pnpm typecheck`

### Static Export Issues
- Ensure `output: 'export'` in next.config.ts
- Check for dynamic routes without `generateStaticParams`
- Verify `images: { unoptimized: true }` for external images

### Runtime Errors
- Check browser console for errors
- Verify environment variables are set correctly
- Check network tab for failed API calls
