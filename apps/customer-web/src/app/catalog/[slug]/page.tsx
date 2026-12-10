import React from 'react';
import { BrandShell, StatePanel, StatusBadge } from '@philpzo/ui-web';
import { PHILPZO_COLORS } from '@philpzo/design-tokens';
import {
  ProductDetailClient,
  type ProductMediaView,
  type ProductOfferView,
  type ProductVariantView,
} from './ProductDetailClient';

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000/api/v1';

interface ProductDetailResponse {
  id: string;
  slug: string;
  name: string;
  description: string;
  attributes: Record<string, unknown>;
  isDemo: boolean;
  demoLabel: string | null;
  category: { id: string; slug: string; name: string };
  brand: {
    id: string;
    slug: string;
    name: string;
    description: string | null;
    isDemo: boolean;
    demoDisclaimer: string | null;
  };
  variants: ProductVariantView[];
  offersByVariantId?: Record<string, ProductOfferView[]>;
  media: ProductMediaView[];
}

export default async function ProductDetailPage(props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params;
  let product: ProductDetailResponse | null = null;
  let notFound = false;

  try {
    const res = await fetch(`${API_BASE}/products/${encodeURIComponent(slug)}`, {
      cache: 'no-store',
    });
    if (res.status === 404) {
      notFound = true;
    } else if (res.ok) {
      const json = (await res.json()) as { data?: ProductDetailResponse };
      product = json.data ?? null;
    }
  } catch {
    product = null;
  }

  return (
    <BrandShell
      portalTitle="Product Detail"
      realmLabel="customer"
      navLinks={[
        { href: '/', label: 'Home' },
        { href: '/catalog', label: 'Browse Catalog' },
        { href: '/login', label: 'Sign In' },
      ]}
    >
      {notFound ? (
        <StatePanel
          state="empty"
          title="Product Not Found"
          description="This product is unavailable or has not been approved for public viewing."
          actionHref="/catalog"
          actionLabel="Back to Catalog"
        />
      ) : !product ? (
        <StatePanel
          state="error"
          title="Unable to Load Product"
          description="Catalog service could not be reached."
          actionHref="/catalog"
          actionLabel="Back to Catalog"
        />
      ) : (
        <div style={{ display: 'grid', gap: '1.5rem' }}>
          <div
            style={{
              backgroundColor: PHILPZO_COLORS.white,
              border: `1px solid ${PHILPZO_COLORS.borderWarm}`,
              borderRadius: '0.75rem',
              padding: '1.5rem',
              display: 'grid',
              gap: '0.75rem',
            }}
          >
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              {product.isDemo ? (
                <StatusBadge tone="warning">{product.demoLabel ?? 'DEMO PRODUCT'}</StatusBadge>
              ) : null}
              <StatusBadge tone="brand">{product.category.name}</StatusBadge>
              <StatusBadge tone="neutral">{product.brand.name}</StatusBadge>
            </div>
            <h1
              style={{
                margin: 0,
                fontFamily: 'var(--font-display, Georgia, serif)',
                fontSize: '1.9rem',
              }}
            >
              {product.name}
            </h1>
            <p style={{ margin: 0, color: PHILPZO_COLORS.charcoalMuted }}>{product.description}</p>
            {product.brand.demoDisclaimer ? (
              <p style={{ margin: 0, fontSize: '0.82rem', color: PHILPZO_COLORS.warning }}>
                {product.brand.demoDisclaimer}
              </p>
            ) : null}
            <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
              {Object.entries(product.attributes).map(([k, v]) => (
                <StatusBadge key={k} tone="neutral">
                  {k}: {String(v)}
                </StatusBadge>
              ))}
            </div>
          </div>

          <ProductDetailClient
            variants={product.variants}
            media={product.media}
            offersByVariantId={product.offersByVariantId ?? {}}
          />
        </div>
      )}
    </BrandShell>
  );
}
