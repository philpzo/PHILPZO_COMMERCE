'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { StatePanel } from '@philpzo/ui-web';
import { PHILPZO_COLORS } from '@philpzo/design-tokens';
import {
  getProductFulfillmentMode,
  type FulfillmentMode,
  type PublicProductSummary,
} from '../lib/catalog-types';
import { ProductCard } from './ProductCard';
import { StorefrontChrome } from './StorefrontChrome';
import { useStorefront } from './StorefrontProvider';

export function CatalogGridClient({
  initialProducts,
  categories,
  brands,
  initialQuery,
  initialCategory,
  initialBrand,
  initialMode,
  initialSort,
  errorMsg,
}: {
  initialProducts: PublicProductSummary[];
  categories: Array<{ id: string; slug: string; name: string }>;
  brands: Array<{ id: string; slug: string; name: string }>;
  initialQuery: string;
  initialCategory: string;
  initialBrand: string;
  initialMode: 'ALL' | FulfillmentMode;
  initialSort: string;
  errorMsg: string | null;
}) {
  const router = useRouter();
  const { selectedHub } = useStorefront();
  const [mode, setMode] = useState<'ALL' | FulfillmentMode>(initialMode);
  const [sortBy, setSortBy] = useState(initialSort);

  const visibleProducts = useMemo(() => {
    const filtered = initialProducts.filter((p) => {
      if (mode === 'ALL') return true;
      return getProductFulfillmentMode(p) === mode;
    });

    const copy = [...filtered];
    if (sortBy === 'price_asc') {
      copy.sort(
        (a, b) =>
          (a.lowestOffer?.pricePaise ?? Number.MAX_SAFE_INTEGER) -
          (b.lowestOffer?.pricePaise ?? Number.MAX_SAFE_INTEGER),
      );
    } else if (sortBy === 'price_desc') {
      copy.sort(
        (a, b) => (b.lowestOffer?.pricePaise ?? 0) - (a.lowestOffer?.pricePaise ?? 0),
      );
    } else if (sortBy === 'name_asc') {
      copy.sort((a, b) => a.name.localeCompare(b.name));
    } else if (sortBy === 'name_desc') {
      copy.sort((a, b) => b.name.localeCompare(a.name));
    }
    return copy;
  }, [initialProducts, mode, sortBy]);

  const applyServerFilter = (nextCat: string, nextBrand: string) => {
    const qs = new URLSearchParams();
    if (initialQuery) qs.set('q', initialQuery);
    if (nextCat) qs.set('category', nextCat);
    if (nextBrand) qs.set('brand', nextBrand);
    if (mode !== 'ALL') qs.set('mode', mode.toLowerCase());
    const qStr = qs.toString();
    router.push(qStr ? `/catalog?${qStr}` : '/catalog');
  };

  return (
    <StorefrontChrome initialSearch={initialQuery}>
      <div style={{ display: 'grid', gap: '1.35rem' }}>
        <section
          style={{
            background: '#ffffff',
            border: '1px solid var(--border-warm)',
            borderRadius: '0.9rem',
            padding: '1rem 1.25rem',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.9rem',
          }}
        >
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <button
              type="button"
              onClick={() => setMode('ALL')}
              style={{
                padding: '0.42rem 0.85rem',
                borderRadius: '999px',
                border:
                  mode === 'ALL' ? `2px solid ${PHILPZO_COLORS.burgundy}` : '1px solid var(--border-strong)',
                background: mode === 'ALL' ? '#f6edf1' : '#ffffff',
                color: mode === 'ALL' ? PHILPZO_COLORS.burgundy : 'var(--ink-primary)',
                fontWeight: 700,
                fontSize: '0.82rem',
                cursor: 'pointer',
              }}
            >
              All ({initialProducts.length})
            </button>
            <button
              type="button"
              onClick={() => setMode('QUICK')}
              style={{
                padding: '0.42rem 0.85rem',
                borderRadius: '999px',
                border: mode === 'QUICK' ? '2px solid #0c7a48' : '1px solid var(--border-strong)',
                background: mode === 'QUICK' ? '#e6f6ee' : '#ffffff',
                color: mode === 'QUICK' ? '#0c7a48' : 'var(--ink-primary)',
                fontWeight: 700,
                fontSize: '0.82rem',
                cursor: 'pointer',
              }}
            >
              Quick {selectedHub.etaMins}m
            </button>
            <button
              type="button"
              onClick={() => setMode('MARKETPLACE')}
              style={{
                padding: '0.42rem 0.85rem',
                borderRadius: '999px',
                border:
                  mode === 'MARKETPLACE'
                    ? `2px solid ${PHILPZO_COLORS.burgundy}`
                    : '1px solid var(--border-strong)',
                background: mode === 'MARKETPLACE' ? '#f6edf1' : '#ffffff',
                color: mode === 'MARKETPLACE' ? PHILPZO_COLORS.burgundy : 'var(--ink-primary)',
                fontWeight: 700,
                fontSize: '0.82rem',
                cursor: 'pointer',
              }}
            >
              Marketplace
            </button>
          </div>

          <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <select
              aria-label="Filter by category"
              value={initialCategory}
              onChange={(e) => applyServerFilter(e.target.value, initialBrand)}
              style={{
                padding: '0.48rem 0.7rem',
                borderRadius: '0.5rem',
                border: '1px solid var(--border-strong)',
                background: '#ffffff',
                fontSize: '0.83rem',
              }}
            >
              <option value="">All Categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.slug}>
                  {c.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by brand"
              value={initialBrand}
              onChange={(e) => applyServerFilter(initialCategory, e.target.value)}
              style={{
                padding: '0.48rem 0.7rem',
                borderRadius: '0.5rem',
                border: '1px solid var(--border-strong)',
                background: '#ffffff',
                fontSize: '0.83rem',
              }}
            >
              <option value="">All Brands</option>
              {brands.map((b) => (
                <option key={b.id} value={b.slug}>
                  {b.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Sort products"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              style={{
                padding: '0.48rem 0.7rem',
                borderRadius: '0.5rem',
                border: '1px solid var(--border-strong)',
                background: '#ffffff',
                fontSize: '0.83rem',
              }}
            >
              <option value="newest">Relevance / Newest</option>
              <option value="price_asc">Price: Low to High</option>
              <option value="price_desc">Price: High to Low</option>
              <option value="name_asc">Name: A → Z</option>
              <option value="name_desc">Name: Z → A</option>
            </select>

            {(initialQuery || initialCategory || initialBrand || mode !== 'ALL') ? (
              <Link
                href="/catalog"
                onClick={() => setMode('ALL')}
                style={{
                  fontSize: '0.82rem',
                  fontWeight: 700,
                  color: PHILPZO_COLORS.burgundy,
                  textDecoration: 'none',
                }}
              >
                Reset
              </Link>
            ) : null}
          </div>
        </section>

        {errorMsg ? (
          <StatePanel state="error" title="Catalog Unavailable" description={errorMsg} />
        ) : visibleProducts.length === 0 ? (
          <StatePanel
            state="empty"
            title="No matching products found"
            description="Try clearing a category, brand, or delivery-mode filter."
            actionHref="/catalog"
            actionLabel="Show All Products"
          />
        ) : (
          <>
            <div style={{ fontSize: '0.84rem', color: 'var(--ink-muted)' }}>
              Showing <strong>{visibleProducts.length}</strong> curated item(s)
              {initialQuery ? ` for “${initialQuery}”` : ''} · Prices in INR (₹)
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))',
                gap: '1rem',
              }}
            >
              {visibleProducts.map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
          </>
        )}
      </div>
    </StorefrontChrome>
  );
}
