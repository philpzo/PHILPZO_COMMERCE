'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { PHILPZO_COLORS } from '@philpzo/design-tokens';
import {
  formatInr,
  getProductFulfillmentMode,
  getProductMeta,
} from '../lib/catalog-types';
import { useStorefront } from './StorefrontProvider';

export function QuickViewModal() {
  const {
    quickViewProduct,
    setQuickViewProduct,
    selectedHub,
    cart,
    addToCart,
    updateQty,
    setCartOpen,
    toggleWishlist,
    isWishlisted,
    toggleCompare,
    isCompared,
  } = useStorefront();

  useEffect(() => {
    if (!quickViewProduct) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setQuickViewProduct(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [quickViewProduct, setQuickViewProduct]);

  if (!quickViewProduct) {
    return null;
  }

  const product = quickViewProduct;
  const mode = getProductFulfillmentMode(product);
  const meta = getProductMeta(product.attributes);
  const offer = product.lowestOffer ?? null;
  const variant = product.defaultVariant ?? null;
  const wishlisted = isWishlisted(product.id);
  const compared = isCompared(product.id);

  const cartKey = offer && variant ? `${variant.id}:${offer.offerId}` : null;
  const existingItem = cartKey ? cart.find((item) => item.key === cartKey) : undefined;
  const qty = existingItem?.quantity ?? 0;

  const handleAddBasket = (openDrawer = false) => {
    if (!offer || !variant) return;
    addToCart(
      {
        productId: product.id,
        productSlug: product.slug,
        productName: product.name,
        brandName: product.brand.name,
        variantId: variant.id,
        variantTitle: variant.title,
        offerId: offer.offerId,
        vendorName: offer.vendorName,
        pricePaise: offer.pricePaise,
        compareAtPricePaise: offer.compareAtPricePaise,
        fulfillmentMode: mode,
        mediaId: product.primaryMedia?.id ?? null,
      },
      openDrawer,
    );
    if (openDrawer) {
      setQuickViewProduct(null);
    }
  };

  const handleBuyNow = () => {
    if (!offer || !variant) return;
    if (qty > 0) {
      setQuickViewProduct(null);
      setCartOpen(true);
      return;
    }
    handleAddBasket(true);
  };

  const savingsPaise =
    offer?.compareAtPricePaise && offer.compareAtPricePaise > offer.pricePaise
      ? offer.compareAtPricePaise - offer.pricePaise
      : 0;

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          setQuickViewProduct(null);
        }
      }}
    >
      <div
        className="modal-card-3d"
        role="dialog"
        aria-modal="true"
        aria-label={product.name}
        style={{
          width: 'min(860px, 95vw)',
          maxHeight: '90vh',
          overflowY: 'auto',
          backgroundColor: 'var(--bg-surface)',
          borderRadius: '1.1rem',
          border: '1px solid var(--border-warm)',
          padding: '1.35rem',
          boxShadow: 'var(--shadow-lg)',
          position: 'relative',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.75rem',
            marginBottom: '1rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <span
              style={{
                fontSize: '0.72rem',
                fontWeight: 700,
                padding: '0.26rem 0.6rem',
                borderRadius: '999px',
                backgroundColor: mode === 'QUICK' ? '#e6f6ee' : '#f6edf1',
                color: mode === 'QUICK' ? '#0c7a48' : PHILPZO_COLORS.burgundy,
                letterSpacing: '0.02em',
              }}
            >
              {mode === 'QUICK'
                ? `⚡ ${selectedHub.etaMins} MINS · ${selectedHub.hubName}`
                : `📦 ${meta.etaText ? `DELIVERY ${meta.etaText.toUpperCase()}` : 'MARKETPLACE · 2-3 DAYS'}`}
            </span>

            {meta.badge ? (
              <span
                style={{
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  padding: '0.26rem 0.6rem',
                  borderRadius: '999px',
                  backgroundColor: '#fef3c7',
                  color: '#92400e',
                }}
              >
                {meta.badge}
              </span>
            ) : null}
          </div>

          <button
            type="button"
            aria-label="Close quick view"
            onClick={() => setQuickViewProduct(null)}
            style={{
              width: '2rem',
              height: '2rem',
              borderRadius: '999px',
              border: '1px solid var(--border-warm)',
              backgroundColor: 'var(--bg-canvas)',
              color: 'var(--ink-primary)',
              fontWeight: 700,
              fontSize: '1rem',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            ✕
          </button>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
            gap: '1.35rem',
            alignItems: 'start',
          }}
        >
          <div
            className="depth-layer-1"
            style={{
              position: 'relative',
              aspectRatio: '1 / 1',
              backgroundColor: '#fbfaf7',
              borderRadius: '0.9rem',
              border: '1px solid var(--border-warm)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '1.1rem',
              overflow: 'hidden',
            }}
          >
            {product.primaryMedia ? (
              <img
                src={`/api/media/${product.primaryMedia.id}`}
                alt={product.primaryMedia.altText || product.name}
                style={{ width: '100%', height: '100%', objectFit: 'contain' }}
              />
            ) : (
              <span style={{ fontSize: '0.85rem', color: 'var(--ink-muted)' }}>
                Studio preview unavailable
              </span>
            )}

            <button
              type="button"
              aria-label={wishlisted ? 'Remove from wishlist' : 'Save to wishlist'}
              aria-pressed={wishlisted}
              onClick={() => toggleWishlist(product.id)}
              style={{
                position: 'absolute',
                top: '0.75rem',
                right: '0.75rem',
                width: '2.25rem',
                height: '2.25rem',
                borderRadius: '999px',
                border: wishlisted
                  ? `1px solid ${PHILPZO_COLORS.burgundy}`
                  : '1px solid var(--border-warm)',
                backgroundColor: wishlisted ? '#fdf2f6' : '#ffffff',
                color: wishlisted ? PHILPZO_COLORS.burgundy : 'var(--ink-muted)',
                fontSize: '1.05rem',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: 'var(--shadow-sm)',
              }}
            >
              {wishlisted ? '♥' : '♡'}
            </button>
          </div>

          <div style={{ display: 'grid', gap: '0.85rem' }}>
            <div style={{ display: 'grid', gap: '0.35rem' }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '0.5rem',
                  flexWrap: 'wrap',
                }}
              >
                <span
                  style={{
                    fontSize: '0.78rem',
                    fontWeight: 700,
                    color: PHILPZO_COLORS.burgundy,
                    textTransform: 'uppercase',
                    letterSpacing: '0.04em',
                  }}
                >
                  {product.brand.name} · {product.category.name}
                </span>

                <span
                  className="tabular-nums"
                  style={{
                    fontSize: '0.78rem',
                    fontWeight: 700,
                    color: '#0c7a48',
                    backgroundColor: '#e6f6ee',
                    padding: '0.2rem 0.5rem',
                    borderRadius: '0.4rem',
                  }}
                >
                  ★ {meta.rating.toFixed(1)} ({meta.reviewCount.toLocaleString('en-IN')} reviews)
                </span>
              </div>

              <h2
                style={{
                  margin: 0,
                  fontSize: '1.35rem',
                  lineHeight: 1.26,
                  color: 'var(--ink-primary)',
                }}
              >
                {product.name}
              </h2>

              <p
                style={{
                  margin: 0,
                  fontSize: '0.84rem',
                  lineHeight: 1.5,
                  color: 'var(--ink-muted)',
                }}
              >
                {variant ? `${variant.title} · ` : ''}
                {offer ? `Sold by ${offer.vendorName}` : 'Multiple verified sellers'}
                {product.offerCount && product.offerCount > 1
                  ? ` (${product.offerCount} seller offers)`
                  : ''}
              </p>
            </div>

            {offer ? (
              <div
                style={{
                  padding: '0.8rem 0.9rem',
                  borderRadius: '0.75rem',
                  backgroundColor: 'var(--bg-canvas)',
                  border: '1px solid var(--border-warm)',
                  display: 'grid',
                  gap: '0.45rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.55rem', flexWrap: 'wrap' }}>
                  <strong className="tabular-nums" style={{ fontSize: '1.55rem', color: 'var(--ink-primary)' }}>
                    {formatInr(offer.pricePaise)}
                  </strong>
                  {offer.compareAtPricePaise && offer.compareAtPricePaise > offer.pricePaise ? (
                    <span
                      className="tabular-nums"
                      style={{
                        fontSize: '0.92rem',
                        color: '#8b8379',
                        textDecoration: 'line-through',
                      }}
                    >
                      MRP {formatInr(offer.compareAtPricePaise)}
                    </span>
                  ) : null}
                  {offer.discountPercent > 0 ? (
                    <span
                      className="tabular-nums"
                      style={{
                        fontSize: '0.76rem',
                        fontWeight: 800,
                        padding: '0.2rem 0.48rem',
                        borderRadius: '0.35rem',
                        backgroundColor: '#fef3c7',
                        color: '#92400e',
                      }}
                    >
                      {offer.discountPercent}% OFF
                    </span>
                  ) : null}
                </div>

                <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', alignItems: 'center' }}>
                  <span
                    style={{
                      fontSize: '0.73rem',
                      fontWeight: 700,
                      padding: '0.2rem 0.5rem',
                      borderRadius: '0.35rem',
                      backgroundColor: '#eef2ff',
                      color: '#1e40af',
                    }}
                  >
                    🏦 5% Instant UPI Cashback · Bank Offers Available
                  </span>
                  {savingsPaise > 0 ? (
                    <span className="tabular-nums" style={{ fontSize: '0.75rem', color: '#0c7a48', fontWeight: 700 }}>
                      You save {formatInr(savingsPaise)}
                    </span>
                  ) : null}
                </div>
              </div>
            ) : (
              <div
                style={{
                  padding: '0.75rem 0.9rem',
                  borderRadius: '0.75rem',
                  backgroundColor: 'var(--bg-canvas)',
                  border: '1px solid var(--border-warm)',
                  fontSize: '0.85rem',
                  color: 'var(--ink-muted)',
                }}
              >
                Check product page for live seller pricing and availability.
              </div>
            )}

            {meta.highlights.length > 0 ? (
              <div style={{ display: 'grid', gap: '0.35rem' }}>
                <strong style={{ fontSize: '0.8rem', color: 'var(--ink-primary)' }}>
                  Key Highlights
                </strong>
                <ul
                  style={{
                    margin: 0,
                    paddingLeft: '1.1rem',
                    display: 'grid',
                    gap: '0.25rem',
                    fontSize: '0.82rem',
                    color: 'var(--ink-muted)',
                  }}
                >
                  {meta.highlights.slice(0, 4).map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            ) : (
              <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--ink-muted)', lineHeight: 1.5 }}>
                {product.description}
              </p>
            )}

            <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'center' }}>
              {offer && variant ? (
                <>
                  {qty > 0 && cartKey ? (
                    <div
                      className={`qty-stepper ${mode === 'MARKETPLACE' ? 'qty-stepper--market' : ''}`}
                      style={{ padding: '0.15rem 0.25rem' }}
                    >
                      <button
                        type="button"
                        aria-label={`Decrease ${product.name} quantity`}
                        onClick={() => updateQty(cartKey, qty - 1)}
                      >
                        -
                      </button>
                      <span style={{ padding: '0 0.55rem' }}>{qty} in Basket</span>
                      <button
                        type="button"
                        aria-label={`Increase ${product.name} quantity`}
                        onClick={() => updateQty(cartKey, qty + 1)}
                      >
                        +
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleAddBasket(false)}
                      className={`add-btn ${mode === 'MARKETPLACE' ? 'add-btn--market' : ''}`}
                      style={{ padding: '0.6rem 1.05rem', fontSize: '0.86rem' }}
                    >
                      + Add to Basket
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleBuyNow}
                    style={{
                      padding: '0.62rem 1.15rem',
                      borderRadius: '0.55rem',
                      border: 'none',
                      backgroundColor: PHILPZO_COLORS.burgundy,
                      color: '#ffffff',
                      fontWeight: 700,
                      fontSize: '0.86rem',
                      cursor: 'pointer',
                    }}
                  >
                    Buy Now
                  </button>
                </>
              ) : null}

              <button
                type="button"
                onClick={() => toggleWishlist(product.id)}
                style={{
                  padding: '0.58rem 0.85rem',
                  borderRadius: '0.55rem',
                  border: wishlisted
                    ? `1px solid ${PHILPZO_COLORS.burgundy}`
                    : '1px solid var(--border-warm)',
                  backgroundColor: wishlisted ? '#fdf2f6' : 'var(--bg-surface)',
                  color: wishlisted ? PHILPZO_COLORS.burgundy : 'var(--ink-primary)',
                  fontWeight: 600,
                  fontSize: '0.82rem',
                  cursor: 'pointer',
                }}
              >
                {wishlisted ? '♥ Saved' : '♡ Save'}
              </button>

              <button
                type="button"
                onClick={() => toggleCompare(product)}
                style={{
                  padding: '0.58rem 0.85rem',
                  borderRadius: '0.55rem',
                  border: compared
                    ? '1px solid var(--brand-gold)'
                    : '1px solid var(--border-warm)',
                  backgroundColor: compared ? '#fef9eb' : 'var(--bg-surface)',
                  color: 'var(--ink-primary)',
                  fontWeight: 600,
                  fontSize: '0.82rem',
                  cursor: 'pointer',
                }}
              >
                {compared ? '✓ Comparing' : '+ Compare'}
              </button>
            </div>

            <div
              style={{
                paddingTop: '0.65rem',
                borderTop: '1px solid var(--border-warm)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '0.75rem',
                flexWrap: 'wrap',
              }}
            >
              <span style={{ fontSize: '0.75rem', color: 'var(--ink-muted)' }}>
                {product.variantCount} variant{product.variantCount === 1 ? '' : 's'} · Open-Box Verified
              </span>
              <Link
                href={`/catalog/${product.slug}`}
                onClick={() => setQuickViewProduct(null)}
                style={{
                  fontSize: '0.84rem',
                  fontWeight: 700,
                  color: PHILPZO_COLORS.burgundy,
                  textDecoration: 'none',
                }}
              >
                Full Product Details →
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
