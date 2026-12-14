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

export function ProductCard({ product }: { product: PublicProductSummary }) {
  const { cart, addToCart, updateQty, selectedHub } = useStorefront();
  const mode = getProductFulfillmentMode(product);
  const meta = getProductMeta(product.attributes);
  const offer = product.lowestOffer ?? null;
  const variant = product.defaultVariant ?? null;

  const cartKey = offer && variant ? `${variant.id}:${offer.offerId}` : null;
  const existingItem = cartKey ? cart.find((c) => c.key === cartKey) : undefined;
  const qty = existingItem?.quantity ?? 0;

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
    <article className="product-card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
        <span
          style={{
            fontSize: '0.7rem',
            fontWeight: 700,
            padding: '0.2rem 0.48rem',
            borderRadius: '0.35rem',
            backgroundColor: mode === 'QUICK' ? '#e6f6ee' : '#f6edf1',
            color: mode === 'QUICK' ? '#0c7a48' : PHILPZO_COLORS.burgundy,
            letterSpacing: '0.02em',
          }}
        >
          {mode === 'QUICK' ? `${selectedHub.etaMins} MINS` : meta.etaText ? `DELIVERY ${meta.etaText.toUpperCase()}` : 'MARKETPLACE'}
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
        ) : meta.badge ? (
          <span
            style={{
              fontSize: '0.68rem',
              fontWeight: 700,
              color: PHILPZO_COLORS.antiqueGoldAccessible,
            }}
          >
            {meta.badge}
          </span>
        ) : null}
      </div>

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

      <div style={{ display: 'grid', gap: '0.28rem', flex: 1 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.74rem', color: 'var(--ink-muted)' }}>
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

        <div style={{ fontSize: '0.76rem', color: 'var(--ink-muted)' }}>
          {variant ? variant.title : `${product.variantCount} options`}
          {product.offerCount && product.offerCount > 1
            ? ` · ${product.offerCount} Sellers`
            : ''}
        </div>
      </div>

      <div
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
    </article>
  );
}
