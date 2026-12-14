'use client';

import React from 'react';
import Link from 'next/link';
import { PHILPZO_COLORS } from '@philpzo/design-tokens';
import {
  formatInr,
  getProductFulfillmentMode,
  getProductMeta,
  type PublicProductSummary,
} from '../lib/catalog-types';
import { useStorefront } from './StorefrontProvider';
import { Tilt3DCard } from './Tilt3DCard';

export function ProductCard({ product }: { product: PublicProductSummary }) {
  const {
    cart,
    addToCart,
    updateQty,
    selectedHub,
    toggleWishlist,
    isWishlisted,
    toggleCompare,
    isCompared,
    setQuickViewProduct,
  } = useStorefront();

  const mode = getProductFulfillmentMode(product);
  const meta = getProductMeta(product.attributes);
  const offer = product.lowestOffer ?? null;
  const variant = product.defaultVariant ?? null;

  const cartKey = offer && variant ? `${variant.id}:${offer.offerId}` : null;
  const existingItem = cartKey ? cart.find((c) => c.key === cartKey) : undefined;
  const qty = existingItem?.quantity ?? 0;

  const wishlisted = isWishlisted(product.id);
  const compared = isCompared(product.id);
  const microOfferText =
    meta.badge ??
    (offer && offer.pricePaise >= 20000 ? '5% UPI Cashback' : 'Best Seller');

  const handleAdd = () => {
    if (!offer || !variant) return;
    addToCart({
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
    });
  };

  return (
    <Tilt3DCard className="product-card" maxTilt={7}>
      <div
        className="depth-layer-2"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '0.35rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.3rem',
              fontSize: '0.7rem',
              fontWeight: 700,
              padding: '0.2rem 0.48rem',
              borderRadius: '0.35rem',
              backgroundColor: mode === 'QUICK' ? '#e6f6ee' : '#f6edf1',
              color: mode === 'QUICK' ? '#0c7a48' : PHILPZO_COLORS.burgundy,
              letterSpacing: '0.02em',
            }}
          >
            {mode === 'QUICK' ? <span className="quick-pulse-dot" aria-hidden="true" /> : null}
            {mode === 'QUICK'
              ? `${selectedHub.etaMins} MINS`
              : meta.etaText
                ? `DELIVERY ${meta.etaText.toUpperCase()}`
                : 'MARKETPLACE'}
          </span>

          {offer && offer.discountPercent > 0 ? (
            <span
              style={{
                fontSize: '0.7rem',
                fontWeight: 700,
                padding: '0.2rem 0.45rem',
                borderRadius: '0.35rem',
                backgroundColor: '#fef3c7',
                color: '#92400e',
              }}
            >
              {offer.discountPercent}% OFF
            </span>
          ) : null}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', flexShrink: 0 }}>
          <button
            type="button"
            onClick={() => setQuickViewProduct(product)}
            aria-label={`Quick view ${product.name}`}
            title="Quick View"
            style={{
              width: '28px',
              height: '28px',
              borderRadius: '999px',
              border: '1px solid var(--border-warm)',
              background: 'rgba(255, 255, 255, 0.9)',
              color: 'var(--ink-muted)',
              display: 'grid',
              placeItems: 'center',
              cursor: 'pointer',
              padding: 0,
              boxShadow: '0 2px 6px rgba(34, 31, 29, 0.08)',
            }}
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
          </button>

          <button
            type="button"
            onClick={() => toggleWishlist(product.id)}
            aria-label={
              wishlisted ? `Remove ${product.name} from wishlist` : `Save ${product.name} to wishlist`
            }
            aria-pressed={wishlisted}
            title={wishlisted ? 'Saved to Wishlist' : 'Save to Wishlist'}
            style={{
              width: '28px',
              height: '28px',
              borderRadius: '999px',
              border: wishlisted
                ? `1px solid ${PHILPZO_COLORS.burgundy}`
                : '1px solid var(--border-warm)',
              background: wishlisted ? '#fceef2' : 'rgba(255, 255, 255, 0.9)',
              color: wishlisted ? '#b91c1c' : 'var(--ink-muted)',
              display: 'grid',
              placeItems: 'center',
              cursor: 'pointer',
              padding: 0,
              boxShadow: '0 2px 6px rgba(34, 31, 29, 0.08)',
            }}
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill={wishlisted ? PHILPZO_COLORS.burgundy : 'none'}
              stroke={wishlisted ? PHILPZO_COLORS.burgundy : 'currentColor'}
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M12 21s-7-4.35-9.33-8.36C.8 9.45 2.4 5.5 6.3 5.05c2.2-.25 4.2.8 5.7 2.55 1.5-1.75 3.5-2.8 5.7-2.55 3.9.45 5.5 4.4 3.63 7.59C19 16.65 12 21 12 21z" />
            </svg>
          </button>
        </div>
      </div>

      <div className="depth-layer-1" style={{ position: 'relative' }}>
        <Link href={`/catalog/${product.slug}`} className="product-card-media">
          {product.primaryMedia ? (
            <img
              src={`/api/media/${product.primaryMedia.id}`}
              alt={product.primaryMedia.altText || product.name}
            />
          ) : (
            <span style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>No image</span>
          )}
        </Link>

        <span
          className="glass-pill depth-layer-2"
          style={{
            position: 'absolute',
            left: '0.45rem',
            bottom: '0.45rem',
            fontSize: '0.66rem',
            fontWeight: 700,
            padding: '0.18rem 0.48rem',
            borderRadius: '999px',
            background: 'rgba(255, 255, 255, 0.9)',
            color: PHILPZO_COLORS.antiqueGoldAccessible,
            border: '1px solid rgba(214, 168, 75, 0.45)',
            pointerEvents: 'none',
            boxShadow: '0 4px 10px rgba(34, 31, 29, 0.08)',
          }}
        >
          {microOfferText}
        </span>
      </div>

      <div style={{ display: 'grid', gap: '0.28rem', flex: 1 }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            fontSize: '0.74rem',
            color: 'var(--ink-muted)',
          }}
        >
          <span style={{ fontWeight: 600 }}>{product.brand.name}</span>
          <span className="tabular-nums" style={{ color: '#0c7a48', fontWeight: 700 }}>
            ★ {meta.rating.toFixed(1)} ({meta.reviewCount.toLocaleString('en-IN')})
          </span>
        </div>

        <Link
          href={`/catalog/${product.slug}`}
          style={{
            textDecoration: 'none',
            fontWeight: 700,
            fontSize: '0.94rem',
            lineHeight: 1.32,
            color: 'var(--ink-primary)',
            display: '-webkit-box',
            WebkitLineClamp: 2,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden',
          }}
        >
          {product.name}
        </Link>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.4rem',
            flexWrap: 'wrap',
            fontSize: '0.75rem',
            color: 'var(--ink-muted)',
          }}
        >
          <span>
            {variant ? variant.title : `${product.variantCount} options`}
            {product.offerCount && product.offerCount > 1
              ? ` · ${product.offerCount} Sellers`
              : ''}
          </span>

          <button
            type="button"
            onClick={() => toggleCompare(product)}
            aria-pressed={compared}
            style={{
              fontSize: '0.68rem',
              fontWeight: 700,
              padding: '0.16rem 0.48rem',
              borderRadius: '999px',
              border: compared
                ? `1px solid ${PHILPZO_COLORS.burgundy}`
                : '1px solid var(--border-strong)',
              background: compared ? '#f6edf1' : '#fbfaf7',
              color: compared ? PHILPZO_COLORS.burgundy : 'var(--ink-muted)',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            {compared ? '✓ Compare' : '+ Compare'}
          </button>
        </div>
      </div>

      <div
        className="depth-layer-1"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.5rem',
          paddingTop: '0.45rem',
          borderTop: '1px solid #f1ece2',
          marginTop: 'auto',
        }}
      >
        <div>
          {offer ? (
            <div style={{ display: 'grid', gap: '0.08rem' }}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.4rem', flexWrap: 'wrap' }}>
                <strong className="tabular-nums" style={{ fontSize: '1.05rem', color: 'var(--ink-primary)' }}>
                  {formatInr(offer.pricePaise)}
                </strong>
                {offer.compareAtPricePaise && offer.compareAtPricePaise > offer.pricePaise ? (
                  <span
                    className="tabular-nums"
                    style={{
                      fontSize: '0.78rem',
                      color: '#8b8379',
                      textDecoration: 'line-through',
                    }}
                  >
                    {formatInr(offer.compareAtPricePaise)}
                  </span>
                ) : null}
              </div>
              <span style={{ fontSize: '0.66rem', color: '#0c7a48', fontWeight: 600 }}>
                5% UPI Cashback
              </span>
            </div>
          ) : (
            <span style={{ fontSize: '0.8rem', color: 'var(--ink-muted)' }}>Check sellers</span>
          )}
        </div>

        {offer && variant ? (
          qty > 0 && cartKey ? (
            <div
              className={`qty-stepper ${mode === 'MARKETPLACE' ? 'qty-stepper--market' : ''}`}
            >
              <button
                type="button"
                aria-label={`Decrease ${product.name} quantity`}
                onClick={() => updateQty(cartKey, qty - 1)}
              >
                -
              </button>
              <span style={{ padding: '0 0.35rem' }}>{qty}</span>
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
              onClick={handleAdd}
              className={`add-btn ${mode === 'MARKETPLACE' ? 'add-btn--market' : ''}`}
            >
              + ADD
            </button>
          )
        ) : (
          <Link
            href={`/catalog/${product.slug}`}
            className="add-btn add-btn--market"
            style={{ textDecoration: 'none' }}
          >
            View
          </Link>
        )}
      </div>
    </Tilt3DCard>
  );
}
