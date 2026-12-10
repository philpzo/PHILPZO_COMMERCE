import React from 'react';
import { BrandShell, Button, StatePanel, StatusBadge } from '@philpzo/ui-web';
import { PHILPZO_COLORS } from '@philpzo/design-tokens';

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000/api/v1';

interface CategoryItem {
  id: string;
  slug: string;
  name: string;
}

interface BrandItem {
  id: string;
  slug: string;
  name: string;
}

interface ProductItem {
  id: string;
  slug: string;
  name: string;
  description: string;
  isDemo: boolean;
  demoLabel: string | null;
  category: { id: string; slug: string; name: string };
  brand: { id: string; slug: string; name: string; isDemo: boolean };
  variantCount: number;
  primaryMedia: { id: string; altText: string } | null;
}

export default async function CatalogListingPage(props: {
  searchParams: Promise<{
    q?: string;
    category?: string;
    brand?: string;
    sort?: string;
    page?: string;
  }>;
}) {
  const sp = await props.searchParams;
  const q = sp.q?.trim() ?? '';
  const category = sp.category?.trim() ?? '';
  const brand = sp.brand?.trim() ?? '';
  const sort = sp.sort?.trim() || 'newest';
  const page = Math.max(1, Number(sp.page ?? '1') || 1);

  let categories: CategoryItem[] = [];
  let brands: BrandItem[] = [];
  let products: ProductItem[] = [];
  let pagination = { page: 1, limit: 12, total: 0, totalPages: 0 };
  let searchBackend = 'postgres_fallback';
  let errorMsg: string | null = null;

  try {
    const qs = new URLSearchParams();
    if (q) qs.set('q', q);
    if (category) qs.set('category', category);
    if (brand) qs.set('brand', brand);
    qs.set('sort', sort);
    qs.set('page', String(page));
    qs.set('limit', '12');

    const [catRes, brandRes, prodRes] = await Promise.all([
      fetch(`${API_BASE}/categories`, { cache: 'no-store' }),
      fetch(`${API_BASE}/brands`, { cache: 'no-store' }),
      fetch(`${API_BASE}/products?${qs.toString()}`, { cache: 'no-store' }),
    ]);

    if (!catRes.ok || !brandRes.ok || !prodRes.ok) {
      errorMsg = 'Failed to retrieve catalog listings from API.';
    } else {
      const catJson = (await catRes.json()) as { data?: { flat?: CategoryItem[] } };
      const brandJson = (await brandRes.json()) as { data?: { items?: BrandItem[] } };
      const prodJson = (await prodRes.json()) as {
        data?: {
          items?: ProductItem[];
          pagination?: typeof pagination;
          searchBackend?: string;
        };
      };
      categories = catJson.data?.flat ?? [];
      brands = brandJson.data?.items ?? [];
      products = prodJson.data?.items ?? [];
      pagination = prodJson.data?.pagination ?? pagination;
      searchBackend = prodJson.data?.searchBackend ?? 'postgres_fallback';
    }
  } catch {
    errorMsg = 'Catalog service is unreachable.';
  }

  const buildPageHref = (nextPage: number) => {
    const p = new URLSearchParams();
    if (q) p.set('q', q);
    if (category) p.set('category', category);
    if (brand) p.set('brand', brand);
    if (sort) p.set('sort', sort);
    p.set('page', String(nextPage));
    return `/catalog?${p.toString()}`;
  };

  return (
    <BrandShell
      portalTitle="Catalog"
      realmLabel="customer"
      subtitle="Approved master products only · DEMO catalog clearly labelled"
      navLinks={[
        { href: '/', label: 'Home' },
        { href: '/catalog', label: 'Browse Catalog' },
        { href: '/login', label: 'Sign In' },
        { href: '/account', label: 'My Account' },
      ]}
    >
      <div style={{ display: 'grid', gap: '1.5rem' }}>
        <form
          method="GET"
          action="/catalog"
          style={{
            backgroundColor: PHILPZO_COLORS.white,
            border: `1px solid ${PHILPZO_COLORS.borderWarm}`,
            borderRadius: '0.75rem',
            padding: '1.25rem',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
            gap: '0.85rem',
            alignItems: 'end',
          }}
        >
          <label style={{ display: 'grid', gap: '0.3rem', fontSize: '0.85rem' }}>
            <span>Search</span>
            <input
              type="search"
              name="q"
              defaultValue={q}
              placeholder="Search products, brands..."
              style={{ padding: '0.55rem', borderRadius: '0.4rem', border: '1px solid #C9BDA8' }}
            />
          </label>

          <label style={{ display: 'grid', gap: '0.3rem', fontSize: '0.85rem' }}>
            <span>Category</span>
            <select
              name="category"
              defaultValue={category}
              style={{ padding: '0.55rem', borderRadius: '0.4rem', border: '1px solid #C9BDA8' }}
            >
              <option value="">All Categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.slug}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>

          <label style={{ display: 'grid', gap: '0.3rem', fontSize: '0.85rem' }}>
            <span>Brand</span>
            <select
              name="brand"
              defaultValue={brand}
              style={{ padding: '0.55rem', borderRadius: '0.4rem', border: '1px solid #C9BDA8' }}
            >
              <option value="">All Brands</option>
              {brands.map((b) => (
                <option key={b.id} value={b.slug}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>

          <label style={{ display: 'grid', gap: '0.3rem', fontSize: '0.85rem' }}>
            <span>Sort</span>
            <select
              name="sort"
              defaultValue={sort}
              style={{ padding: '0.55rem', borderRadius: '0.4rem', border: '1px solid #C9BDA8' }}
            >
              <option value="newest">Newest</option>
              <option value="name_asc">Name (A–Z)</option>
              <option value="name_desc">Name (Z–A)</option>
            </select>
          </label>

          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <Button type="submit">Apply Filters</Button>
            <Button asChild variant="ghost">
              <a href="/catalog" style={{ textDecoration: 'none' }}>
                Reset
              </a>
            </Button>
          </div>
        </form>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.5rem',
          }}
        >
          <span style={{ fontSize: '0.9rem', color: PHILPZO_COLORS.charcoalMuted }}>
            Showing {products.length} of {pagination.total} approved product
            {pagination.total === 1 ? '' : 's'}
          </span>
          <StatusBadge tone="neutral">SEARCH: {searchBackend.toUpperCase()}</StatusBadge>
        </div>

        {errorMsg ? (
          <StatePanel state="error" title="Catalog Load Error" description={errorMsg} />
        ) : products.length === 0 ? (
          <StatePanel
            state="empty"
            title="No Matching Approved Products"
            description="Try clearing search keywords or category/brand filters. Draft, pending, and rejected products are never displayed publicly."
            actionHref="/catalog"
            actionLabel="View All Products"
          />
        ) : (
          <>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
                gap: '1rem',
              }}
            >
              {products.map((prod) => (
                <a
                  key={prod.id}
                  href={`/catalog/${encodeURIComponent(prod.slug)}`}
                  style={{
                    backgroundColor: PHILPZO_COLORS.white,
                    border: `1px solid ${PHILPZO_COLORS.borderWarm}`,
                    borderRadius: '0.75rem',
                    overflow: 'hidden',
                    textDecoration: 'none',
                    color: 'inherit',
                    display: 'grid',
                  }}
                >
                  <div
                    style={{
                      height: '160px',
                      backgroundColor: PHILPZO_COLORS.ivoryLight,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {prod.primaryMedia ? (
                      <img
                        src={`/api/media/${prod.primaryMedia.id}`}
                        alt={prod.primaryMedia.altText}
                        style={{ width: '96px', height: '96px', objectFit: 'contain' }}
                      />
                    ) : (
                      <span style={{ fontSize: '0.8rem', color: PHILPZO_COLORS.charcoalMuted }}>
                        No approved image
                      </span>
                    )}
                  </div>
                  <div style={{ padding: '1rem', display: 'grid', gap: '0.45rem' }}>
                    <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                      {prod.isDemo ? <StatusBadge tone="warning">DEMO</StatusBadge> : null}
                      <StatusBadge tone="neutral">{prod.category.name}</StatusBadge>
                    </div>
                    <strong style={{ fontSize: '1rem' }}>{prod.name}</strong>
                    <span style={{ fontSize: '0.82rem', color: PHILPZO_COLORS.charcoalMuted }}>
                      {prod.brand.name} · {prod.variantCount} variant
                      {prod.variantCount === 1 ? '' : 's'}
                    </span>
                  </div>
                </a>
              ))}
            </div>

            {pagination.totalPages > 1 ? (
              <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
                {page > 1 ? (
                  <Button asChild variant="secondary">
                    <a href={buildPageHref(page - 1)} style={{ textDecoration: 'none' }}>
                      Previous
                    </a>
                  </Button>
                ) : null}
                <span style={{ fontSize: '0.9rem' }}>
                  Page {pagination.page} of {pagination.totalPages}
                </span>
                {page < pagination.totalPages ? (
                  <Button asChild variant="secondary">
                    <a href={buildPageHref(page + 1)} style={{ textDecoration: 'none' }}>
                      Next
                    </a>
                  </Button>
                ) : null}
              </div>
            ) : null}
          </>
        )}
      </div>
    </BrandShell>
  );
}
