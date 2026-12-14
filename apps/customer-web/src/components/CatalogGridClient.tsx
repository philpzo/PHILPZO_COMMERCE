'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { StatePanel } from '@philpzo/ui-web';
import { PHILPZO_COLORS } from '@philpzo/design-tokens';
import {
  formatInr,
  getProductFulfillmentMode,
  getProductMeta,
  type FulfillmentMode,
  type PublicProductSummary,
} from '../lib/catalog-types';
import { CinematicFlipStage } from './CinematicFlipStage';
import { ProductCard } from './ProductCard';
import { StorefrontChrome } from './StorefrontChrome';
import { useStorefront } from './StorefrontProvider';

type ViewMode = 'grid' | 'list';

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
  const {
    cart,
    addToCart,
    updateQty,
    selectedHub,
    isWishlisted,
    toggleWishlist,
    isCompared,
    toggleCompare,
    setQuickViewProduct,
  } = useStorefront();

  const [mode, setMode] = useState<'ALL' | FulfillmentMode>(initialMode);
  const [sortBy, setSortBy] = useState(initialSort);
  const [viewMode, setViewMode] = useState<ViewMode>('grid');

  const [under500, setUnder500] = useState(false);
  const [topRated, setTopRated] = useState(false);
  const [discount25, setDiscount25] = useState(false);
  const [multiSellerOnly, setMultiSellerOnly] = useState(false);

  const visibleProducts = useMemo(() => {
    const filtered = initialProducts.filter((p) => {
      if (mode !== 'ALL' && getProductFulfillmentMode(p) !== mode) {
        return false;
      }
      if (under500 && (!p.lowestOffer || p.lowestOffer.pricePaise > 50000)) {
        return false;
      }
      if (topRated && getProductMeta(p.attributes).rating < 4.7) {
        return false;
      }
      if (discount25 && (p.lowestOffer?.discountPercent ?? 0) < 25) {
        return false;
      }
      if (multiSellerOnly && (p.offerCount ?? 0) <= 1) {
        return false;
      }
      return true;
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
  }, [initialProducts, mode, sortBy, under500, topRated, discount25, multiSellerOnly]);

  const applyServerFilter = (
    nextCat: string,
    nextBrand: string,
    nextQuery: string = initialQuery,
    nextMode: 'ALL' | FulfillmentMode = mode,
  ) => {
    const qs = new URLSearchParams();
    if (nextQuery) qs.set('q', nextQuery);
    if (nextCat) qs.set('category', nextCat);
    if (nextBrand) qs.set('brand', nextBrand);
    if (nextMode !== 'ALL') qs.set('mode', nextMode.toLowerCase());
    const qStr = qs.toString();
    router.push(qStr ? `/catalog?${qStr}` : '/catalog');
  };

  const resetClientFilters = () => {
    setMode('ALL');
    setUnder500(false);
    setTopRated(false);
    setDiscount25(false);
    setMultiSellerOnly(false);
  };

  const hasSmartFilters = under500 || topRated || discount25 || multiSellerOnly;
  const hasAnyFilter =
    Boolean(initialQuery) ||
    Boolean(initialCategory) ||
    Boolean(initialBrand) ||
    mode !== 'ALL' ||
    hasSmartFilters;

  const activeCategoryName =
    categories.find((c) => c.slug === initialCategory)?.name ?? initialCategory;
  const activeBrandName =
    brands.find((b) => b.slug === initialBrand)?.name ?? initialBrand;

  const activeFilterChips: Array<{ id: string; label: string; onClear: () => void }> = [];
  if (initialQuery) {
    activeFilterChips.push({
      id: 'query',
      label: `Search: "${initialQuery}"`,
      onClear: () => applyServerFilter(initialCategory, initialBrand, '', mode),
    });
  }
  if (initialCategory) {
    activeFilterChips.push({
      id: 'category',
      label: `Category: ${activeCategoryName}`,
      onClear: () => applyServerFilter('', initialBrand, initialQuery, mode),
    });
  }
  if (initialBrand) {
    activeFilterChips.push({
      id: 'brand',
      label: `Brand: ${activeBrandName}`,
      onClear: () => applyServerFilter(initialCategory, '', initialQuery, mode),
    });
  }
  if (mode !== 'ALL') {
    activeFilterChips.push({
      id: 'mode',
      label: mode === 'QUICK' ? `Quick ${selectedHub.etaMins}m` : 'Marketplace',
      onClear: () => setMode('ALL'),
    });
  }
  if (under500) {
    activeFilterChips.push({
      id: 'under500',
      label: 'Under ₹500',
      onClear: () => setUnder500(false),
    });
  }
  if (topRated) {
    activeFilterChips.push({
      id: 'topRated',
      label: '4.7★+ Rated',
      onClear: () => setTopRated(false),
    });
  }
  if (discount25) {
    activeFilterChips.push({
      id: 'discount25',
      label: '25%+ Off',
      onClear: () => setDiscount25(false),
    });
  }
  if (multiSellerOnly) {
    activeFilterChips.push({
      id: 'multiSeller',
      label: 'Multi-Seller Only',
      onClear: () => setMultiSellerOnly(false),
    });
  }

  const smartPills = [
    {
      id: 'under500',
      label: 'Under ₹500',
      active: under500,
      toggle: () => setUnder500((v) => !v),
    },
    {
      id: 'topRated',
      label: '4.7★+ Rated',
      active: topRated,
      toggle: () => setTopRated((v) => !v),
    },
    {
      id: 'discount25',
      label: '25%+ Off',
      active: discount25,
      toggle: () => setDiscount25((v) => !v),
    },
    {
      id: 'multiSeller',
      label: 'Multi-Seller Only',
      active: multiSellerOnly,
      toggle: () => setMultiSellerOnly((v) => !v),
    },
  ];

  return (
    <StorefrontChrome initialSearch={initialQuery}>
      <div style={{ display: 'grid', gap: '1.2rem' }}>
        <section
          style={{
            background: '#ffffff',
            border: '1px solid var(--border-warm)',
            borderRadius: '0.95rem',
            padding: '1rem 1.25rem',
            display: 'grid',
            gap: '0.85rem',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <div
            style={{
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
                    mode === 'ALL'
                      ? `2px solid ${PHILPZO_COLORS.burgundy}`
                      : '1px solid var(--border-strong)',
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

            <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'center' }}>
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

              {/* Grid / Compact List View Toggle */}
              <div
                role="group"
                aria-label="View layout"
                style={{
                  display: 'inline-flex',
                  border: '1px solid var(--border-strong)',
                  borderRadius: '0.55rem',
                  overflow: 'hidden',
                  background: '#fbfaf7',
                }}
              >
                <button
                  type="button"
                  aria-pressed={viewMode === 'grid'}
                  onClick={() => setViewMode('grid')}
                  style={{
                    padding: '0.44rem 0.72rem',
                    border: 'none',
                    background: viewMode === 'grid' ? PHILPZO_COLORS.burgundy : 'transparent',
                    color: viewMode === 'grid' ? '#ffffff' : 'var(--ink-primary)',
                    fontWeight: 700,
                    fontSize: '0.78rem',
                    cursor: 'pointer',
                  }}
                >
                  ⊞ Grid
                </button>
                <button
                  type="button"
                  aria-pressed={viewMode === 'list'}
                  onClick={() => setViewMode('list')}
                  style={{
                    padding: '0.44rem 0.72rem',
                    border: 'none',
                    background: viewMode === 'list' ? PHILPZO_COLORS.burgundy : 'transparent',
                    color: viewMode === 'list' ? '#ffffff' : 'var(--ink-primary)',
                    fontWeight: 700,
                    fontSize: '0.78rem',
                    cursor: 'pointer',
                  }}
                >
                  ☰ Compact List
                </button>
              </div>

              {hasAnyFilter ? (
                <Link
                  href="/catalog"
                  onClick={resetClientFilters}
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
          </div>

          {/* Smart Filter Pills */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              flexWrap: 'wrap',
              paddingTop: '0.65rem',
              borderTop: '1px solid #f1ece2',
            }}
          >
            <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--ink-muted)' }}>
              Smart Filters:
            </span>
            {smartPills.map((pill) => (
              <button
                key={pill.id}
                type="button"
                aria-pressed={pill.active}
                onClick={pill.toggle}
                style={{
                  padding: '0.35rem 0.78rem',
                  borderRadius: '999px',
                  border: pill.active
                    ? `1.5px solid ${PHILPZO_COLORS.antiqueGold}`
                    : '1px solid var(--border-warm)',
                  background: pill.active ? '#fef3c7' : '#fbfaf7',
                  color: pill.active ? '#78350f' : 'var(--ink-primary)',
                  fontWeight: 700,
                  fontSize: '0.78rem',
                  cursor: 'pointer',
                }}
              >
                {pill.active ? `✓ ${pill.label}` : pill.label}
              </button>
            ))}
          </div>

          {/* Active-filter summary chips */}
          {activeFilterChips.length > 0 ? (
            <div
              aria-label="Active filters"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.45rem',
                flexWrap: 'wrap',
                paddingTop: '0.35rem',
              }}
            >
              <span style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--ink-muted)' }}>
                Active:
              </span>
              {activeFilterChips.map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={chip.onClear}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    padding: '0.24rem 0.62rem',
                    borderRadius: '999px',
                    border: '1px solid #e3c8d4',
                    background: '#f6edf1',
                    color: PHILPZO_COLORS.burgundy,
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  <span>{chip.label}</span>
                  <span aria-hidden="true">×</span>
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  resetClientFilters();
                  if (initialQuery || initialCategory || initialBrand) {
                    router.push('/catalog');
                  }
                }}
                style={{
                  background: 'none',
                  border: 'none',
                  color: PHILPZO_COLORS.burgundy,
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  textDecoration: 'underline',
                }}
              >
                Clear all
              </button>
            </div>
          ) : null}
        </section>

        {errorMsg ? (
          <StatePanel state="error" title="Catalog Unavailable" description={errorMsg} />
        ) : visibleProducts.length === 0 ? (
          <div style={{ display: 'grid', gap: '0.75rem', justifyItems: 'center' }}>
            <StatePanel
              state="empty"
              title="No matching products found"
              description="Try clearing a smart filter, category, brand, or delivery-mode filter."
              actionHref="/catalog"
              actionLabel="Show All Products"
            />
            {(hasSmartFilters || mode !== 'ALL') && initialProducts.length > 0 ? (
              <button
                type="button"
                onClick={resetClientFilters}
                className="add-btn add-btn--market"
              >
                Clear Smart &amp; Mode Filters
              </button>
            ) : null}
          </div>
        ) : (
          <>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '0.5rem',
                fontSize: '0.84rem',
                color: 'var(--ink-muted)',
              }}
            >
              <span>
                Showing <strong className="tabular-nums">{visibleProducts.length}</strong> curated
                item(s)
                {initialQuery ? ` for “${initialQuery}”` : ''} · Prices in INR (₹)
              </span>
              <span style={{ fontSize: '0.78rem', fontWeight: 600 }}>
                Layout: {viewMode === 'grid' ? '3D Card Grid' : 'Compact List'}
              </span>
            </div>

            {viewMode === 'grid' ? (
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
            ) : (
              <div style={{ display: 'grid', gap: '0.75rem' }}>
                {visibleProducts.map((p) => {
                  const pMode = getProductFulfillmentMode(p);
                  const meta = getProductMeta(p.attributes);
                  const offer = p.lowestOffer ?? null;
                  const variant = p.defaultVariant ?? null;
                  const cartKey = offer && variant ? `${variant.id}:${offer.offerId}` : null;
                  const existingItem = cartKey ? cart.find((c) => c.key === cartKey) : undefined;
                  const qty = existingItem?.quantity ?? 0;
                  const wishlisted = isWishlisted(p.id);
                  const compared = isCompared(p.id);

                  return (
                    <article
                      key={p.id}
                      style={{
                        background: '#ffffff',
                        border: '1px solid var(--border-warm)',
                        borderRadius: '0.85rem',
                        padding: '0.85rem 1rem',
                        display: 'grid',
                        gridTemplateColumns: '148px minmax(200px, 1fr) auto',
                        gap: '1rem',
                        alignItems: 'center',
                        boxShadow: 'var(--shadow-sm)',
                      }}
                    >
                      <div style={{ width: '148px', flexShrink: 0 }}>
                        <CinematicFlipStage
                          compact={true}
                          aspectRatio="1 / 1"
                          imageSrc={p.primaryMedia ? `/api/media/${p.primaryMedia.id}` : null}
                          imageAlt={p.primaryMedia?.altText || p.name}
                          title={p.name}
                          subtitle={`${p.brand.name} · ${variant ? variant.title : `${p.variantCount} options`}`}
                          badgeText={
                            offer && offer.discountPercent > 0
                              ? `${offer.discountPercent}% OFF`
                              : meta.badge ?? undefined
                          }
                          priceLabel={offer ? formatInr(offer.pricePaise) : undefined}
                          etaLabel={
                            pMode === 'QUICK'
                              ? `${selectedHub.etaMins} MINS`
                              : meta.etaText ?? '2-3 DAYS'
                          }
                          ratingLabel={`★ ${meta.rating.toFixed(1)}`}
                          highlights={meta.highlights}
                          accentTone={pMode === 'QUICK' ? 'quick' : 'marketplace'}
                          href={`/catalog/${p.slug}`}
                          ctaLabel="Open Details"
                        />
                      </div>

                      <div style={{ display: 'grid', gap: '0.3rem', minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                          <span
                            style={{
                              fontSize: '0.68rem',
                              fontWeight: 800,
                              padding: '0.16rem 0.45rem',
                              borderRadius: '0.35rem',
                              background: pMode === 'QUICK' ? '#e6f6ee' : '#f6edf1',
                              color: pMode === 'QUICK' ? '#0c7a48' : PHILPZO_COLORS.burgundy,
                            }}
                          >
                            {pMode === 'QUICK'
                              ? `${selectedHub.etaMins} MINS`
                              : meta.etaText
                                ? `DELIVERY ${meta.etaText.toUpperCase()}`
                                : 'MARKETPLACE'}
                          </span>
                          <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--ink-muted)' }}>
                            {p.brand.name}
                          </span>
                          <span className="tabular-nums" style={{ fontSize: '0.75rem', fontWeight: 700, color: '#0c7a48' }}>
                            ★ {meta.rating.toFixed(1)} ({meta.reviewCount.toLocaleString('en-IN')})
                          </span>
                          {offer && offer.discountPercent > 0 ? (
                            <span
                              style={{
                                fontSize: '0.68rem',
                                fontWeight: 800,
                                padding: '0.15rem 0.42rem',
                                borderRadius: '0.35rem',
                                background: '#fef3c7',
                                color: '#92400e',
                              }}
                            >
                              {offer.discountPercent}% OFF
                            </span>
                          ) : null}
                        </div>

                        <Link
                          href={`/catalog/${p.slug}`}
                          style={{
                            textDecoration: 'none',
                            fontWeight: 800,
                            fontSize: '0.96rem',
                            color: 'var(--ink-primary)',
                          }}
                        >
                          {p.name}
                        </Link>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap', fontSize: '0.76rem', color: 'var(--ink-muted)' }}>
                          <span>{variant ? variant.title : `${p.variantCount} options`}</span>
                          {p.offerCount && p.offerCount > 1 ? (
                            <span>· {p.offerCount} Verified Sellers</span>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => setQuickViewProduct(p)}
                            style={{
                              background: 'none',
                              border: 'none',
                              padding: 0,
                              color: PHILPZO_COLORS.burgundy,
                              fontWeight: 700,
                              fontSize: '0.75rem',
                              cursor: 'pointer',
                            }}
                          >
                            Quick View
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleWishlist(p.id)}
                            style={{
                              background: 'none',
                              border: 'none',
                              padding: 0,
                              color: wishlisted ? '#be123c' : 'var(--ink-muted)',
                              fontWeight: 700,
                              fontSize: '0.75rem',
                              cursor: 'pointer',
                            }}
                          >
                            {wishlisted ? '♥ Saved' : '♡ Save'}
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleCompare(p)}
                            style={{
                              background: 'none',
                              border: 'none',
                              padding: 0,
                              color: compared ? PHILPZO_COLORS.burgundy : 'var(--ink-muted)',
                              fontWeight: 700,
                              fontSize: '0.75rem',
                              cursor: 'pointer',
                            }}
                          >
                            {compared ? '✓ Comparing' : '+ Compare'}
                          </button>
                        </div>
                      </div>

                      <div
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'flex-end',
                          gap: '0.45rem',
                        }}
                      >
                        {offer ? (
                          <div style={{ textAlign: 'right' }}>
                            <div className="tabular-nums" style={{ fontSize: '1.08rem', fontWeight: 800 }}>
                              {formatInr(offer.pricePaise)}
                            </div>
                            {offer.compareAtPricePaise && offer.compareAtPricePaise > offer.pricePaise ? (
                              <div
                                className="tabular-nums"
                                style={{
                                  fontSize: '0.76rem',
                                  color: '#8b8379',
                                  textDecoration: 'line-through',
                                }}
                              >
                                {formatInr(offer.compareAtPricePaise)}
                              </div>
                            ) : null}
                          </div>
                        ) : null}

                        {offer && variant ? (
                          qty > 0 && cartKey ? (
                            <div
                              className={`qty-stepper ${pMode === 'MARKETPLACE' ? 'qty-stepper--market' : ''}`}
                            >
                              <button
                                type="button"
                                aria-label={`Decrease ${p.name} quantity`}
                                onClick={() => updateQty(cartKey, qty - 1)}
                              >
                                -
                              </button>
                              <span style={{ padding: '0 0.35rem' }}>{qty}</span>
                              <button
                                type="button"
                                aria-label={`Increase ${p.name} quantity`}
                                onClick={() => updateQty(cartKey, qty + 1)}
                              >
                                +
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                addToCart({
                                  productId: p.id,
                                  productSlug: p.slug,
                                  productName: p.name,
                                  brandName: p.brand.name,
                                  variantId: variant.id,
                                  variantTitle: variant.title,
                                  offerId: offer.offerId,
                                  vendorName: offer.vendorName,
                                  pricePaise: offer.pricePaise,
                                  compareAtPricePaise: offer.compareAtPricePaise,
                                  fulfillmentMode: pMode,
                                  mediaId: p.primaryMedia?.id ?? null,
                                })
                              }
                              className={`add-btn ${pMode === 'MARKETPLACE' ? 'add-btn--market' : ''}`}
                            >
                              + ADD
                            </button>
                          )
                        ) : (
                          <Link
                            href={`/catalog/${p.slug}`}
                            className="add-btn add-btn--market"
                            style={{ textDecoration: 'none' }}
                          >
                            View
                          </Link>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    </StorefrontChrome>
  );
}
