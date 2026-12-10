import React from 'react';
import { BrandShell, Button, StatePanel, StatusBadge } from '@philpzo/ui-web';
import { PHILPZO_BRAND, PHILPZO_COLORS } from '@philpzo/design-tokens';

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000/api/v1';

interface CategoryNode {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  isDemo: boolean;
  children: CategoryNode[];
}

interface PublicProductSummary {
  id: string;
  slug: string;
  name: string;
  description: string;
  isDemo: boolean;
  demoLabel: string | null;
  category: { id: string; slug: string; name: string };
  brand: { id: string; slug: string; name: string; isDemo: boolean };
  variantCount: number;
  primaryMedia: { id: string; altText: string; url: string } | null;
}

export default async function CustomerHomePage() {
  let categories: CategoryNode[] = [];
  let products: PublicProductSummary[] = [];
  let apiError: string | null = null;

  try {
    const [catRes, prodRes] = await Promise.all([
      fetch(`${API_BASE}/categories`, { cache: 'no-store' }),
      fetch(`${API_BASE}/products?limit=6&sort=newest`, { cache: 'no-store' }),
    ]);

    if (!catRes.ok || !prodRes.ok) {
      apiError = 'Unable to load approved public catalog from API.';
    } else {
      const catJson = (await catRes.json()) as { data?: { items?: CategoryNode[] } };
      const prodJson = (await prodRes.json()) as { data?: { items?: PublicProductSummary[] } };
      categories = catJson.data?.items ?? [];
      products = prodJson.data?.items ?? [];
    }
  } catch {
    apiError = 'Catalog service is currently unreachable.';
  }

  return (
    <BrandShell
      portalTitle="Customer Storefront"
      realmLabel="customer"
      subtitle={`${PHILPZO_BRAND.tagline} · India-first hybrid marketplace & quick commerce`}
      navLinks={[
        { href: '/', label: 'Home' },
        { href: '/catalog', label: 'Browse Catalog' },
        { href: '/login', label: 'Sign In' },
        { href: '/register', label: 'Create Account' },
        { href: '/account', label: 'My Account' },
      ]}
    >
      <div style={{ display: 'grid', gap: '1.75rem' }}>
        <section
          style={{
            backgroundColor: PHILPZO_COLORS.white,
            border: `1px solid ${PHILPZO_COLORS.borderWarm}`,
            borderRadius: '0.85rem',
            padding: '1.5rem',
            display: 'grid',
            gap: '0.85rem',
          }}
        >
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <StatusBadge tone="brand">PHASE 3 CATALOG ACTIVE</StatusBadge>
            <StatusBadge tone="warning">DEMO CATALOG DATA ONLY</StatusBadge>
            <StatusBadge tone="neutral">CURRENCY: INR (₹)</StatusBadge>
          </div>
          <h1
            style={{
              margin: 0,
              fontFamily: 'var(--font-display, Georgia, serif)',
              fontSize: '2rem',
              color: PHILPZO_COLORS.charcoal,
            }}
          >
            Curated Master Catalog
          </h1>
          <p style={{ margin: 0, color: PHILPZO_COLORS.charcoalMuted, maxWidth: '68ch' }}>
            Approved master products and variants across Electronics, Fashion, and Home &amp;
            Kitchen. Seller offers, live inventory, cart, and checkout activate in Phases 4–8.
          </p>
          <div>
            <Button asChild>
              <a href="/catalog" style={{ textDecoration: 'none' }}>
                Explore Full Catalog
              </a>
            </Button>
          </div>
        </section>

        {apiError ? (
          <StatePanel
            state="error"
            title="Catalog Temporarily Unavailable"
            description={apiError}
          />
        ) : (
          <>
            <section style={{ display: 'grid', gap: '0.85rem' }}>
              <h2 style={{ margin: 0, fontSize: '1.15rem' }}>Shop by Category</h2>
              {categories.length === 0 ? (
                <StatePanel
                  state="empty"
                  title="No Categories Published"
                  description="Run database DEMO seed or create active categories via Admin Console."
                />
              ) : (
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
                    gap: '1rem',
                  }}
                >
                  {categories.map((cat) => (
                    <a
                      key={cat.id}
                      href={`/catalog?category=${encodeURIComponent(cat.slug)}`}
                      style={{
                        backgroundColor: PHILPZO_COLORS.white,
                        border: `1px solid ${PHILPZO_COLORS.borderWarm}`,
                        borderRadius: '0.75rem',
                        padding: '1.15rem',
                        textDecoration: 'none',
                        color: 'inherit',
                        display: 'grid',
                        gap: '0.45rem',
                      }}
                    >
                      <div
                        style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem' }}
                      >
                        <strong style={{ color: PHILPZO_COLORS.burgundy }}>{cat.name}</strong>
                        {cat.isDemo ? <StatusBadge tone="warning">DEMO</StatusBadge> : null}
                      </div>
                      <span style={{ fontSize: '0.85rem', color: PHILPZO_COLORS.charcoalMuted }}>
                        {cat.description ?? 'Browse approved master products'}
                      </span>
                      {cat.children.length > 0 ? (
                        <span
                          style={{
                            fontSize: '0.78rem',
                            color: PHILPZO_COLORS.antiqueGoldAccessible,
                          }}
                        >
                          Subcategories: {cat.children.map((c) => c.name).join(', ')}
                        </span>
                      ) : null}
                    </a>
                  ))}
                </div>
              )}
            </section>

            <section style={{ display: 'grid', gap: '0.85rem' }}>
              <h2 style={{ margin: 0, fontSize: '1.15rem' }}>Approved Catalog Highlights</h2>
              {products.length === 0 ? (
                <StatePanel
                  state="empty"
                  title="No Approved Products Yet"
                  description="Only moderator-approved, published products appear here. Seed DEMO data or approve pending submissions."
                />
              ) : (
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
                          height: '150px',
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
                        <strong style={{ fontSize: '1rem', color: PHILPZO_COLORS.charcoal }}>
                          {prod.name}
                        </strong>
                        <span style={{ fontSize: '0.82rem', color: PHILPZO_COLORS.charcoalMuted }}>
                          {prod.brand.name} · {prod.variantCount} variant
                          {prod.variantCount === 1 ? '' : 's'}
                        </span>
                      </div>
                    </a>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </BrandShell>
  );
}
