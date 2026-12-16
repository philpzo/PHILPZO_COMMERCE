# PHILPZO Commerce - Manual Vercel Deployment Guide

## Quick Summary

Deploy **4 Next.js apps** as a **single unified application** under **ONE Vercel URL** using **Vercel Multi-Zone with rewrites**.

```
https://your-app.vercel.app/
├── /                    → Customer Storefront (primary zone)
├── /vendor/*           → Vendor Portal (rewrite)
├── /admin/*            → Admin Console (rewrite)
└── /operations/*       → Operations Portal (rewrite)
```

---

## What's Already Configured ✅

### 1. Sub-applications (with `basePath` & `assetPrefix`)
| App | Path | `basePath` | `assetPrefix` |
|-----|------|------------|---------------|
| Vendor Portal | `/vendor/*` | `/vendor` | `/vendor/` |
| Admin Console | `/admin/*` | `/admin` | `/admin/` |
| Operations Portal | `/operations/*` | `/operations` | `/operations/` |

### 2. Primary Zone (Customer Storefront)
- `vercel.json` with rewrites to sub-applications
- No `basePath` (serves at root `/`)

### 3. All Apps Configured
- `output: 'export'` for static export
- `images: { unoptimized: true }`
- Security headers configured
- `basePath` & `assetPrefix` on sub-apps

---

## Deployment Steps (Manual - You Do This)

### Step 1: Push to GitHub (if not already)
```bash
# From project root
git add .
git commit -m "Configure Vercel Multi-Zone: basePath, rewrites, basePath for sub-apps"
git push origin main
```

### Step 2: Deploy 4 Separate Vercel Projects

You'll create **4 separate Vercel projects** from the **same GitHub repo** with different **Root Directories**.

---

### Project 1: Customer Storefront (Primary Zone)
**Vercel Dashboard → Add New → Project**

| Setting | Value |
|---------|-------|
| **Project Name** | `philpzo-commerce` (this becomes your primary URL) |
| **Framework Preset** | Next.js |
| **Root Directory** | `apps/customer-web` |
| **Build Command** | `npm run build` |
| **Output Directory** | `out` |
| **Install Command** | `pnpm install` (or `npm install`) |
| **Node.js Version** | 22.x |

**Environment Variables (Production):**
```
NEXT_PUBLIC_API_BASE_URL = https://api.philpzo.com/api/v1
NEXT_PUBLIC_APP_ENV = production
NODE_ENV = production
```

**After Deploy → Note the URL:** `https://philpzo-commerce.vercel.app` (this is your primary URL)

---

### Project 2: Vendor Portal
**Add New Project → Same Repo**

| Setting | Value |
|---------|-------|
| **Project Name** | `philpzo-vendor-portal` |
| **Root Directory** | `apps/vendor-portal` |
| **Build Command** | `npm run build` |
| **Output Directory** | `out` |
| **Install Command** | `pnpm install` |

**Environment Variables:**
```
NEXT_PUBLIC_API_BASE_URL = https://api.philpzo.com/api/v1
NEXT_PUBLIC_APP_ENV = production
NODE_ENV = production
```

**After Deploy → Note URL:** `https://philpzo-vendor-portal.vercel.app`

---

### Project 3: Admin Console
| Setting | Value |
|---------|-------|
| **Project Name** | `philpzo-admin-console` |
| **Root Directory** | `apps/admin-console` |
| **Build Command** | `npm run build` |
| **Output Directory** | `out` |

**Environment Variables:**
```
NEXT_PUBLIC_API_BASE_URL = https://api.philpzo.com/api/v1
NEXT_PUBLIC_APP_ENV = production
NODE_ENV = production
```

**Note URL:** `https://philpzo-admin-console.vercel.app`

---

### Project 4: Operations Portal
| Setting | Value |
|---------|-------|
| **Project Name** | `philpzo-operations-portal` |
| **Root Directory** | `apps/operations-portal` |
| **Build Command** | `npm run build` |
| **Output Directory** | `out` |

**Environment Variables:**
```
NEXT_PUBLIC_API_BASE_URL = https://api.philpzo.com/api/v1
NEXT_PUBLIC_APP_ENV = production
NODE_ENV = production
```

**Note URL:** `https://philpzo-operations-portal.vercel.app`

---

## Step 3: Update Rewrites with Actual URLs

After all 4 projects deploy, you'll have 3 sub-app URLs. Update `apps/customer-web/vercel.json`:

```json
{
  "rewrites": [
    {
      "source": "/vendor/:path*",
      "destination": "https://ACTUAL-VENDOR-URL.vercel.app/:path*"
    },
    {
      "source": "/admin/:path*",
      "destination": "https://ACTUAL-ADMIN-URL.vercel.app/:path*"
    },
    {
      "source": "/operations/:path*",
      "destination": "https://ACTUAL-OPERATIONS-URL.vercel.app/:path*"
    }
  ]
}
```

**Replace:**
- `https://philpzo-vendor-portal.vercel.app` → Your actual Vendor Portal URL
- `https://philpzo-admin-console.vercel.app` → Your actual Admin Console URL
- `https://philpzo-operations-portal.vercel.app` → Your actual Operations Portal URL

Then push and Vercel will auto-redeploy the primary zone.

---

## Step 5: Verify All Routes

After all deployments complete, test these URLs on your primary domain (`https://philpzo-commerce.vercel.app`):

| Route | Expected Result |
|-------|----------------|
| `/` | Customer Storefront homepage |
| `/vendor` | Vendor Portal dashboard |
| `/vendor/offers` | Vendor offers page |
| `/vendor/offers/123` | Nested route works |
| `/admin` | Admin Console dashboard |
| `/admin/vendors` | Admin vendors page |
| `/admin/catalog` | Admin catalog page |
| `/operations` | Operations Portal dashboard |
| `/operations/location` | Operations location page |
| `/operations/workspace` | Operations workspace |

**Test each:**
- [ ] Page loads
- [ ] Direct URL access (type URL, press Enter)
- [ ] Page refresh on nested routes (F5)
- [ ] Images, CSS, JS load
- [ ] Navigation within each app works
- [ ] Browser console: no errors

---

## Environment Variables Summary

### All 4 Projects (same values):
```
NEXT_PUBLIC_API_BASE_URL = https://api.philpzo.com/api/v1
NEXT_PUBLIC_APP_ENV = production
NODE_ENV = production
```

---

## Build Verification (Run Locally First)

```bash
# From project root
cd apps/customer-web && npm run build
cd ../vendor-portal && npm run build
cd ../admin-console && npm run build
cd ../operations-portal && npm run build
```

Each should generate an `out/` directory with static files.

---

## What You Need To Do in Vercel Dashboard

1. **Create 4 projects** (one per app) from the same GitHub repo
2. **Set Root Directory** correctly for each
3. **Add Environment Variables** to each project
4. **Deploy all 4**
5. **Update `vercel.json`** with actual sub-app URLs
5. **Push** to trigger primary zone redeploy
6. **Test all routes**

---

## Troubleshooting

| Issue | Fix |
|-------|-----|
| Assets 404 on sub-apps | Ensure `basePath` & `assetPrefix` match exactly; rebuild sub-apps |
| Rewrites 404 | Check `vercel.json` destination URLs match actual deployed URLs exactly |
| Nested routes 404 on refresh | Ensure `output: 'export'` on all apps; Vercel handles SPA routing |
| Assets not loading | Verify `assetPrefix` matches `basePath` exactly with trailing slash |

---

## Cost
- **Vercel Hobby Plan**: Free (includes all 4 projects + rewrites)
- No domain purchase needed (uses `*.vercel.app`)

---

## Final Result

**One URL:** `https://philpzo-commerce.vercel.app`

Serves all 4 applications:
- `/` → Customer Storefront
- `/vendor/*` → Vendor Portal
- `/admin/*` → Admin Console
- `/operations/*` → Operations Portal

All demo-only, no backend required, fully functional UI.
