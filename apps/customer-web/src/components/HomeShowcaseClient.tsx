'use client';

import React from 'react';
import Link from 'next/link';
import { StatePanel } from '@philpzo/ui-web';
import { PHILPZO_COLORS } from '@philpzo/design-tokens';
import {
  getProductFulfillmentMode,
  type CategoryNode,
  type PublicProductSummary,
} from '../lib/catalog-types';
import { ProductCard } from './ProductCard';
import { StorefrontChrome } from './StorefrontChrome';
import { useStorefront } from './StorefrontProvider';

export function HomeShowcaseClient({
  categories,
  products,
  apiError,
}: {
  categories: CategoryNode[];
  products: PublicProductSummary[];
  apiError: string | null;
}) {
  const { activeMode, selectedHub } = useStorefront();

  const quickProducts = products.filter((p) => getProductFulfillmentMode(p) === 'QUICK');
  const marketProducts = products.filter((p) => getProductFulfillmentMode(p) === 'MARKETPLACE');

  const showQuick = activeMode === 'ALL' || activeMode === 'QUICK';
  const showMarket = activeMode === 'ALL' || activeMode === 'MARKETPLACE';

  return (
    <StorefrontChrome>
      <div style={{ display: 'grid', gap: '2rem' }}>
        <section className="hero-grid" aria-label="Featured Storefronts">
          <div className="hero-card" style={{ backgroundColor: '#193b2d' }}>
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
                  'linear-gradient(90deg, rgba(16, 44, 32, 0.92) 0%, rgba(16, 44, 32, 0.72) 56%, rgba(16, 44, 32, 0.12) 100%)',
                color: '#ffffff',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: '0.85rem',
              }}
            >
              <div style={{ display: 'grid', gap: '0.55rem', maxWidth: '34ch' }}>
                <span
                  style={{
                    display: 'inline-block',
                    width: 'fit-content',
                    background: '#0c7a48',
                    color: '#ffffff',
                    padding: '0.26rem 0.6rem',
                    borderRadius: '0.4rem',
                    fontSize: '0.74rem',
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
                    fontSize: 'clamp(1.65rem, 2.5vw, 2.2rem)',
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
              <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap' }}>
                <Link
                  href="/catalog?mode=quick"
                  style={{
                    background: '#ffffff',
                    color: '#0c7a48',
                    textDecoration: 'none',
                    fontWeight: 700,
                    fontSize: '0.86rem',
                    padding: '0.6rem 1.05rem',
                    borderRadius: '0.55rem',
                  }}
                >
                  Shop {selectedHub.etaMins}-Min Express
                </Link>
              </div>
            </div>
          </div>

          <div className="hero-card" style={{ backgroundColor: '#3f1b2b' }}>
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
                  'linear-gradient(90deg, rgba(46, 18, 31, 0.94) 0%, rgba(46, 18, 31, 0.76) 58%, rgba(46, 18, 31, 0.14) 100%)',
                color: '#ffffff',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: '0.85rem',
              }}
            >
              <div style={{ display: 'grid', gap: '0.55rem', maxWidth: '34ch' }}>
                <span
                  style={{
                    display: 'inline-block',
                    width: 'fit-content',
                    background: PHILPZO_COLORS.antiqueGold,
                    color: '#221f1d',
                    padding: '0.26rem 0.6rem',
                    borderRadius: '0.4rem',
                    fontSize: '0.74rem',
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
                    fontSize: 'clamp(1.55rem, 2.3vw, 2.05rem)',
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
              <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap' }}>
                <Link
                  href="/catalog?mode=marketplace"
                  style={{
                    background: PHILPZO_COLORS.antiqueGold,
                    color: '#221f1d',
                    textDecoration: 'none',
                    fontWeight: 700,
                    fontSize: '0.86rem',
                    padding: '0.6rem 1.05rem',
                    borderRadius: '0.55rem',
                  }}
                >
                  Explore Marketplace Deals
                </Link>
              </div>
            </div>
          </div>
        </section>

        {apiError ? (
          <StatePanel
            state="error"
            title="Storefront Temporarily Unavailable"
            description={apiError}
          />
        ) : (
          <>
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
                  gridTemplateColumns: 'repeat(auto-fill, minmax(175px, 1fr))',
                  gap: '0.8rem',
                }}
              >
                {categories.map((cat) => {
                  const isQuickCat = [
                    'groceries-fresh',
                    'dairy-breakfast',
                    'snacks-beverages',
                  ].includes(cat.slug);
                  return (
                    <Link
                      key={cat.id}
                      href={`/catalog?category=${encodeURIComponent(cat.slug)}`}
                      className="category-tile"
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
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
                      </div>
                      <strong style={{ fontSize: '0.95rem', color: 'var(--ink-primary)' }}>
                        {cat.name}
                      </strong>
                      <span style={{ fontSize: '0.76rem', color: 'var(--ink-muted)', lineHeight: 1.35 }}>
                        {cat.description ?? 'Browse curated items'}
                      </span>
                    </Link>
                  );
                })}
              </div>
            </section>

            {showQuick && quickProducts.length > 0 ? (
              <section style={{ display: 'grid', gap: '0.95rem' }}>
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

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(225px, 1fr))',
                    gap: '1rem',
                  }}
                >
                  {quickProducts.map((p) => (
                    <ProductCard key={p.id} product={p} />
                  ))}
                </div>
              </section>
            ) : null}

            {showMarket && marketProducts.length > 0 ? (
              <section style={{ display: 'grid', gap: '0.95rem' }}>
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

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(235px, 1fr))',
                    gap: '1rem',
                  }}
                >
                  {marketProducts.map((p) => (
                    <ProductCard key={p.id} product={p} />
                  ))}
                </div>
              </section>
            ) : null}
          </>
        )}
      </div>
    </StorefrontChrome>
  );
}
