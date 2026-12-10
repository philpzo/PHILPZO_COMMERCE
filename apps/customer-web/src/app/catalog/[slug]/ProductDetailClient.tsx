'use client';

import React, { useState } from 'react';
import { StatusBadge } from '@philpzo/ui-web';
import { PHILPZO_COLORS } from '@philpzo/design-tokens';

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
  variants,
  media,
  offersByVariantId = {},
}: {
  variants: ProductVariantView[];
  media: ProductMediaView[];
  offersByVariantId?: Record<string, ProductOfferView[]>;
}) {
  const [selectedVariantId, setSelectedVariantId] = useState(variants[0]?.id ?? '');
  const [selectedMediaId, setSelectedMediaId] = useState(media[0]?.id ?? '');

  const activeVariant = variants.find((v) => v.id === selectedVariantId) ?? variants[0];
  const activeMedia = media.find((m) => m.id === selectedMediaId) ?? media[0];
  const activeOffers = activeVariant ? (offersByVariantId[activeVariant.id] ?? []) : [];

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
        gap: '1.5rem',
      }}
    >
      <div
        style={{
          backgroundColor: PHILPZO_COLORS.white,
          border: `1px solid ${PHILPZO_COLORS.borderWarm}`,
          borderRadius: '0.75rem',
          padding: '1.25rem',
          display: 'grid',
          gap: '0.85rem',
        }}
      >
        <div
          style={{
            height: '240px',
            backgroundColor: PHILPZO_COLORS.ivoryLight,
            borderRadius: '0.5rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {activeMedia ? (
            <img
              src={`/api/media/${activeMedia.id}`}
              alt={activeMedia.altText}
              style={{ width: '160px', height: '160px', objectFit: 'contain' }}
            />
          ) : (
            <span style={{ color: PHILPZO_COLORS.charcoalMuted }}>No approved image</span>
          )}
        </div>

        {activeMedia ? (
          <div style={{ fontSize: '0.78rem', color: PHILPZO_COLORS.charcoalMuted }}>
            Provenance: {activeMedia.provenanceSource} · {activeMedia.rightsLicenseBasis}
          </div>
        ) : null}

        {media.length > 1 ? (
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            {media.map((m, idx) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setSelectedMediaId(m.id)}
                style={{
                  padding: '0.35rem 0.65rem',
                  borderRadius: '0.4rem',
                  border:
                    m.id === activeMedia?.id
                      ? `2px solid ${PHILPZO_COLORS.burgundy}`
                      : `1px solid ${PHILPZO_COLORS.borderWarm}`,
                  backgroundColor: PHILPZO_COLORS.white,
                  cursor: 'pointer',
                }}
              >
                Image {idx + 1}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      <div
        style={{
          backgroundColor: PHILPZO_COLORS.white,
          border: `1px solid ${PHILPZO_COLORS.borderWarm}`,
          borderRadius: '0.75rem',
          padding: '1.25rem',
          display: 'grid',
          gap: '1rem',
          alignContent: 'start',
        }}
      >
        <div>
          <h2 style={{ margin: 0, fontSize: '1.05rem' }}>Select Variant</h2>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: '0.6rem' }}>
            {variants.map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => setSelectedVariantId(v.id)}
                style={{
                  padding: '0.45rem 0.8rem',
                  borderRadius: '0.45rem',
                  border:
                    v.id === activeVariant?.id
                      ? `2px solid ${PHILPZO_COLORS.burgundy}`
                      : `1px solid ${PHILPZO_COLORS.borderWarm}`,
                  backgroundColor:
                    v.id === activeVariant?.id ? PHILPZO_COLORS.warmIvory : PHILPZO_COLORS.white,
                  cursor: 'pointer',
                  fontWeight: 600,
                }}
              >
                {v.title}
              </button>
            ))}
          </div>
        </div>

        {activeVariant ? (
          <div style={{ display: 'grid', gap: '0.5rem', fontSize: '0.9rem' }}>
            <div>
              SKU:{' '}
              <code style={{ fontFamily: 'var(--font-mono, monospace)' }}>{activeVariant.sku}</code>
            </div>
            {activeVariant.weightGrams ? <div>Weight: {activeVariant.weightGrams} g</div> : null}
            <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
              {Object.entries(activeVariant.attributes).map(([k, val]) => (
                <StatusBadge key={k} tone="neutral">
                  {k}: {String(val)}
                </StatusBadge>
              ))}
            </div>
          </div>
        ) : null}

        <div
          style={{
            display: 'grid',
            gap: '0.75rem',
            borderTop: `1px solid ${PHILPZO_COLORS.borderWarm}`,
            paddingTop: '1rem',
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
            <h3 style={{ margin: 0, fontSize: '1rem' }}>
              Vendor Offers Comparison ({activeOffers.length})
            </h3>
            <StatusBadge tone="neutral">Deterministic INR Price Baseline</StatusBadge>
          </div>

          {activeOffers.length === 0 ? (
            <div
              style={{
                padding: '0.85rem',
                borderRadius: '0.5rem',
                backgroundColor: PHILPZO_COLORS.ivoryLight,
                border: `1px solid ${PHILPZO_COLORS.borderWarm}`,
                fontSize: '0.85rem',
                color: PHILPZO_COLORS.charcoalMuted,
              }}
            >
              No approved vendor offers are listed for this variant yet. Real-time inventory, cart,
              and checkout activate in Phases 5–7.
            </div>
          ) : (
            <div style={{ display: 'grid', gap: '0.65rem' }}>
              {activeOffers.map((offer) => (
                <div
                  key={offer.offerId}
                  style={{
                    padding: '0.85rem',
                    borderRadius: '0.55rem',
                    backgroundColor:
                      offer.rank === 1 ? PHILPZO_COLORS.ivoryLight : PHILPZO_COLORS.white,
                    border:
                      offer.rank === 1
                        ? `2px solid ${PHILPZO_COLORS.antiqueGold}`
                        : `1px solid ${PHILPZO_COLORS.borderWarm}`,
                    display: 'grid',
                    gap: '0.35rem',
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
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.45rem',
                        flexWrap: 'wrap',
                      }}
                    >
                      <StatusBadge tone={offer.rank === 1 ? 'brand' : 'neutral'}>
                        Rank #{offer.rank}
                      </StatusBadge>
                      <strong style={{ fontSize: '0.96rem' }}>
                        {offer.vendor.publicStoreName}
                      </strong>
                      {offer.isDemo || offer.vendor.isDemo ? (
                        <StatusBadge tone="warning">DEMO</StatusBadge>
                      ) : null}
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <span
                        style={{
                          fontSize: '1.15rem',
                          fontWeight: 700,
                          color: PHILPZO_COLORS.burgundy,
                        }}
                      >
                        {offer.formattedPriceInr}
                      </span>
                      {offer.formattedCompareAtInr ? (
                        <span
                          style={{
                            marginLeft: '0.5rem',
                            fontSize: '0.82rem',
                            textDecoration: 'line-through',
                            color: PHILPZO_COLORS.charcoalMuted,
                          }}
                        >
                          {offer.formattedCompareAtInr}
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <div style={{ fontSize: '0.8rem', color: PHILPZO_COLORS.charcoalMuted }}>
                    Seller SKU:{' '}
                    <code style={{ fontFamily: 'var(--font-mono, monospace)' }}>
                      {offer.sellerSku}
                    </code>
                    {offer.dispatchHandlingDays
                      ? ` · Dispatch handling: ${offer.dispatchHandlingDays} day(s)`
                      : ''}
                  </div>
                  <div style={{ fontSize: '0.8rem', color: PHILPZO_COLORS.charcoal }}>
                    {offer.rankingExplanation}
                  </div>
                  {offer.vendor.demoDisclaimer ? (
                    <div style={{ fontSize: '0.75rem', color: PHILPZO_COLORS.warning }}>
                      {offer.vendor.demoDisclaimer}
                    </div>
                  ) : null}
                </div>
              ))}
              <div style={{ fontSize: '0.76rem', color: PHILPZO_COLORS.charcoalMuted }}>
                {activeOffers[0]?.availabilityDisclaimer}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
