import React from 'react';
import Link from 'next/link';
import { StatePanel, StatusBadge } from '@philpzo/ui-web';
import { PHILPZO_COLORS } from '@philpzo/design-tokens';
import { StorefrontChrome } from '../../../components/StorefrontChrome';
import { INTERNAL_ATTRIBUTE_KEYS } from '../../../lib/catalog-types';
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

  const visibleSpecs = product
    ? Object.entries(product.attributes).filter(([k]) => !INTERNAL_ATTRIBUTE_KEYS.has(k))
    : [];

  return (
    <StorefrontChrome>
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
        <div style={{ display: 'grid', gap: '1.35rem' }}>
          <nav aria-label="Breadcrumb" style={{ fontSize: '0.82rem', color: 'var(--ink-muted)', display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
            <Link href="/" style={{ textDecoration: 'none', color: PHILPZO_COLORS.burgundy, fontWeight: 600 }}>
              Home
            </Link>
            <span>/</span>
            <Link
              href={`/catalog?category=${encodeURIComponent(product.category.slug)}`}
              style={{ textDecoration: 'none', color: PHILPZO_COLORS.burgundy, fontWeight: 600 }}
            >
              {product.category.name}
            </Link>
            <span>/</span>
            <span>{product.name}</span>
          </nav>

          <div
            style={{
              backgroundColor: PHILPZO_COLORS.white,
              border: `1px solid ${PHILPZO_COLORS.borderWarm}`,
              borderRadius: '0.9rem',
              padding: '1.35rem',
              display: 'grid',
              gap: '0.65rem',
            }}
          >
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <StatusBadge tone="brand">{product.category.name}</StatusBadge>
              <StatusBadge tone="neutral">{product.brand.name}</StatusBadge>
              {product.isDemo ? (
                <StatusBadge tone="warning">{product.demoLabel ?? 'SAMPLE FIXTURE'}</StatusBadge>
              ) : null}
            </div>
            <h1
              style={{
                margin: 0,
                fontFamily: 'var(--font-display, Georgia, serif)',
                fontSize: 'clamp(1.5rem, 2.5vw, 2rem)',
              }}
            >
              {product.name}
            </h1>
            <p style={{ margin: 0, color: PHILPZO_COLORS.charcoalMuted, maxWidth: '75ch', lineHeight: 1.55 }}>
              {product.description}
            </p>
            {visibleSpecs.length > 0 ? (
              <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', marginTop: '0.2rem' }}>
                {visibleSpecs.map(([k, v]) => (
                  <StatusBadge key={k} tone="neutral">
                    {k}: {String(v)}
                  </StatusBadge>
                ))}
              </div>
            ) : null}
          </div>

          <ProductDetailClient
            productId={product.id}
            productSlug={product.slug}
            productName={product.name}
            brandName={product.brand.name}
            categorySlug={product.category.slug}
            productAttributes={product.attributes}
            variants={product.variants}
            media={product.media}
            offersByVariantId={product.offersByVariantId ?? {}}
          />
        </div>
      )}
    </StorefrontChrome>
  );
}
