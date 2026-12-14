'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { StatePanel } from '@philpzo/ui-web';
import { PHILPZO_COLORS } from '@philpzo/design-tokens';
import {
  formatInr,
  getProductFulfillmentMode,
  getProductMeta,
  type CategoryNode,
  type PublicProductSummary,
} from '../lib/catalog-types';
import { CinematicFlipStage } from './CinematicFlipStage';
import { ProductCard } from './ProductCard';
import { StorefrontChrome } from './StorefrontChrome';
import { useStorefront } from './StorefrontProvider';
import { Tilt3DCard } from './Tilt3DCard';

type ShelfFilter = 'ALL' | 'UNDER_500' | 'TOP_RATED' | 'BIG_DISCOUNT' | 'MULTI_SELLER';

const INITIAL_FLASH_SECONDS = 2 * 3600 + 45 * 60 + 18;

function formatCountdown(totalSeconds: number) {
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  return `${String(hrs).padStart(2, '0')}h : ${String(mins).padStart(2, '0')}m : ${String(secs).padStart(2, '0')}s`;
}

function pickBundleProducts(
  pool: PublicProductSummary[],
  keywords: string[],
  maxItems = 3,
): PublicProductSummary[] {
  const purchasable = pool.filter((p) => Boolean(p.lowestOffer && p.defaultVariant));
  const picked: PublicProductSummary[] = [];
  const usedIds = new Set<string>();

  for (const kw of keywords) {
    if (picked.length >= maxItems) break;
    const match = purchasable.find((p) => {
      if (usedIds.has(p.id)) return false;
      const hay = `${p.name} ${p.slug} ${p.category.slug} ${p.description}`.toLowerCase();
      return hay.includes(kw);
    });
    if (match) {
      picked.push(match);
      usedIds.add(match.id);
    }
  }

  for (const p of purchasable) {
    if (picked.length >= maxItems) break;
    if (!usedIds.has(p.id)) {
      picked.push(p);
      usedIds.add(p.id);
    }
  }

  return picked;
}

function summarizeBundle(items: PublicProductSummary[]) {
  let totalPaise = 0;
  let compareAtTotalPaise = 0;
  for (const p of items) {
    const offer = p.lowestOffer;
    if (!offer) continue;
    totalPaise += offer.pricePaise;
    compareAtTotalPaise +=
      offer.compareAtPricePaise && offer.compareAtPricePaise > offer.pricePaise
        ? offer.compareAtPricePaise
        : offer.pricePaise;
  }
  const savingsPaise = Math.max(0, compareAtTotalPaise - totalPaise);
  const savingsPct =
    compareAtTotalPaise > 0 ? Math.round((savingsPaise / compareAtTotalPaise) * 100) : 0;
  return { totalPaise, compareAtTotalPaise, savingsPaise, savingsPct };
}

function matchesShelfFilter(product: PublicProductSummary, filter: ShelfFilter): boolean {
  if (filter === 'ALL') return true;
  const offer = product.lowestOffer;
  const meta = getProductMeta(product.attributes);
  if (filter === 'UNDER_500') {
    return offer ? offer.pricePaise <= 50000 : false;
  }
  if (filter === 'TOP_RATED') {
    return meta.rating >= 4.8;
  }
  if (filter === 'BIG_DISCOUNT') {
    return (offer?.discountPercent ?? 0) >= 30;
  }
  if (filter === 'MULTI_SELLER') {
    return (product.offerCount ?? 0) > 1;
  }
  return true;
}

export function HomeShowcaseClient({
  categories,
  products,
  apiError,
}: {
  categories: CategoryNode[];
  products: PublicProductSummary[];
  apiError: string | null;
}) {
  const {
    activeMode,
    selectedHub,
    addToCart,
    setCartOpen,
    recentProducts,
    setQuickViewProduct,
    deliverySlot,
  } = useStorefront();

  const [flashSecondsLeft, setFlashSecondsLeft] = useState(INITIAL_FLASH_SECONDS);
  const [shelfFilter, setShelfFilter] = useState<ShelfFilter>('ALL');
  const [addedBundleId, setAddedBundleId] = useState<string | null>(null);
  const [flippedCategoryId, setFlippedCategoryId] = useState<string | null>(null);
  const [flippedBundleId, setFlippedBundleId] = useState<string | null>(null);
  const [flippedAdvantageId, setFlippedAdvantageId] = useState<string | null>(null);
  const [pausedFlipKey, setPausedFlipKey] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setFlashSecondsLeft((prev) => (prev > 1 ? prev - 1 : INITIAL_FLASH_SECONDS));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const quickProducts = useMemo(
    () => products.filter((p) => getProductFulfillmentMode(p) === 'QUICK'),
    [products],
  );
  const marketProducts = useMemo(
    () => products.filter((p) => getProductFulfillmentMode(p) === 'MARKETPLACE'),
    [products],
  );

  const filteredQuick = useMemo(
    () => quickProducts.filter((p) => matchesShelfFilter(p, shelfFilter)),
    [quickProducts, shelfFilter],
  );
  const filteredMarket = useMemo(
    () => marketProducts.filter((p) => matchesShelfFilter(p, shelfFilter)),
    [marketProducts, shelfFilter],
  );

  const breakfastBundle = useMemo(
    () =>
      pickBundleProducts(
        quickProducts,
        ['milk', 'dairy', 'bread', 'sourdough', 'mango', 'coffee', 'brew'],
        3,
      ),
    [quickProducts],
  );
  const creatorBundle = useMemo(
    () =>
      pickBundleProducts(
        marketProducts,
        ['laptop', 'oled', 'earbud', 'anc', 'phone', '5g', 'sneaker'],
        3,
      ),
    [marketProducts],
  );

  const breakfastStats = useMemo(() => summarizeBundle(breakfastBundle), [breakfastBundle]);
  const creatorStats = useMemo(() => summarizeBundle(creatorBundle), [creatorBundle]);

  const categoryStatsMap = useMemo(() => {
    const map = new Map<string, { count: number; minPricePaise: number | null }>();
    for (const p of products) {
      const price = p.lowestOffer?.pricePaise ?? null;
      const slugKey = p.category.slug;
      const existing = map.get(slugKey);
      if (!existing) {
        map.set(slugKey, { count: 1, minPricePaise: price });
      } else {
        existing.count += 1;
        if (price !== null && (existing.minPricePaise === null || price < existing.minPricePaise)) {
          existing.minPricePaise = price;
        }
      }
    }
    return map;
  }, [products]);

  const topFlashDeal = useMemo(() => {
    const sorted = [...products]
      .filter((p) => p.lowestOffer && p.defaultVariant)
      .sort(
        (a, b) =>
          (b.lowestOffer?.discountPercent ?? 0) - (a.lowestOffer?.discountPercent ?? 0),
      );
    return sorted[0] ?? null;
  }, [products]);

  const showQuick = activeMode === 'ALL' || activeMode === 'QUICK';
  const showMarket = activeMode === 'ALL' || activeMode === 'MARKETPLACE';

  const handleAddBundle = (
    bundleId: string,
    items: PublicProductSummary[],
    openDrawerOnComplete: boolean,
  ) => {
    if (items.length === 0) {
      if (openDrawerOnComplete) setCartOpen(true);
      return;
    }
    items.forEach((p, idx) => {
      const offer = p.lowestOffer;
      const variant = p.defaultVariant;
      if (!offer || !variant) return;
      addToCart(
        {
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
          fulfillmentMode: getProductFulfillmentMode(p),
          mediaId: p.primaryMedia?.id ?? null,
        },
        openDrawerOnComplete && idx === items.length - 1,
      );
    });
    setAddedBundleId(bundleId);
    window.setTimeout(() => {
      setAddedBundleId((curr) => (curr === bundleId ? null : curr));
    }, 3000);
  };

  const lifestylePills: Array<{ id: ShelfFilter; label: string; count: number }> = [
    { id: 'ALL', label: 'All Picks', count: products.length },
    {
      id: 'UNDER_500',
      label: 'Under ₹500',
      count: products.filter((p) => matchesShelfFilter(p, 'UNDER_500')).length,
    },
    {
      id: 'TOP_RATED',
      label: '4.8★+ Top Rated',
      count: products.filter((p) => matchesShelfFilter(p, 'TOP_RATED')).length,
    },
    {
      id: 'BIG_DISCOUNT',
      label: '30%+ Off',
      count: products.filter((p) => matchesShelfFilter(p, 'BIG_DISCOUNT')).length,
    },
    {
      id: 'MULTI_SELLER',
      label: 'Multi-Seller',
      count: products.filter((p) => matchesShelfFilter(p, 'MULTI_SELLER')).length,
    },
  ];

  return (
    <StorefrontChrome>
      <div style={{ display: 'grid', gap: '2.1rem' }}>
        {/* Dual 3D Hero Cards */}
        <section className="hero-grid" aria-label="Featured Storefronts">
          <Tilt3DCard className="hero-card" maxTilt={5} style={{ backgroundColor: '#193b2d' }}>
            <img
              src="/images/hero-blinkit.jpg"
              alt="Fresh mangoes, chilled milk, artisan bread, and cold brew delivered in minutes"
            />
            <div
              style={{
                position: 'relative',
                zIndex: 1,
                width: '100%',
                padding: '1.75rem',
                background:
                  'linear-gradient(95deg, rgba(14, 41, 29, 0.94) 0%, rgba(16, 44, 32, 0.78) 58%, rgba(16, 44, 32, 0.22) 100%)',
                color: '#ffffff',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: '0.95rem',
                transformStyle: 'preserve-3d',
              }}
            >
              <div
                className="depth-layer-2"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.5rem',
                  flexWrap: 'wrap',
                }}
              >
                <span
                  className="glass-pill"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.45rem',
                    background: 'rgba(12, 122, 72, 0.72)',
                    border: '1px solid rgba(180, 240, 205, 0.35)',
                    color: '#ffffff',
                    padding: '0.28rem 0.65rem',
                    borderRadius: '999px',
                    fontSize: '0.72rem',
                    fontWeight: 800,
                    letterSpacing: '0.03em',
                  }}
                >
                  <span className="quick-pulse-dot" />
                  Live Dark Store · 98% Capacity
                </span>

                <span
                  className="glass-pill tabular-nums"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    background: 'rgba(15, 23, 20, 0.62)',
                    border: '1px solid rgba(214, 168, 75, 0.5)',
                    color: '#fde68a',
                    padding: '0.28rem 0.65rem',
                    borderRadius: '999px',
                    fontSize: '0.73rem',
                    fontWeight: 800,
                  }}
                >
                  ⚡ Flash Deals · Ends in {formatCountdown(flashSecondsLeft)}
                </span>
              </div>

              <div className="depth-layer-1" style={{ display: 'grid', gap: '0.55rem', maxWidth: '35ch' }}>
                <span
                  style={{
                    display: 'inline-block',
                    width: 'fit-content',
                    background: '#0c7a48',
                    color: '#ffffff',
                    padding: '0.24rem 0.58rem',
                    borderRadius: '0.4rem',
                    fontSize: '0.72rem',
                    fontWeight: 800,
                    letterSpacing: '0.04em',
                  }}
                >
                  EXPRESS IN {selectedHub.etaMins} MINS · {selectedHub.hubName.toUpperCase()}
                </span>
                <h1
                  style={{
                    margin: 0,
                    fontFamily: 'var(--font-display, Georgia, serif)',
                    fontSize: 'clamp(1.6rem, 2.45vw, 2.15rem)',
                    lineHeight: 1.1,
                  }}
                >
                  Fresh groceries, chilled dairy &amp; snacks at your door
                </h1>
                <p style={{ margin: 0, fontSize: '0.88rem', color: 'rgba(255,255,255,0.88)', lineHeight: 1.45 }}>
                  Ratnagiri Alphonso mangoes, 4°C A2 Gir cow milk, sourdough &amp; cold brew from
                  nearest dark store. Free express delivery over ₹199.
                </p>
              </div>

              <div className="depth-layer-2" style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap', alignItems: 'center' }}>
                <Link
                  href="/catalog?mode=quick"
                  style={{
                    background: '#ffffff',
                    color: '#0c7a48',
                    textDecoration: 'none',
                    fontWeight: 800,
                    fontSize: '0.86rem',
                    padding: '0.62rem 1.1rem',
                    borderRadius: '0.55rem',
                    boxShadow: '0 8px 18px rgba(0,0,0,0.22)',
                  }}
                >
                  Shop {selectedHub.etaMins}-Min Express
                </Link>
                <span style={{ fontSize: '0.76rem', color: 'rgba(255,255,255,0.82)', fontWeight: 600 }}>
                  Slot: {deliverySlot}
                </span>
              </div>
            </div>
          </Tilt3DCard>

          <Tilt3DCard className="hero-card" maxTilt={5} style={{ backgroundColor: '#3f1b2b' }}>
            <img
              src="/images/hero-flipkart.jpg"
              alt="5G flagship smartphones, ANC earbuds, OLED laptop, and knit sneakers"
            />
            <div
              style={{
                position: 'relative',
                zIndex: 1,
                width: '100%',
                padding: '1.75rem',
                background:
                  'linear-gradient(95deg, rgba(46, 18, 31, 0.95) 0%, rgba(46, 18, 31, 0.78) 58%, rgba(46, 18, 31, 0.2) 100%)',
                color: '#ffffff',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: '0.95rem',
                transformStyle: 'preserve-3d',
              }}
            >
              <div
                className="depth-layer-2"
                style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}
              >
                <span
                  className="glass-pill"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    background: 'rgba(214, 168, 75, 0.22)',
                    border: '1px solid rgba(214, 168, 75, 0.55)',
                    color: '#fde68a',
                    padding: '0.28rem 0.65rem',
                    borderRadius: '999px',
                    fontSize: '0.72rem',
                    fontWeight: 800,
                    letterSpacing: '0.02em',
                  }}
                >
                  ✓ Multi-Seller Verified · 0% Fake MRP
                </span>
                <span
                  className="glass-pill"
                  style={{
                    background: 'rgba(255, 255, 255, 0.12)',
                    border: '1px solid rgba(255, 255, 255, 0.24)',
                    color: '#ffffff',
                    padding: '0.28rem 0.65rem',
                    borderRadius: '999px',
                    fontSize: '0.72rem',
                    fontWeight: 700,
                  }}
                >
                  10% UPI Instant Off
                </span>
              </div>

              <div className="depth-layer-1" style={{ display: 'grid', gap: '0.55rem', maxWidth: '35ch' }}>
                <span
                  style={{
                    display: 'inline-block',
                    width: 'fit-content',
                    background: PHILPZO_COLORS.antiqueGold,
                    color: '#221f1d',
                    padding: '0.24rem 0.58rem',
                    borderRadius: '0.4rem',
                    fontSize: '0.72rem',
                    fontWeight: 800,
                    letterSpacing: '0.04em',
                  }}
                >
                  MULTI-SELLER MARKETPLACE · UP TO 42% OFF
                </span>
                <h2
                  style={{
                    margin: 0,
                    fontFamily: 'var(--font-display, Georgia, serif)',
                    fontSize: 'clamp(1.52rem, 2.25vw, 2rem)',
                    lineHeight: 1.12,
                  }}
                >
                  Flagship 5G phones, OLED laptops &amp; curated fashion
                </h2>
                <p style={{ margin: 0, fontSize: '0.88rem', color: 'rgba(255,255,255,0.88)', lineHeight: 1.45 }}>
                  Compare competing KYC-verified Indian sellers on every variant with open-box
                  inspection &amp; transparent INR pricing.
                </p>
              </div>

              <div className="depth-layer-2" style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap' }}>
                <Link
                  href="/catalog?mode=marketplace"
                  style={{
                    background: PHILPZO_COLORS.antiqueGold,
                    color: '#221f1d',
                    textDecoration: 'none',
                    fontWeight: 800,
                    fontSize: '0.86rem',
                    padding: '0.62rem 1.1rem',
                    borderRadius: '0.55rem',
                    boxShadow: '0 8px 18px rgba(0,0,0,0.22)',
                  }}
                >
                  Explore Marketplace Deals
                </Link>
              </div>
            </div>
          </Tilt3DCard>
        </section>

        {apiError ? (
          <StatePanel
            state="error"
            title="Storefront Temporarily Unavailable"
            description={apiError}
          />
        ) : (
          <>
            {/* 1-Click Curated Combos & Flash Deals Bento */}
            <section style={{ display: 'grid', gap: '0.95rem' }} aria-label="Curated Combos and Flash Deals">
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '0.65rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.7rem', flexWrap: 'wrap' }}>
                  <h2 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800 }}>
                    1-Click Curated Combos &amp; Flash Drops
                  </h2>
                  <span
                    className="tabular-nums"
                    style={{
                      fontSize: '0.78rem',
                      fontWeight: 800,
                      background: '#fef3c7',
                      color: '#92400e',
                      border: '1px solid #fcd34d',
                      padding: '0.24rem 0.65rem',
                      borderRadius: '999px',
                    }}
                  >
                    ⚡ Ends in {formatCountdown(flashSecondsLeft)}
                  </span>
                </div>
                <span style={{ fontSize: '0.8rem', color: 'var(--ink-muted)', fontWeight: 600 }}>
                  Add full curated boxes to your basket in 1 click
                </span>
              </div>

              <div
                className="bento-3d-grid"
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))',
                  gap: '1rem',
                }}
              >
                {/* Bundle 1: Morning Fresh Breakfast Box */}
                <Tilt3DCard
                  className="bento-3d-tile flash-glow-card"
                  maxTilt={6}
                  style={{
                    background: 'linear-gradient(145deg, #f3fbf6 0%, #ffffff 65%, #ecfdf5 100%)',
                    border: '1px solid #b4e2c9',
                    borderRadius: '1rem',
                    padding: '1.25rem',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: '0.9rem',
                    boxShadow: 'var(--shadow-sm)',
                  }}
                >
                  <div style={{ display: 'grid', gap: '0.65rem' }}>
                    <div
                      className="depth-layer-2"
                      style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}
                    >
                      <span
                        style={{
                          fontSize: '0.72rem',
                          fontWeight: 800,
                          padding: '0.22rem 0.55rem',
                          borderRadius: '999px',
                          background: '#0c7a48',
                          color: '#ffffff',
                        }}
                      >
                        {selectedHub.etaMins}-MIN QUICK BUNDLE
                      </span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                        {breakfastStats.savingsPaise > 0 ? (
                          <span
                            className="tabular-nums"
                            style={{
                              fontSize: '0.72rem',
                              fontWeight: 800,
                              padding: '0.22rem 0.52rem',
                              borderRadius: '999px',
                              background: '#fef3c7',
                              color: '#92400e',
                            }}
                          >
                            Save {formatInr(breakfastStats.savingsPaise)} ({breakfastStats.savingsPct}% OFF)
                          </span>
                        ) : (
                          <span
                            style={{
                              fontSize: '0.72rem',
                              fontWeight: 800,
                              padding: '0.22rem 0.52rem',
                              borderRadius: '999px',
                              background: '#e6f6ee',
                              color: '#0c7a48',
                            }}
                          >
                            Bundle Value Pick
                          </span>
                        )}
                        <button
                          type="button"
                          aria-pressed={flippedBundleId === 'breakfast'}
                          onClick={() => {
                            setPausedFlipKey(null);
                            setFlippedBundleId((curr) => (curr === 'breakfast' ? null : 'breakfast'));
                          }}
                          style={{
                            border: '1px solid #86efac',
                            background: flippedBundleId === 'breakfast' ? '#0c7a48' : '#ffffff',
                            color: flippedBundleId === 'breakfast' ? '#ffffff' : '#0c7a48',
                            borderRadius: '999px',
                            padding: '0.2rem 0.55rem',
                            fontSize: '0.7rem',
                            fontWeight: 800,
                            cursor: 'pointer',
                          }}
                        >
                          {flippedBundleId === 'breakfast' ? 'Front ↺' : '3D Bundle Preview'}
                        </button>
                      </div>
                    </div>

                    <div className="depth-layer-1">
                      <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800, color: '#143827' }}>
                        Morning Fresh Breakfast Box
                      </h3>
                      <p style={{ margin: '0.25rem 0 0', fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
                        Chilled dairy, fresh bakery &amp; morning fruit from {selectedHub.hubName}.
                      </p>
                    </div>

                    {breakfastBundle.length > 0 ? (
                      <div
                        className="flip-3d-scene"
                        data-hover-paused={pausedFlipKey === 'bundle-breakfast' ? 'true' : undefined}
                        onMouseLeave={() =>
                          setPausedFlipKey((curr) => (curr === 'bundle-breakfast' ? null : curr))
                        }
                        style={{ height: '112px' }}
                      >
                        <div
                          className={`flip-3d-inner ${flippedBundleId === 'breakfast' ? 'is-flipped' : ''}`}
                        >
                          <div
                            className="flip-3d-face"
                            style={{
                              position: 'absolute',
                              inset: 0,
                              width: '100%',
                              height: '100%',
                              borderRadius: '0.75rem',
                              background: 'rgba(255, 255, 255, 0.92)',
                              border: '1px solid #c9ebd7',
                              padding: '0.55rem',
                              display: 'flex',
                              flexDirection: 'column',
                              justifyContent: 'space-between',
                            }}
                          >
                            <div
                              className="depth-layer-2"
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: '0.45rem',
                              }}
                            >
                              {breakfastBundle.map((item) => (
                                <div
                                  key={`thumb-${item.id}`}
                                  style={{
                                    flex: 1,
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '0.35rem',
                                    background: '#f5fbf7',
                                    border: '1px solid #d9efe2',
                                    borderRadius: '0.55rem',
                                    padding: '0.3rem 0.4rem',
                                    minWidth: 0,
                                    boxShadow: '0 4px 10px rgba(12, 122, 72, 0.08)',
                                  }}
                                >
                                  {item.primaryMedia ? (
                                    <img
                                      src={`/api/media/${item.primaryMedia.id}`}
                                      alt={item.primaryMedia.altText || item.name}
                                      style={{
                                        width: '34px',
                                        height: '34px',
                                        objectFit: 'contain',
                                        borderRadius: '0.35rem',
                                        background: '#ffffff',
                                        flexShrink: 0,
                                      }}
                                    />
                                  ) : null}
                                  <span
                                    className="tabular-nums"
                                    style={{
                                      fontSize: '0.7rem',
                                      fontWeight: 800,
                                      color: '#0c7a48',
                                      whiteSpace: 'nowrap',
                                    }}
                                  >
                                    {item.lowestOffer ? formatInr(item.lowestOffer.pricePaise) : '—'}
                                  </span>
                                </div>
                              ))}
                            </div>
                            <div
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                fontSize: '0.7rem',
                                fontWeight: 700,
                                color: '#0c7a48',
                              }}
                            >
                              <span>4°C Chilled Dark-Store Trio</span>
                              <span style={{ opacity: 0.85 }}>Hover / Tap 3D ↻</span>
                            </div>
                          </div>

                          <div
                            className="flip-3d-face flip-3d-back"
                            style={{
                              position: 'absolute',
                              inset: 0,
                              width: '100%',
                              height: '100%',
                              borderRadius: '0.75rem',
                              background: 'linear-gradient(135deg, #0b3b24 0%, #0c7a48 58%, #14532d 100%)',
                              color: '#ffffff',
                              padding: '0.65rem 0.75rem',
                              overflow: 'hidden',
                              display: 'flex',
                              flexDirection: 'column',
                              justifyContent: 'space-between',
                            }}
                          >
                            <div className="reel-scan-beam" aria-hidden="true" />
                            <div
                              style={{
                                position: 'relative',
                                zIndex: 2,
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                gap: '0.4rem',
                              }}
                            >
                              <span style={{ fontSize: '0.74rem', fontWeight: 800, color: '#bbf7d0' }}>
                                ⚡ {selectedHub.hubName} · {selectedHub.etaMins}m
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setFlippedBundleId(null);
                                  setPausedFlipKey('bundle-breakfast');
                                }}
                                style={{
                                  border: '1px solid rgba(255,255,255,0.35)',
                                  background: 'rgba(0,0,0,0.25)',
                                  color: '#ffffff',
                                  borderRadius: '999px',
                                  padding: '0.14rem 0.5rem',
                                  fontSize: '0.68rem',
                                  fontWeight: 700,
                                  cursor: 'pointer',
                                }}
                              >
                                Front ↺
                              </button>
                            </div>
                            <div
                              style={{
                                position: 'relative',
                                zIndex: 2,
                                display: 'flex',
                                gap: '0.35rem',
                                flexWrap: 'wrap',
                              }}
                            >
                              <span className="kinetic-chip">❄️ 4°C Cold-Chain</span>
                              <span className="kinetic-chip">
                                {breakfastBundle.length} Curated Items
                              </span>
                              <span className="kinetic-chip">
                                {breakfastStats.savingsPaise > 0
                                  ? `Save ${formatInr(breakfastStats.savingsPaise)}`
                                  : 'Free Express > ₹199'}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    ) : null}

                    <div style={{ display: 'grid', gap: '0.4rem' }}>
                      {breakfastBundle.length > 0 ? (
                        breakfastBundle.map((item) => (
                          <div
                            key={item.id}
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              gap: '0.5rem',
                              padding: '0.42rem 0.6rem',
                              borderRadius: '0.55rem',
                              background: 'rgba(255,255,255,0.85)',
                              border: '1px solid #d9efe2',
                              fontSize: '0.8rem',
                            }}
                          >
                            <button
                              type="button"
                              onClick={() => setQuickViewProduct(item)}
                              style={{
                                background: 'none',
                                border: 'none',
                                padding: 0,
                                textAlign: 'left',
                                fontWeight: 700,
                                color: 'var(--ink-primary)',
                                cursor: 'pointer',
                                flex: 1,
                              }}
                            >
                              {item.name}
                            </button>
                            <span className="tabular-nums" style={{ fontWeight: 800, color: '#0c7a48' }}>
                              {item.lowestOffer ? formatInr(item.lowestOffer.pricePaise) : '—'}
                            </span>
                          </div>
                        ))
                      ) : (
                        <span style={{ fontSize: '0.8rem', color: 'var(--ink-muted)' }}>
                          Loading fresh dark-store items...
                        </span>
                      )}
                    </div>
                  </div>

                  <div
                    className="depth-layer-2"
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '0.6rem',
                      paddingTop: '0.5rem',
                      borderTop: '1px solid #d1eadb',
                      flexWrap: 'wrap',
                    }}
                  >
                    <div>
                      <div className="tabular-nums" style={{ fontSize: '1.15rem', fontWeight: 800, color: '#143827' }}>
                        {breakfastBundle.length > 0 ? formatInr(breakfastStats.totalPaise) : '₹—'}
                      </div>
                      {breakfastStats.compareAtTotalPaise > breakfastStats.totalPaise ? (
                        <div className="tabular-nums" style={{ fontSize: '0.74rem', color: '#6b7280', textDecoration: 'line-through' }}>
                          MRP {formatInr(breakfastStats.compareAtTotalPaise)}
                        </div>
                      ) : null}
                    </div>

                    <button
                      type="button"
                      disabled={breakfastBundle.length === 0}
                      onClick={() => handleAddBundle('breakfast', breakfastBundle, false)}
                      style={{
                        background: addedBundleId === 'breakfast' ? '#14532d' : '#0c7a48',
                        color: '#ffffff',
                        border: 'none',
                        borderRadius: '0.6rem',
                        padding: '0.6rem 1rem',
                        fontWeight: 800,
                        fontSize: '0.83rem',
                        cursor: breakfastBundle.length === 0 ? 'not-allowed' : 'pointer',
                        opacity: breakfastBundle.length === 0 ? 0.6 : 1,
                      }}
                    >
                      {addedBundleId === 'breakfast'
                        ? `Added ${breakfastBundle.length} Items ✓`
                        : `1-Click Add Box (${breakfastBundle.length})`}
                    </button>
                  </div>
                </Tilt3DCard>

                {/* Bundle 2: Creator Tech Desk Bundle */}
                <Tilt3DCard
                  className="bento-3d-tile flash-glow-card"
                  maxTilt={6}
                  style={{
                    background: 'linear-gradient(145deg, #fbf6f8 0%, #ffffff 65%, #fdf8ee 100%)',
                    border: '1px solid #e3c8d4',
                    borderRadius: '1rem',
                    padding: '1.25rem',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: '0.9rem',
                    boxShadow: 'var(--shadow-sm)',
                  }}
                >
                  <div style={{ display: 'grid', gap: '0.65rem' }}>
                    <div
                      className="depth-layer-2"
                      style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}
                    >
                      <span
                        style={{
                          fontSize: '0.72rem',
                          fontWeight: 800,
                          padding: '0.22rem 0.55rem',
                          borderRadius: '999px',
                          background: PHILPZO_COLORS.burgundy,
                          color: '#ffffff',
                        }}
                      >
                        MARKETPLACE SETUP
                      </span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                        {creatorStats.savingsPaise > 0 ? (
                          <span
                            className="tabular-nums"
                            style={{
                              fontSize: '0.72rem',
                              fontWeight: 800,
                              padding: '0.22rem 0.52rem',
                              borderRadius: '999px',
                              background: '#fef3c7',
                              color: '#92400e',
                            }}
                          >
                            Save {formatInr(creatorStats.savingsPaise)} ({creatorStats.savingsPct}% OFF)
                          </span>
                        ) : (
                          <span
                            style={{
                              fontSize: '0.72rem',
                              fontWeight: 800,
                              padding: '0.22rem 0.52rem',
                              borderRadius: '999px',
                              background: '#f6edf1',
                              color: PHILPZO_COLORS.burgundy,
                            }}
                          >
                            No-Cost EMI Eligible
                          </span>
                        )}
                        <button
                          type="button"
                          aria-pressed={flippedBundleId === 'creator'}
                          onClick={() => {
                            setPausedFlipKey(null);
                            setFlippedBundleId((curr) => (curr === 'creator' ? null : 'creator'));
                          }}
                          style={{
                            border: '1px solid #d5b2c2',
                            background:
                              flippedBundleId === 'creator' ? PHILPZO_COLORS.burgundy : '#ffffff',
                            color:
                              flippedBundleId === 'creator' ? '#ffffff' : PHILPZO_COLORS.burgundy,
                            borderRadius: '999px',
                            padding: '0.2rem 0.55rem',
                            fontSize: '0.7rem',
                            fontWeight: 800,
                            cursor: 'pointer',
                          }}
                        >
                          {flippedBundleId === 'creator' ? 'Front ↺' : '3D Bundle Preview'}
                        </button>
                      </div>
                    </div>

                    <div className="depth-layer-1">
                      <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800, color: PHILPZO_COLORS.burgundyDark }}>
                        Creator Tech Desk Bundle
                      </h3>
                      <p style={{ margin: '0.25rem 0 0', fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
                        Verified multi-seller electronics with open-box inspection &amp; GST invoice.
                      </p>
                    </div>

                    {creatorBundle.length > 0 ? (
                      <div
                        className="flip-3d-scene"
                        data-hover-paused={pausedFlipKey === 'bundle-creator' ? 'true' : undefined}
                        onMouseLeave={() =>
                          setPausedFlipKey((curr) => (curr === 'bundle-creator' ? null : curr))
                        }
                        style={{ height: '112px' }}
                      >
                        <div
                          className={`flip-3d-inner ${flippedBundleId === 'creator' ? 'is-flipped' : ''}`}
                        >
                          <div
                            className="flip-3d-face"
                            style={{
                              position: 'absolute',
                              inset: 0,
                              width: '100%',
                              height: '100%',
                              borderRadius: '0.75rem',
                              background: 'rgba(255, 255, 255, 0.92)',
                              border: '1px solid #e5ced8',
                              padding: '0.55rem',
                              display: 'flex',
                              flexDirection: 'column',
                              justifyContent: 'space-between',
                            }}
                          >
                            <div
                              className="depth-layer-2"
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: '0.45rem',
                              }}
                            >
                              {creatorBundle.map((item) => (
                                <div
                                  key={`thumb-creator-${item.id}`}
                                  style={{
                                    flex: 1,
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '0.35rem',
                                    background: '#fcf7f9',
                                    border: '1px solid #eadbe2',
                                    borderRadius: '0.55rem',
                                    padding: '0.3rem 0.4rem',
                                    minWidth: 0,
                                    boxShadow: '0 4px 10px rgba(85, 38, 58, 0.08)',
                                  }}
                                >
                                  {item.primaryMedia ? (
                                    <img
                                      src={`/api/media/${item.primaryMedia.id}`}
                                      alt={item.primaryMedia.altText || item.name}
                                      style={{
                                        width: '34px',
                                        height: '34px',
                                        objectFit: 'contain',
                                        borderRadius: '0.35rem',
                                        background: '#ffffff',
                                        flexShrink: 0,
                                      }}
                                    />
                                  ) : null}
                                  <span
                                    className="tabular-nums"
                                    style={{
                                      fontSize: '0.7rem',
                                      fontWeight: 800,
                                      color: PHILPZO_COLORS.burgundy,
                                      whiteSpace: 'nowrap',
                                    }}
                                  >
                                    {item.lowestOffer ? formatInr(item.lowestOffer.pricePaise) : '—'}
                                  </span>
                                </div>
                              ))}
                            </div>
                            <div
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                fontSize: '0.7rem',
                                fontWeight: 700,
                                color: PHILPZO_COLORS.burgundy,
                              }}
                            >
                              <span>KYC-Verified Electronics Stack</span>
                              <span style={{ opacity: 0.85 }}>Hover / Tap 3D ↻</span>
                            </div>
                          </div>

                          <div
                            className="flip-3d-face flip-3d-back"
                            style={{
                              position: 'absolute',
                              inset: 0,
                              width: '100%',
                              height: '100%',
                              borderRadius: '0.75rem',
                              background: 'linear-gradient(135deg, #2a101b 0%, #55263a 58%, #7c3553 100%)',
                              color: '#ffffff',
                              padding: '0.65rem 0.75rem',
                              overflow: 'hidden',
                              display: 'flex',
                              flexDirection: 'column',
                              justifyContent: 'space-between',
                            }}
                          >
                            <div className="reel-scan-beam" aria-hidden="true" />
                            <div
                              style={{
                                position: 'relative',
                                zIndex: 2,
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                gap: '0.4rem',
                              }}
                            >
                              <span style={{ fontSize: '0.74rem', fontWeight: 800, color: '#fde68a' }}>
                                🛡️ Open-Box Inspection · 2-3 Days
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setFlippedBundleId(null);
                                  setPausedFlipKey('bundle-creator');
                                }}
                                style={{
                                  border: '1px solid rgba(255,255,255,0.35)',
                                  background: 'rgba(0,0,0,0.25)',
                                  color: '#ffffff',
                                  borderRadius: '999px',
                                  padding: '0.14rem 0.5rem',
                                  fontSize: '0.68rem',
                                  fontWeight: 700,
                                  cursor: 'pointer',
                                }}
                              >
                                Front ↺
                              </button>
                            </div>
                            <div
                              style={{
                                position: 'relative',
                                zIndex: 2,
                                display: 'flex',
                                gap: '0.35rem',
                                flexWrap: 'wrap',
                              }}
                            >
                              <span className="kinetic-chip">🧾 GST Tax Invoice</span>
                              <span className="kinetic-chip">10% UPI Instant Off</span>
                              <span className="kinetic-chip">
                                {creatorStats.savingsPaise > 0
                                  ? `Save ${formatInr(creatorStats.savingsPaise)}`
                                  : 'Lowest Verified INR'}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    ) : null}

                    <div style={{ display: 'grid', gap: '0.4rem' }}>
                      {creatorBundle.length > 0 ? (
                        creatorBundle.map((item) => (
                          <div
                            key={item.id}
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              gap: '0.5rem',
                              padding: '0.42rem 0.6rem',
                              borderRadius: '0.55rem',
                              background: 'rgba(255,255,255,0.88)',
                              border: '1px solid #eadbe2',
                              fontSize: '0.8rem',
                            }}
                          >
                            <button
                              type="button"
                              onClick={() => setQuickViewProduct(item)}
                              style={{
                                background: 'none',
                                border: 'none',
                                padding: 0,
                                textAlign: 'left',
                                fontWeight: 700,
                                color: 'var(--ink-primary)',
                                cursor: 'pointer',
                                flex: 1,
                              }}
                            >
                              {item.name}
                            </button>
                            <span className="tabular-nums" style={{ fontWeight: 800, color: PHILPZO_COLORS.burgundy }}>
                              {item.lowestOffer ? formatInr(item.lowestOffer.pricePaise) : '—'}
                            </span>
                          </div>
                        ))
                      ) : (
                        <span style={{ fontSize: '0.8rem', color: 'var(--ink-muted)' }}>
                          Loading verified marketplace setups...
                        </span>
                      )}
                    </div>
                  </div>

                  <div
                    className="depth-layer-2"
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '0.6rem',
                      paddingTop: '0.5rem',
                      borderTop: '1px solid #eadbe2',
                      flexWrap: 'wrap',
                    }}
                  >
                    <div>
                      <div className="tabular-nums" style={{ fontSize: '1.15rem', fontWeight: 800, color: PHILPZO_COLORS.burgundyDark }}>
                        {creatorBundle.length > 0 ? formatInr(creatorStats.totalPaise) : '₹—'}
                      </div>
                      {creatorStats.compareAtTotalPaise > creatorStats.totalPaise ? (
                        <div className="tabular-nums" style={{ fontSize: '0.74rem', color: '#6b7280', textDecoration: 'line-through' }}>
                          MRP {formatInr(creatorStats.compareAtTotalPaise)}
                        </div>
                      ) : null}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleAddBundle('creator', creatorBundle, true)}
                      style={{
                        background: PHILPZO_COLORS.burgundy,
                        color: '#ffffff',
                        border: 'none',
                        borderRadius: '0.6rem',
                        padding: '0.6rem 1rem',
                        fontWeight: 800,
                        fontSize: '0.83rem',
                        cursor: 'pointer',
                      }}
                    >
                      {addedBundleId === 'creator'
                        ? 'Added & Opening Basket ✓'
                        : creatorBundle.length > 0
                          ? `Add Bundle & Checkout (${creatorBundle.length})`
                          : 'Open Basket'}
                    </button>
                  </div>
                </Tilt3DCard>

                {/* Tile 3: Flash Deal Spotlight */}
                {topFlashDeal && topFlashDeal.lowestOffer ? (
                  <Tilt3DCard
                    className="bento-3d-tile flash-glow-card"
                    maxTilt={4}
                    style={{
                      background: 'linear-gradient(145deg, #2a1820 0%, #3f1b2b 100%)',
                      border: `1px solid ${PHILPZO_COLORS.antiqueGold}`,
                      borderRadius: '1rem',
                      padding: '1.25rem',
                      color: '#ffffff',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      gap: '0.85rem',
                      boxShadow: 'var(--shadow-md)',
                    }}
                  >
                    <div style={{ display: 'grid', gap: '0.65rem' }}>
                      <div className="depth-layer-2" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                        <span
                          style={{
                            fontSize: '0.72rem',
                            fontWeight: 800,
                            padding: '0.22rem 0.55rem',
                            borderRadius: '999px',
                            background: PHILPZO_COLORS.antiqueGold,
                            color: '#221f1d',
                          }}
                        >
                          FLASH DROP · {topFlashDeal.lowestOffer.discountPercent}% OFF
                        </span>
                        <span className="tabular-nums" style={{ fontSize: '0.76rem', fontWeight: 700, color: '#fde68a' }}>
                          {formatCountdown(flashSecondsLeft)}
                        </span>
                      </div>

                      {(() => {
                        const flashMode = getProductFulfillmentMode(topFlashDeal);
                        const flashMeta = getProductMeta(topFlashDeal.attributes);
                        return (
                          <div style={{ position: 'relative', zIndex: 2 }}>
                            <CinematicFlipStage
                              compact={true}
                              aspectRatio="16 / 9"
                              maxHeight="170px"
                              imageSrc={
                                topFlashDeal.primaryMedia
                                  ? `/api/media/${topFlashDeal.primaryMedia.id}`
                                  : null
                              }
                              imageAlt={topFlashDeal.primaryMedia?.altText || topFlashDeal.name}
                              title={topFlashDeal.name}
                              subtitle={`${topFlashDeal.brand.name}${topFlashDeal.defaultVariant ? ` · ${topFlashDeal.defaultVariant.title}` : ''}`}
                              badgeText={`${topFlashDeal.lowestOffer.discountPercent}% OFF`}
                              priceLabel={formatInr(topFlashDeal.lowestOffer.pricePaise)}
                              etaLabel={
                                flashMode === 'QUICK'
                                  ? `${selectedHub.etaMins} MINS`
                                  : flashMeta.etaText ?? '2-3 DAYS'
                              }
                              ratingLabel={`★ ${flashMeta.rating.toFixed(1)}`}
                              highlights={flashMeta.highlights}
                              accentTone="gold"
                              href={`/catalog/${topFlashDeal.slug}`}
                              ctaLabel="Open Flash Deal"
                            />
                          </div>
                        );
                      })()}

                      <div style={{ display: 'grid', gap: '0.18rem' }}>
                        <span style={{ fontSize: '0.72rem', color: '#fde68a', fontWeight: 700 }}>
                          {topFlashDeal.brand.name}
                        </span>
                        <Link
                          href={`/catalog/${topFlashDeal.slug}`}
                          style={{
                            color: '#ffffff',
                            textDecoration: 'none',
                            fontWeight: 800,
                            fontSize: '0.98rem',
                            lineHeight: 1.25,
                          }}
                        >
                          {topFlashDeal.name}
                        </Link>
                      </div>
                    </div>

                    <div
                      className="depth-layer-2"
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '0.5rem',
                        paddingTop: '0.55rem',
                        borderTop: '1px solid rgba(255,255,255,0.16)',
                      }}
                    >
                      <div>
                        <span className="tabular-nums" style={{ fontSize: '1.15rem', fontWeight: 800, color: '#ffffff' }}>
                          {formatInr(topFlashDeal.lowestOffer.pricePaise)}
                        </span>
                        {topFlashDeal.lowestOffer.compareAtPricePaise ? (
                          <span
                            className="tabular-nums"
                            style={{
                              marginLeft: '0.45rem',
                              fontSize: '0.78rem',
                              color: 'rgba(255,255,255,0.65)',
                              textDecoration: 'line-through',
                            }}
                          >
                            {formatInr(topFlashDeal.lowestOffer.compareAtPricePaise)}
                          </span>
                        ) : null}
                      </div>
                      <div style={{ display: 'flex', gap: '0.45rem' }}>
                        <button
                          type="button"
                          onClick={() => setQuickViewProduct(topFlashDeal)}
                          style={{
                            background: 'rgba(255,255,255,0.14)',
                            color: '#ffffff',
                            border: '1px solid rgba(255,255,255,0.28)',
                            borderRadius: '0.55rem',
                            padding: '0.52rem 0.78rem',
                            fontWeight: 700,
                            fontSize: '0.78rem',
                            cursor: 'pointer',
                          }}
                        >
                          Quick View
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAddBundle('flash', [topFlashDeal], true)}
                          style={{
                            background: PHILPZO_COLORS.antiqueGold,
                            color: '#221f1d',
                            border: 'none',
                            borderRadius: '0.55rem',
                            padding: '0.52rem 0.85rem',
                            fontWeight: 800,
                            fontSize: '0.78rem',
                            cursor: 'pointer',
                          }}
                        >
                          Grab Deal
                        </button>
                      </div>
                    </div>
                  </Tilt3DCard>
                ) : null}
              </div>
            </section>

            {/* Shop by Category */}
            <section style={{ display: 'grid', gap: '0.9rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <h2 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 800 }}>Shop by Category</h2>
                <Link
                  href="/catalog"
                  style={{
                    fontSize: '0.84rem',
                    fontWeight: 700,
                    color: PHILPZO_COLORS.burgundy,
                    textDecoration: 'none',
                  }}
                >
                  View all categories →
                </Link>
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))',
                  gap: '0.85rem',
                }}
              >
                {categories.map((cat) => {
                  const isQuickCat = [
                    'groceries-fresh',
                    'dairy-breakfast',
                    'snacks-beverages',
                  ].includes(cat.slug);
                  const isFlipped = flippedCategoryId === cat.id;
                  const stats = categoryStatsMap.get(cat.slug) ?? { count: 0, minPricePaise: null };
                  const catHref = `/catalog?category=${encodeURIComponent(cat.slug)}`;

                  return (
                    <div
                      key={cat.id}
                      className="flip-3d-scene"
                      data-hover-paused={pausedFlipKey === `cat-${cat.id}` ? 'true' : undefined}
                      onMouseLeave={() =>
                        setPausedFlipKey((curr) => (curr === `cat-${cat.id}` ? null : curr))
                      }
                      style={{ height: '188px' }}
                    >
                      <div className={`flip-3d-inner ${isFlipped ? 'is-flipped' : ''}`}>
                        {/* Front Face */}
                        <div
                          className="flip-3d-face"
                          style={{
                            position: 'absolute',
                            inset: 0,
                            width: '100%',
                            height: '100%',
                            background: 'var(--bg-surface)',
                            border: '1px solid var(--border-warm)',
                            borderRadius: '0.85rem',
                            padding: '0.95rem',
                            boxShadow: 'var(--shadow-sm)',
                            display: 'flex',
                            flexDirection: 'column',
                            justifyContent: 'space-between',
                            gap: '0.45rem',
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
                            <span
                              style={{
                                fontSize: '0.68rem',
                                fontWeight: 800,
                                padding: '0.18rem 0.45rem',
                                borderRadius: '0.35rem',
                                background: isQuickCat ? '#e6f6ee' : '#f6edf1',
                                color: isQuickCat ? '#0c7a48' : PHILPZO_COLORS.burgundy,
                              }}
                            >
                              {isQuickCat ? `${selectedHub.etaMins} MINS` : 'MARKETPLACE'}
                            </span>
                            <button
                              type="button"
                              aria-label={`Flip ${cat.name} card`}
                              aria-pressed={isFlipped}
                              onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                setPausedFlipKey(null);
                                setFlippedCategoryId((curr) => (curr === cat.id ? null : cat.id));
                              }}
                              style={{
                                border: '1px solid var(--border-warm)',
                                background: '#fbfaf7',
                                color: 'var(--ink-muted)',
                                borderRadius: '999px',
                                padding: '0.16rem 0.5rem',
                                fontSize: '0.67rem',
                                fontWeight: 700,
                                cursor: 'pointer',
                              }}
                            >
                              Flip / Info
                            </button>
                          </div>

                          <div style={{ display: 'grid', gap: '0.28rem' }}>
                            <Link
                              href={catHref}
                              style={{
                                fontSize: '0.96rem',
                                fontWeight: 800,
                                color: 'var(--ink-primary)',
                                textDecoration: 'none',
                              }}
                            >
                              {cat.name}
                            </Link>
                            <span
                              style={{
                                fontSize: '0.75rem',
                                color: 'var(--ink-muted)',
                                lineHeight: 1.35,
                                display: '-webkit-box',
                                WebkitLineClamp: 2,
                                WebkitBoxOrient: 'vertical',
                                overflow: 'hidden',
                              }}
                            >
                              {cat.description ?? 'Browse curated items'}
                            </span>
                          </div>

                          <div
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              fontSize: '0.7rem',
                              fontWeight: 700,
                              color: isQuickCat ? '#0c7a48' : PHILPZO_COLORS.burgundy,
                              paddingTop: '0.25rem',
                              borderTop: '1px solid #f4efe6',
                            }}
                          >
                            <span className="tabular-nums">
                              {stats.count} {stats.count === 1 ? 'item' : 'items'}
                            </span>
                            <span style={{ color: 'var(--ink-muted)' }}>Hover / Tap 3D ↻</span>
                          </div>
                        </div>

                        {/* Back Face */}
                        <div
                          className="flip-3d-face flip-3d-back"
                          style={{
                            position: 'absolute',
                            inset: 0,
                            width: '100%',
                            height: '100%',
                            borderRadius: '0.85rem',
                            padding: '0.95rem',
                            color: '#ffffff',
                            background: isQuickCat
                              ? 'linear-gradient(135deg, #0b3b24 0%, #0c7a48 56%, #14532d 100%)'
                              : 'linear-gradient(135deg, #2a101b 0%, #55263a 58%, #75304d 100%)',
                            border: `1px solid ${isQuickCat ? '#34d399' : PHILPZO_COLORS.antiqueGold}`,
                            boxShadow: 'var(--shadow-md)',
                            overflow: 'hidden',
                            display: 'flex',
                            flexDirection: 'column',
                            justifyContent: 'space-between',
                            gap: '0.45rem',
                          }}
                        >
                          <div className="reel-scan-beam" aria-hidden="true" />
                          <div
                            style={{
                              position: 'relative',
                              zIndex: 2,
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              gap: '0.4rem',
                            }}
                          >
                            <span
                              style={{
                                fontSize: '0.67rem',
                                fontWeight: 800,
                                padding: '0.16rem 0.45rem',
                                borderRadius: '999px',
                                background: 'rgba(255,255,255,0.16)',
                                border: '1px solid rgba(255,255,255,0.28)',
                              }}
                            >
                              {isQuickCat ? `⚡ ${selectedHub.etaMins} mins` : '📦 2-3 days'}
                            </span>
                            <button
                              type="button"
                              aria-label={`Show front of ${cat.name}`}
                              onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                setFlippedCategoryId(null);
                                setPausedFlipKey(`cat-${cat.id}`);
                              }}
                              style={{
                                border: '1px solid rgba(255,255,255,0.35)',
                                background: 'rgba(0,0,0,0.26)',
                                color: '#ffffff',
                                borderRadius: '999px',
                                padding: '0.14rem 0.48rem',
                                fontSize: '0.66rem',
                                fontWeight: 700,
                                cursor: 'pointer',
                              }}
                            >
                              Front ↺
                            </button>
                          </div>

                          <div style={{ position: 'relative', zIndex: 2, display: 'grid', gap: '0.35rem' }}>
                            <strong style={{ fontSize: '0.92rem', lineHeight: 1.2 }}>{cat.name}</strong>
                            <div style={{ display: 'flex', gap: '0.32rem', flexWrap: 'wrap' }}>
                              <span className="kinetic-chip tabular-nums">
                                {stats.count} Live {stats.count === 1 ? 'SKU' : 'SKUs'}
                              </span>
                              <span className="kinetic-chip tabular-nums">
                                {stats.minPricePaise !== null
                                  ? `From ${formatInr(stats.minPricePaise)}`
                                  : 'INR Curated'}
                              </span>
                            </div>
                          </div>

                          <Link
                            href={catHref}
                            style={{
                              position: 'relative',
                              zIndex: 2,
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              background: isQuickCat ? '#ffffff' : PHILPZO_COLORS.antiqueGold,
                              color: isQuickCat ? '#0c7a48' : '#221f1d',
                              textDecoration: 'none',
                              fontWeight: 800,
                              fontSize: '0.76rem',
                              padding: '0.44rem 0.7rem',
                              borderRadius: '0.5rem',
                            }}
                          >
                            Explore Category →
                          </Link>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Quick Lifestyle Filter Pills */}
            <section
              aria-label="Quick Lifestyle Filters"
              style={{
                background: '#ffffff',
                border: '1px solid var(--border-warm)',
                borderRadius: '0.9rem',
                padding: '0.85rem 1.1rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '0.75rem',
                boxShadow: 'var(--shadow-sm)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '0.8rem', fontWeight: 800, color: 'var(--ink-muted)', marginRight: '0.25rem' }}>
                  Curate Shelves:
                </span>
                {lifestylePills.map((pill) => {
                  const active = shelfFilter === pill.id;
                  return (
                    <button
                      key={pill.id}
                      type="button"
                      onClick={() => setShelfFilter(pill.id)}
                      style={{
                        padding: '0.4rem 0.85rem',
                        borderRadius: '999px',
                        border: active
                          ? `2px solid ${PHILPZO_COLORS.burgundy}`
                          : '1px solid var(--border-strong)',
                        background: active ? '#f6edf1' : '#ffffff',
                        color: active ? PHILPZO_COLORS.burgundy : 'var(--ink-primary)',
                        fontWeight: 700,
                        fontSize: '0.8rem',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.35rem',
                      }}
                    >
                      <span>{pill.label}</span>
                      <span
                        className="tabular-nums"
                        style={{
                          fontSize: '0.7rem',
                          padding: '0.08rem 0.38rem',
                          borderRadius: '999px',
                          background: active ? PHILPZO_COLORS.burgundy : '#f1ece2',
                          color: active ? '#ffffff' : 'var(--ink-muted)',
                        }}
                      >
                        {pill.count}
                      </span>
                    </button>
                  );
                })}
              </div>
              {shelfFilter !== 'ALL' ? (
                <button
                  type="button"
                  onClick={() => setShelfFilter('ALL')}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: PHILPZO_COLORS.burgundy,
                    fontWeight: 700,
                    fontSize: '0.8rem',
                    cursor: 'pointer',
                  }}
                >
                  Reset shelf filter
                </button>
              ) : null}
            </section>

            {/* Quick Store Shelf */}
            {showQuick && quickProducts.length > 0 ? (
              <section
                style={{
                  display: 'grid',
                  gap: '0.95rem',
                  padding: shelfFilter !== 'ALL' ? '1rem' : 0,
                  borderRadius: shelfFilter !== 'ALL' ? '1rem' : 0,
                  border: shelfFilter !== 'ALL' ? '1px solid #b4e2c9' : 'none',
                  background: shelfFilter !== 'ALL' ? 'rgba(230, 246, 238, 0.38)' : 'transparent',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '0.5rem',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
                    <h2 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800 }}>
                      Quick Store · Delivered in {selectedHub.etaMins} Mins
                    </h2>
                    <span
                      style={{
                        fontSize: '0.75rem',
                        fontWeight: 700,
                        background: '#e6f6ee',
                        color: '#0c7a48',
                        padding: '0.24rem 0.6rem',
                        borderRadius: '999px',
                      }}
                    >
                      {selectedHub.hubName} ({selectedHub.pincode})
                    </span>
                  </div>
                  <Link
                    href="/catalog?mode=quick"
                    style={{
                      fontSize: '0.84rem',
                      fontWeight: 700,
                      color: '#0c7a48',
                      textDecoration: 'none',
                    }}
                  >
                    See all groceries →
                  </Link>
                </div>

                {filteredQuick.length > 0 ? (
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fill, minmax(225px, 1fr))',
                      gap: '1rem',
                    }}
                  >
                    {filteredQuick.map((p) => (
                      <ProductCard key={p.id} product={p} />
                    ))}
                  </div>
                ) : (
                  <div
                    style={{
                      background: '#ffffff',
                      border: '1px dashed #b4e2c9',
                      borderRadius: '0.75rem',
                      padding: '1rem',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: '0.5rem',
                    }}
                  >
                    <span style={{ fontSize: '0.85rem', color: 'var(--ink-muted)' }}>
                      No Quick Store items match this lifestyle pill.
                    </span>
                    <button
                      type="button"
                      onClick={() => setShelfFilter('ALL')}
                      className="add-btn"
                    >
                      Show All Picks
                    </button>
                  </div>
                )}
              </section>
            ) : null}

            {/* Marketplace Shelf */}
            {showMarket && marketProducts.length > 0 ? (
              <section
                style={{
                  display: 'grid',
                  gap: '0.95rem',
                  padding: shelfFilter !== 'ALL' ? '1rem' : 0,
                  borderRadius: shelfFilter !== 'ALL' ? '1rem' : 0,
                  border: shelfFilter !== 'ALL' ? '1px solid #e3c8d4' : 'none',
                  background: shelfFilter !== 'ALL' ? 'rgba(246, 237, 241, 0.45)' : 'transparent',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '0.5rem',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
                    <h2 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800 }}>
                      Marketplace Flagship Deals &amp; Multi-Seller Picks
                    </h2>
                    <span
                      style={{
                        fontSize: '0.75rem',
                        fontWeight: 700,
                        background: '#f6edf1',
                        color: PHILPZO_COLORS.burgundy,
                        padding: '0.24rem 0.6rem',
                        borderRadius: '999px',
                      }}
                    >
                      Compare Verified Sellers · INR
                    </span>
                  </div>
                  <Link
                    href="/catalog?mode=marketplace"
                    style={{
                      fontSize: '0.84rem',
                      fontWeight: 700,
                      color: PHILPZO_COLORS.burgundy,
                      textDecoration: 'none',
                    }}
                  >
                    Browse marketplace →
                  </Link>
                </div>

                {filteredMarket.length > 0 ? (
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fill, minmax(235px, 1fr))',
                      gap: '1rem',
                    }}
                  >
                    {filteredMarket.map((p) => (
                      <ProductCard key={p.id} product={p} />
                    ))}
                  </div>
                ) : (
                  <div
                    style={{
                      background: '#ffffff',
                      border: '1px dashed #e3c8d4',
                      borderRadius: '0.75rem',
                      padding: '1rem',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: '0.5rem',
                    }}
                  >
                    <span style={{ fontSize: '0.85rem', color: 'var(--ink-muted)' }}>
                      No Marketplace items match this lifestyle pill.
                    </span>
                    <button
                      type="button"
                      onClick={() => setShelfFilter('ALL')}
                      className="add-btn add-btn--market"
                    >
                      Show All Picks
                    </button>
                  </div>
                )}
              </section>
            ) : null}

            {/* Recently Viewed Shelf */}
            {recentProducts.length > 0 ? (
              <section style={{ display: 'grid', gap: '0.95rem' }} aria-label="Recently Viewed">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                    <h2 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 800 }}>Recently Viewed</h2>
                    <span
                      className="tabular-nums"
                      style={{
                        fontSize: '0.72rem',
                        fontWeight: 800,
                        padding: '0.18rem 0.52rem',
                        borderRadius: '999px',
                        background: '#f1ece2',
                        color: 'var(--ink-muted)',
                      }}
                    >
                      {recentProducts.length}
                    </span>
                  </div>
                  <Link
                    href="/catalog"
                    style={{
                      fontSize: '0.82rem',
                      fontWeight: 700,
                      color: PHILPZO_COLORS.burgundy,
                      textDecoration: 'none',
                    }}
                  >
                    Continue exploring →
                  </Link>
                </div>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(225px, 1fr))',
                    gap: '1rem',
                  }}
                >
                  {recentProducts.map((p) => (
                    <ProductCard key={`recent-${p.id}`} product={p} />
                  ))}
                </div>
              </section>
            ) : null}

            {/* 3D Hybrid Advantage Bento */}
            <section style={{ display: 'grid', gap: '0.95rem' }} aria-label="Philpzo Hybrid Advantage">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: '0.5rem' }}>
                <h2 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 800 }}>
                  Why Philpzo Hybrid Commerce
                </h2>
                <span style={{ fontSize: '0.8rem', color: 'var(--ink-muted)', fontWeight: 600 }}>
                  One basket · Dual fulfillment engine built for India
                </span>
              </div>

              <div
                className="bento-3d-grid"
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                  gap: '1rem',
                }}
              >
                {[
                  {
                    id: 'cold-chain',
                    badge: '❄️ 4°C COLD-CHAIN PODS',
                    badgeBg: '#e6f6ee',
                    badgeColor: '#0c7a48',
                    borderColor: '#b4e2c9',
                    title: '12-Min Chilled Dark Stores',
                    description:
                      'Hyperlocal neighbourhood pods keep A2 dairy, mangoes, and fresh bakery at strict 4°C until rider dispatch.',
                    backGradient: 'linear-gradient(135deg, #0b3b24 0%, #0c7a48 60%, #14532d 100%)',
                    backAccent: '#34d399',
                    backTitle: 'PostGIS Dark-Store Routing',
                    backDetail: `Geospatial dark-store lookup routes quick baskets to ${selectedHub.hubName} (${selectedHub.pincode}) in ${selectedHub.etaMins} mins.`,
                    chips: ['PostGIS Radius Match', '4°C IoT Cold-Chain', `${selectedHub.etaMins}-Min SLA`],
                  },
                  {
                    id: 'kyc-sellers',
                    badge: '🛡️ KYC-VERIFIED SELLERS',
                    badgeBg: '#f6edf1',
                    badgeColor: PHILPZO_COLORS.burgundy,
                    borderColor: '#e3c8d4',
                    title: 'Verified Multi-Seller Competition',
                    description:
                      'Authorized Indian sellers compete transparently on the same SKU so you always pick the lowest genuine INR offer.',
                    backGradient: 'linear-gradient(135deg, #2a101b 0%, #55263a 60%, #75304d 100%)',
                    backAccent: PHILPZO_COLORS.antiqueGold,
                    backTitle: 'KYC Multi-Seller Engine',
                    backDetail:
                      'Every marketplace variant aggregates GSTIN & PAN verified Indian sellers ranked by lowest price and dispatch SLA.',
                    chips: ['GSTIN + PAN KYC', 'Live Offer Ranking', 'Zero Counterfeits'],
                  },
                  {
                    id: 'inr-transparency',
                    badge: '📦 SEAL-CHECK ON DOORSTEP',
                    badgeBg: '#fef3c7',
                    badgeColor: '#92400e',
                    borderColor: PHILPZO_COLORS.antiqueGold,
                    title: 'INR Transparent Pricing & Open-Box Check',
                    description:
                      'Tax-inclusive INR checkout with instant UPI cashback, No-Cost EMI, and OTP-gated open-box electronics verification.',
                    backGradient: 'linear-gradient(135deg, #2b1e0a 0%, #714b12 58%, #3f2812 100%)',
                    backAccent: '#fcd34d',
                    backTitle: 'Integer-Paise INR Ledger',
                    backDetail:
                      'All prices, discounts, and GST totals are computed in exact integer paise (₹1 = 100p) with OTP open-box inspection.',
                    chips: ['Integer-Paise Ledger', 'OTP Open-Box Check', 'Instant UPI Cashback'],
                  },
                ].map((tile) => {
                  const isFlipped = flippedAdvantageId === tile.id;
                  return (
                    <div
                      key={tile.id}
                      className="flip-3d-scene"
                      data-hover-paused={pausedFlipKey === `adv-${tile.id}` ? 'true' : undefined}
                      onMouseLeave={() =>
                        setPausedFlipKey((curr) => (curr === `adv-${tile.id}` ? null : curr))
                      }
                      style={{ height: '218px' }}
                    >
                      <div className={`flip-3d-inner ${isFlipped ? 'is-flipped' : ''}`}>
                        <div
                          className="flip-3d-face"
                          style={{
                            position: 'absolute',
                            inset: 0,
                            width: '100%',
                            height: '100%',
                            background: '#ffffff',
                            border: `1px solid ${tile.borderColor}`,
                            borderRadius: '0.95rem',
                            padding: '1.15rem',
                            display: 'flex',
                            flexDirection: 'column',
                            justifyContent: 'space-between',
                            gap: '0.5rem',
                            boxShadow: 'var(--shadow-sm)',
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.45rem' }}>
                            <span
                              style={{
                                width: 'fit-content',
                                fontSize: '0.7rem',
                                fontWeight: 800,
                                padding: '0.2rem 0.52rem',
                                borderRadius: '999px',
                                background: tile.badgeBg,
                                color: tile.badgeColor,
                              }}
                            >
                              {tile.badge}
                            </span>
                            <button
                              type="button"
                              aria-label={`Flip ${tile.title} architecture details`}
                              aria-pressed={isFlipped}
                              onClick={() => {
                                setPausedFlipKey(null);
                                setFlippedAdvantageId((curr) => (curr === tile.id ? null : tile.id));
                              }}
                              style={{
                                border: `1px solid ${tile.borderColor}`,
                                background: '#fbfaf7',
                                color: tile.badgeColor,
                                borderRadius: '999px',
                                padding: '0.18rem 0.52rem',
                                fontSize: '0.68rem',
                                fontWeight: 700,
                                cursor: 'pointer',
                              }}
                            >
                              Flip / Info
                            </button>
                          </div>

                          <div style={{ display: 'grid', gap: '0.35rem' }}>
                            <h3 style={{ margin: 0, fontSize: '1.02rem', fontWeight: 800 }}>
                              {tile.title}
                            </h3>
                            <p style={{ margin: 0, fontSize: '0.81rem', color: 'var(--ink-muted)', lineHeight: 1.45 }}>
                              {tile.description}
                            </p>
                          </div>

                          <div
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              fontSize: '0.7rem',
                              fontWeight: 700,
                              color: tile.badgeColor,
                            }}
                          >
                            <span>Architecture Promise</span>
                            <span style={{ color: 'var(--ink-muted)' }}>Hover / Tap 3D ↻</span>
                          </div>
                        </div>

                        <div
                          className="flip-3d-face flip-3d-back"
                          style={{
                            position: 'absolute',
                            inset: 0,
                            width: '100%',
                            height: '100%',
                            borderRadius: '0.95rem',
                            padding: '1.15rem',
                            color: '#ffffff',
                            background: tile.backGradient,
                            border: `1px solid ${tile.backAccent}`,
                            boxShadow: 'var(--shadow-md)',
                            overflow: 'hidden',
                            display: 'flex',
                            flexDirection: 'column',
                            justifyContent: 'space-between',
                            gap: '0.5rem',
                          }}
                        >
                          <div className="reel-scan-beam" aria-hidden="true" />
                          <div
                            style={{
                              position: 'relative',
                              zIndex: 2,
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              gap: '0.5rem',
                            }}
                          >
                            <span style={{ fontSize: '0.72rem', fontWeight: 800, color: '#fde68a' }}>
                              ENGINE ARCHITECTURE
                            </span>
                            <button
                              type="button"
                              aria-label={`Show front of ${tile.title}`}
                              onClick={() => {
                                setFlippedAdvantageId(null);
                                setPausedFlipKey(`adv-${tile.id}`);
                              }}
                              style={{
                                border: '1px solid rgba(255,255,255,0.35)',
                                background: 'rgba(0,0,0,0.26)',
                                color: '#ffffff',
                                borderRadius: '999px',
                                padding: '0.16rem 0.5rem',
                                fontSize: '0.68rem',
                                fontWeight: 700,
                                cursor: 'pointer',
                              }}
                            >
                              Front ↺
                            </button>
                          </div>

                          <div style={{ position: 'relative', zIndex: 2, display: 'grid', gap: '0.3rem' }}>
                            <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 800 }}>
                              {tile.backTitle}
                            </h3>
                            <p style={{ margin: 0, fontSize: '0.78rem', color: 'rgba(255,255,255,0.9)', lineHeight: 1.4 }}>
                              {tile.backDetail}
                            </p>
                          </div>

                          <div
                            style={{
                              position: 'relative',
                              zIndex: 2,
                              display: 'flex',
                              gap: '0.35rem',
                              flexWrap: 'wrap',
                            }}
                          >
                            {tile.chips.map((chip) => (
                              <span key={chip} className="kinetic-chip">
                                {chip}
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </>
        )}
      </div>
    </StorefrontChrome>
  );
}
