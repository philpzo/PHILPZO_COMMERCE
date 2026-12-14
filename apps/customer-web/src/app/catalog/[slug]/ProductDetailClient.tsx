'use client';

import React, { useState } from 'react';
import { StatusBadge } from '@philpzo/ui-web';
import { PHILPZO_COLORS } from '@philpzo/design-tokens';
import {
  formatInr,
  getProductFulfillmentMode,
  getProductMeta,
} from '../../../lib/catalog-types';
import { useStorefront } from '../../../components/StorefrontProvider';

export interface ProductVariantView {
  id: string;
  sku: string;
  title: string;
  attributes: Record<string, unknown>;
  weightGrams: number | null;
}

export interface ProductMediaView {
  id: string;
  altText: string;
  provenanceSource: string;
  rightsLicenseBasis: string;
}

export interface ProductOfferView {
  offerId: string;
  rank: number;
  vendor: {
    id: string;
    slug: string | null;
    publicStoreName: string;
    isDemo: boolean;
    demoDisclaimer: string | null;
  };
  sellerSku: string;
  currency: 'INR';
  pricePaise: number;
  formattedPriceInr: string;
  compareAtPricePaise: number | null;
  formattedCompareAtInr: string | null;
  savingsPaise: number;
  conditionNote: string | null;
  dispatchHandlingDays: number | null;
  isDemo: boolean;
  isLowestPrice: boolean;
  rankingMode: string;
  rankingExplanation: string;
  availabilityDisclaimer: string;
}

export function ProductDetailClient({
  productId,
  productSlug,
  productName,
  brandName,
  categorySlug,
  productAttributes,
  variants,
  media,
  offersByVariantId = {},
}: {
  productId: string;
  productSlug: string;
  productName: string;
  brandName: string;
  categorySlug: string;
  productAttributes: Record<string, unknown>;
  variants: ProductVariantView[];
  media: ProductMediaView[];
  offersByVariantId?: Record<string, ProductOfferView[]>;
}) {
  const { addToCart, selectedHub } = useStorefront();
  const [selectedVariantId, setSelectedVariantId] = useState(variants[0]?.id ?? '');
  const [selectedMediaId, setSelectedMediaId] = useState(media[0]?.id ?? '');

  const activeVariant = variants.find((v) => v.id === selectedVariantId) ?? variants[0];
  const activeMedia = media.find((m) => m.id === selectedMediaId) ?? media[0];
  const activeOffers = activeVariant ? (offersByVariantId[activeVariant.id] ?? []) : [];
  const bestOffer = activeOffers[0] ?? null;

  const mode = getProductFulfillmentMode({
    attributes: productAttributes,
    category: { slug: categorySlug },
  });
  const meta = getProductMeta(productAttributes);
  const discountPercent =
    bestOffer && bestOffer.compareAtPricePaise && bestOffer.compareAtPricePaise > bestOffer.pricePaise
      ? Math.round(
          ((bestOffer.compareAtPricePaise - bestOffer.pricePaise) / bestOffer.compareAtPricePaise) *
            100,
        )
      : 0;

  const handleAddOffer = (offer: ProductOfferView, openDrawer = false) => {
    if (!activeVariant) return;
    addToCart(
      {
        productId,
        productSlug,
        productName,
        brandName,
        variantId: activeVariant.id,
        variantTitle: activeVariant.title,
        offerId: offer.offerId,
        vendorName: offer.vendor.publicStoreName,
        pricePaise: offer.pricePaise,
        compareAtPricePaise: offer.compareAtPricePaise,
        fulfillmentMode: mode,
        mediaId: activeMedia?.id ?? null,
      },
      openDrawer,
    );
  };

  return (
    <div style={{ display: 'grid', gap: '1.5rem' }}>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))',
          gap: '1.5rem',
        }}
      >
        <div
          style={{
            backgroundColor: PHILPZO_COLORS.white,
            border: `1px solid ${PHILPZO_COLORS.borderWarm}`,
            borderRadius: '0.9rem',
            padding: '1.25rem',
            display: 'grid',
            gap: '0.9rem',
            alignContent: 'start',
          }}
        >
          <div
            style={{
              aspectRatio: '1 / 1',
              maxHeight: '380px',
              width: '100%',
              backgroundColor: '#fbfaf7',
              borderRadius: '0.75rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '1rem',
            }}
          >
            {activeMedia ? (
              <img
                src={`/api/media/${activeMedia.id}`}
                alt={activeMedia.altText}
                style={{ width: '100%', height: '100%', objectFit: 'contain' }}
              />
            ) : (
              <span style={{ color: PHILPZO_COLORS.charcoalMuted }}>No product image</span>
            )}
          </div>

          {media.length > 1 ? (
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              {media.map((m, idx) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSelectedMediaId(m.id)}
                  style={{
                    padding: '0.35rem 0.65rem',
                    borderRadius: '0.45rem',
                    border:
                      m.id === activeMedia?.id
                        ? `2px solid ${PHILPZO_COLORS.burgundy}`
                        : `1px solid ${PHILPZO_COLORS.borderWarm}`,
                    backgroundColor: PHILPZO_COLORS.white,
                    cursor: 'pointer',
                    fontWeight: 600,
                  }}
                >
                  View {idx + 1}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <div
          style={{
            backgroundColor: PHILPZO_COLORS.white,
            border: `1px solid ${PHILPZO_COLORS.borderWarm}`,
            borderRadius: '0.9rem',
            padding: '1.35rem',
            display: 'grid',
            gap: '1.1rem',
            alignContent: 'start',
          }}
        >
          <div
            style={{
              padding: '0.75rem 0.9rem',
              borderRadius: '0.65rem',
              backgroundColor: mode === 'QUICK' ? '#e6f6ee' : '#f6edf1',
              border: mode === 'QUICK' ? '1px solid #b4e2c9' : '1px solid #e3c8d4',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '0.5rem',
            }}
          >
            <div>
              <strong style={{ color: mode === 'QUICK' ? '#0c7a48' : PHILPZO_COLORS.burgundy, fontSize: '0.92rem' }}>
                {mode === 'QUICK'
                  ? `Express Delivery in ${selectedHub.etaMins} mins`
                  : `Standard Marketplace Delivery (${meta.etaText ?? '2-3 days'})`}
              </strong>
              <div style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>
                {mode === 'QUICK'
                  ? `Dispatched from ${selectedHub.hubName} (${selectedHub.city} ${selectedHub.pincode})`
                  : `Delivering to ${selectedHub.city} ${selectedHub.pincode} · ${selectedHub.capacityLabel}`}
              </div>
            </div>
            <span className="tabular-nums" style={{ fontSize: '0.82rem', fontWeight: 700, color: '#0c7a48' }}>
              ★ {meta.rating.toFixed(1)} ({meta.reviewCount.toLocaleString('en-IN')} ratings)
            </span>
          </div>

          {bestOffer ? (
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.65rem', flexWrap: 'wrap' }}>
              <span className="tabular-nums" style={{ fontSize: '1.85rem', fontWeight: 800, color: 'var(--ink-primary)' }}>
                {formatInr(bestOffer.pricePaise)}
              </span>
              {bestOffer.compareAtPricePaise && bestOffer.compareAtPricePaise > bestOffer.pricePaise ? (
                <>
                  <span
                    className="tabular-nums"
                    style={{ fontSize: '1rem', color: '#8b8379', textDecoration: 'line-through' }}
                  >
                    {formatInr(bestOffer.compareAtPricePaise)}
                  </span>
                  <span style={{ fontSize: '0.92rem', fontWeight: 700, color: '#0c7a48' }}>
                    {discountPercent}% off
                  </span>
                </>
              ) : null}
              <span style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>
                Inclusive of all taxes · Sold by <strong>{bestOffer.vendor.publicStoreName}</strong>
              </span>
            </div>
          ) : null}

          <div>
            <h2 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 700 }}>Select Option</h2>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: '0.55rem' }}>
              {variants.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setSelectedVariantId(v.id)}
                  style={{
                    padding: '0.5rem 0.85rem',
                    borderRadius: '0.55rem',
                    border:
                      v.id === activeVariant?.id
                        ? `2px solid ${PHILPZO_COLORS.burgundy}`
                        : '1px solid var(--border-strong)',
                    backgroundColor:
                      v.id === activeVariant?.id ? '#f8eff3' : PHILPZO_COLORS.white,
                    color: PHILPZO_COLORS.charcoal,
                    fontWeight: v.id === activeVariant?.id ? 700 : 500,
                    cursor: 'pointer',
                    fontSize: '0.84rem',
                  }}
                >
                  {v.title}
                </button>
              ))}
            </div>
          </div>

          {bestOffer ? (
            <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => handleAddOffer(bestOffer, false)}
                className={`add-btn ${mode === 'MARKETPLACE' ? 'add-btn--market' : ''}`}
                style={{ padding: '0.72rem 1.35rem', fontSize: '0.92rem' }}
              >
                Add to Basket
              </button>
              <button
                type="button"
                onClick={() => handleAddOffer(bestOffer, true)}
                style={{
                  background: mode === 'QUICK' ? '#0c7a48' : PHILPZO_COLORS.burgundy,
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '0.55rem',
                  padding: '0.72rem 1.35rem',
                  fontWeight: 700,
                  fontSize: '0.92rem',
                  cursor: 'pointer',
                }}
              >
                Buy Now · {formatInr(bestOffer.pricePaise)}
              </button>
            </div>
          ) : null}

          {meta.highlights.length > 0 ? (
            <div style={{ display: 'grid', gap: '0.35rem' }}>
              <strong style={{ fontSize: '0.88rem' }}>Key Highlights</strong>
              <ul style={{ margin: 0, paddingLeft: '1.15rem', display: 'grid', gap: '0.25rem', fontSize: '0.86rem', color: 'var(--ink-muted)' }}>
                {meta.highlights.map((h) => (
                  <li key={h}>{h}</li>
                ))}
              </ul>
            </div>
          ) : null}

          <div style={{ display: 'grid', gap: '0.65rem', borderTop: '1px solid var(--border-warm)', paddingTop: '0.95rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.4rem' }}>
              <h3 style={{ margin: 0, fontSize: '1rem' }}>
                Compare Verified Sellers ({activeOffers.length})
              </h3>
              <StatusBadge tone="neutral">Sorted: Lowest INR</StatusBadge>
            </div>

            {activeOffers.length === 0 ? (
              <div
                style={{
                  padding: '0.85rem',
                  borderRadius: '0.5rem',
                  backgroundColor: PHILPZO_COLORS.ivoryLight,
                  border: `1px dashed ${PHILPZO_COLORS.borderWarm}`,
                  fontSize: '0.85rem',
                  color: PHILPZO_COLORS.charcoalMuted,
                }}
              >
                No seller offers currently listed for this option.
              </div>
            ) : (
              <div style={{ display: 'grid', gap: '0.65rem' }}>
                {activeOffers.map((offer) => (
                  <div
                    key={offer.offerId}
                    style={{
                      padding: '0.85rem',
                      borderRadius: '0.65rem',
                      border: offer.isLowestPrice
                        ? '2px solid #0c7a48'
                        : `1px solid ${PHILPZO_COLORS.borderWarm}`,
                      backgroundColor: offer.isLowestPrice ? '#f4fbf7' : '#ffffff',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: '0.75rem',
                    }}
                  >
                    <div style={{ display: 'grid', gap: '0.25rem' }}>
                      <div style={{ display: 'flex', gap: '0.45rem', alignItems: 'center', flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: '0.92rem' }}>{offer.vendor.publicStoreName}</strong>
                        {offer.isLowestPrice ? (
                          <StatusBadge tone="success">BEST PRICE</StatusBadge>
                        ) : null}
                      </div>
                      <span style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>
                        {offer.conditionNote ?? 'Verified seller listing'} · SKU {offer.sellerSku}
                      </span>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
                      <div style={{ textAlign: 'right' }}>
                        <div className="tabular-nums" style={{ fontWeight: 800, fontSize: '1.05rem' }}>
                          {formatInr(offer.pricePaise)}
                        </div>
                        {offer.savingsPaise > 0 ? (
                          <div style={{ fontSize: '0.74rem', color: '#0c7a48', fontWeight: 600 }}>
                            Save {formatInr(offer.savingsPaise)}
                          </div>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleAddOffer(offer, true)}
                        className={`add-btn ${mode === 'MARKETPLACE' ? 'add-btn--market' : ''}`}
                      >
                        Select &amp; Buy
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
