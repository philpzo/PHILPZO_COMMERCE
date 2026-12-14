'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StatusBadge } from '@philpzo/ui-web';
import { PHILPZO_COLORS } from '@philpzo/design-tokens';
import {
  DELIVERY_HUBS,
  formatInr,
  getProductFulfillmentMode,
  getProductMeta,
  type PublicProductSummary,
} from '../../../lib/catalog-types';
import { useStorefront } from '../../../components/StorefrontProvider';
import { CinematicFlipStage } from '../../../components/CinematicFlipStage';
import { Tilt3DCard } from '../../../components/Tilt3DCard';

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

function buildRatingBreakdown(rating: number, totalReviews: number) {
  const clamped = Math.min(5, Math.max(3, rating));
  const boost = (clamped - 3) / 2; // 0 to 1
  const raw5 = Math.round(42 + boost * 32);
  const raw4 = Math.round(28 - boost * 8);
  const raw3 = Math.round(14 - boost * 9);
  const raw2 = Math.round(9 - boost * 6);
  const raw1 = Math.max(2, 100 - (raw5 + raw4 + raw3 + raw2));
  const sum = raw5 + raw4 + raw3 + raw2 + raw1;
  const pct5 = raw5 + (100 - sum);

  const rows = [
    { stars: 5, pct: pct5, color: '#0c7a48' },
    { stars: 4, pct: raw4, color: '#16a34a' },
    { stars: 3, pct: raw3, color: '#d97706' },
    { stars: 2, pct: raw2, color: '#ea580c' },
    { stars: 1, pct: raw1, color: '#dc2626' },
  ];

  return rows.map((row) => ({
    ...row,
    count: Math.max(0, Math.round((totalReviews * row.pct) / 100)),
  }));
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
  const {
    addToCart,
    selectedHub,
    isWishlisted,
    toggleWishlist,
    isCompared,
    toggleCompare,
    recordProductView,
    deliverySlot,
  } = useStorefront();

  const [selectedVariantId, setSelectedVariantId] = useState(variants[0]?.id ?? '');
  const [selectedMediaId, setSelectedMediaId] = useState(media[0]?.id ?? '');
  const [pincodeInput, setPincodeInput] = useState(selectedHub.pincode);
  const [checkedPincode, setCheckedPincode] = useState(selectedHub.pincode);
  const [pincodeError, setPincodeError] = useState<string | null>(null);
  const [hoveredOfferId, setHoveredOfferId] = useState<string | null>(null);

  const activeVariant = variants.find((v) => v.id === selectedVariantId) ?? variants[0];
  const activeMedia = media.find((m) => m.id === selectedMediaId) ?? media[0];
  const activeOffers = useMemo(
    () => (activeVariant ? (offersByVariantId[activeVariant.id] ?? []) : []),
    [activeVariant, offersByVariantId],
  );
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

  const productSummary: PublicProductSummary = useMemo(() => {
    const firstVariant = variants[0] ?? null;
    const firstOfferList = firstVariant ? (offersByVariantId[firstVariant.id] ?? []) : [];
    const leadOffer = bestOffer ?? firstOfferList[0] ?? null;
    const leadVariant = activeVariant ?? firstVariant;
    const brandSlug = brandName.toLowerCase().replace(/[^a-z0-9]+/g, '-');

    return {
      id: productId,
      slug: productSlug,
      name: productName,
      description: '',
      attributes: productAttributes,
      isDemo: false,
      demoLabel: null,
      category: {
        id: categorySlug,
        slug: categorySlug,
        name: categorySlug,
      },
      brand: {
        id: brandSlug,
        slug: brandSlug,
        name: brandName,
        isDemo: false,
      },
      variantCount: variants.length,
      defaultVariant: leadVariant
        ? {
            id: leadVariant.id,
            sku: leadVariant.sku,
            title: leadVariant.title,
            attributes: leadVariant.attributes,
          }
        : null,
      offerCount: activeOffers.length,
      lowestOffer: leadOffer
        ? {
            offerId: leadOffer.offerId,
            variantId: leadVariant?.id ?? '',
            pricePaise: leadOffer.pricePaise,
            formattedPriceInr: leadOffer.formattedPriceInr,
            compareAtPricePaise: leadOffer.compareAtPricePaise,
            formattedCompareAtInr: leadOffer.formattedCompareAtInr,
            savingsPaise: leadOffer.savingsPaise,
            discountPercent,
            vendorName: leadOffer.vendor.publicStoreName,
            dispatchHandlingDays: leadOffer.dispatchHandlingDays,
          }
        : null,
      primaryMedia: media[0]
        ? {
            id: media[0].id,
            altText: media[0].altText,
          }
        : null,
    };
  }, [
    productId,
    productSlug,
    productName,
    brandName,
    categorySlug,
    productAttributes,
    variants,
    offersByVariantId,
    bestOffer,
    activeVariant,
    activeOffers.length,
    discountPercent,
    media,
  ]);

  const recordedProductIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (recordedProductIdRef.current === productId) return;
    recordedProductIdRef.current = productId;
    recordProductView(productSummary);
  }, [productId, productSummary, recordProductView]);

  const wishlisted = isWishlisted(productId);
  const compared = isCompared(productId);
  const ratingBreakdown = useMemo(
    () => buildRatingBreakdown(meta.rating, meta.reviewCount),
    [meta.rating, meta.reviewCount],
  );

  const emiPerMonthPaise = bestOffer ? Math.max(100, Math.round(bestOffer.pricePaise / 12)) : null;

  const spotlightCards = useMemo(() => {
    const variantSpecEntries = activeVariant
      ? Object.entries(activeVariant.attributes)
          .filter(([, val]) => val !== null && val !== undefined && String(val).trim() !== '')
          .slice(0, 2)
      : [];
    const weightLabel = activeVariant?.weightGrams
      ? activeVariant.weightGrams >= 1000
        ? `${(activeVariant.weightGrams / 1000).toFixed(2).replace(/\.00$/, '')} kg Net`
        : `${activeVariant.weightGrams} g Net`
      : (activeVariant?.title ?? 'Verified Spec');
    const specDetail =
      variantSpecEntries.length > 0
        ? variantSpecEntries.map(([k, v]) => `${k}: ${String(v)}`).join(' · ')
        : `Option: ${activeVariant?.title ?? 'Standard Pack'}`;

    const provenanceDetail = activeMedia?.provenanceSource
      ? `${activeMedia.provenanceSource} · GST Invoice`
      : 'Verified Seller · GST Tax Invoice';

    const dispatchTitle =
      mode === 'QUICK'
        ? `${selectedHub.etaMins}-Min Express`
        : bestOffer?.dispatchHandlingDays
          ? `${bestOffer.dispatchHandlingDays}-Day Dispatch`
          : (meta.etaText ?? '2-3 Days');
    const dispatchDetail =
      mode === 'QUICK'
        ? `${selectedHub.hubName} · ${selectedHub.city}`
        : `${selectedHub.city} Network · Easy Returns`;

    return [
      {
        id: 'variant-spec',
        eyebrow: `SPEC · ${activeVariant?.sku ?? 'ORIGINAL'}`,
        title: weightLabel,
        detail: specDetail,
        accentColor: PHILPZO_COLORS.burgundy,
        badgeBg: '#f6edf1',
        badgeBorder: '#e3c8d4',
      },
      {
        id: 'provenance',
        eyebrow: 'AUTHENTICITY',
        title: '100% Genuine & Sealed',
        detail: provenanceDetail,
        accentColor: '#8c6718',
        badgeBg: '#fef9eb',
        badgeBorder: '#f3dfb0',
      },
      {
        id: 'hub-dispatch',
        eyebrow: mode === 'QUICK' ? 'HYPERLOCAL POD' : 'ASSURED DISPATCH',
        title: dispatchTitle,
        detail: dispatchDetail,
        accentColor: mode === 'QUICK' ? '#0c7a48' : PHILPZO_COLORS.burgundy,
        badgeBg: mode === 'QUICK' ? '#e6f6ee' : '#f6edf1',
        badgeBorder: mode === 'QUICK' ? '#b4e2c9' : '#e3c8d4',
      },
    ];
  }, [activeVariant, activeMedia, mode, selectedHub, bestOffer, meta.etaText]);

  const handleCheckPincode = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = pincodeInput.trim();
    if (!/^[1-9][0-9]{5}$/.test(trimmed)) {
      setPincodeError('Enter a valid 6-digit Indian PIN code (e.g. 560001).');
      return;
    }
    setPincodeError(null);
    setCheckedPincode(trimmed);
  };

  const matchedHub = useMemo(() => {
    const prefix = checkedPincode.slice(0, 3);
    return DELIVERY_HUBS.find((h) => h.pincode.startsWith(prefix)) ?? null;
  }, [checkedPincode]);

  const etaPreview = useMemo(() => {
    if (mode === 'QUICK') {
      if (matchedHub) {
        return {
          title: `Express ${matchedHub.etaMins}-min delivery to ${checkedPincode}`,
          subtitle: `Chilled dispatch from ${matchedHub.hubName} (${matchedHub.city}) · Slot: ${deliverySlot}`,
          isExpress: true,
        };
      }
      return {
        title: `12-min Express Pod expanding · Next-morning slot for ${checkedPincode}`,
        subtitle: `Cold-chain partner dispatch available for PIN ${checkedPincode}`,
        isExpress: true,
      };
    }
    if (matchedHub) {
      return {
        title: `Assured ${meta.etaText ?? '2-3 day'} delivery to ${checkedPincode} (${matchedHub.city})`,
        subtitle: `Open-box inspection & Cash/UPI on delivery eligible at ${checkedPincode}`,
        isExpress: false,
      };
    }
    return {
      title: `Standard ${meta.etaText ?? '2-3 day'} courier delivery to ${checkedPincode}`,
      subtitle: `Pan-India insured shipping · GST tax invoice included`,
      isExpress: false,
    };
  }, [mode, matchedHub, checkedPincode, deliverySlot, meta.etaText]);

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
        {/* Left Column: 3D Media Stage + Customer Rating Histogram */}
        <div style={{ display: 'grid', gap: '1.1rem', alignContent: 'start' }}>
          <div
            style={{
              backgroundColor: PHILPZO_COLORS.white,
              border: `1px solid ${PHILPZO_COLORS.borderWarm}`,
              borderRadius: '0.95rem',
              padding: '1.25rem',
              display: 'grid',
              gap: '0.9rem',
              alignContent: 'start',
              boxShadow: 'var(--shadow-sm)',
            }}
          >
            <CinematicFlipStage
              imageSrc={activeMedia ? `/api/media/${activeMedia.id}` : null}
              imageAlt={activeMedia?.altText ?? productName}
              videoUrl={
                typeof productAttributes.videoUrl === 'string'
                  ? productAttributes.videoUrl
                  : undefined
              }
              title={productName}
              subtitle={`${brandName} · ${activeVariant?.title ?? ''}`}
              badgeText={discountPercent > 0 ? `${discountPercent}% OFF` : meta.badge ?? undefined}
              priceLabel={bestOffer ? formatInr(bestOffer.pricePaise) : undefined}
              etaLabel={mode === 'QUICK' ? `${selectedHub.etaMins} MINS EXPRESS` : meta.etaText ?? '2-3 DAYS'}
              ratingLabel={`★ ${meta.rating.toFixed(1)} (${meta.reviewCount.toLocaleString('en-IN')})`}
              highlights={
                meta.highlights.length > 0
                  ? meta.highlights
                  : ['Verified Quality', 'INR GST Invoice', 'Easy Returns']
              }
              accentTone={mode === 'QUICK' ? 'quick' : 'marketplace'}
              aspectRatio="1 / 1"
              maxHeight="400px"
              compact={false}
              ctaLabel={bestOffer ? `Buy Now · ${formatInr(bestOffer.pricePaise)}` : undefined}
              onCtaClick={bestOffer ? () => handleAddOffer(bestOffer, true) : undefined}
            />

            {media.length > 1 ? (
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                {media.map((m, idx) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSelectedMediaId(m.id)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.45rem',
                      padding: '0.35rem 0.65rem',
                      borderRadius: '0.55rem',
                      border:
                        m.id === activeMedia?.id
                          ? `2px solid ${PHILPZO_COLORS.burgundy}`
                          : `1px solid ${PHILPZO_COLORS.borderWarm}`,
                      backgroundColor:
                        m.id === activeMedia?.id ? '#f8eff3' : PHILPZO_COLORS.white,
                      cursor: 'pointer',
                      fontWeight: 600,
                      fontSize: '0.8rem',
                    }}
                  >
                    <img
                      src={`/api/media/${m.id}`}
                      alt={m.altText}
                      style={{
                        width: '24px',
                        height: '24px',
                        objectFit: 'contain',
                        borderRadius: '0.3rem',
                        backgroundColor: '#fbfaf7',
                      }}
                    />
                    <span>View {idx + 1}</span>
                  </button>
                ))}
              </div>
            ) : null}

            {/* Cinematic Feature Spotlight Strip */}
            <div
              aria-label="Product Highlights Spotlight"
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                gap: '0.65rem',
                perspective: '1000px',
              }}
            >
              {spotlightCards.map((card) => (
                <Tilt3DCard
                  key={card.id}
                  maxTilt={6}
                  glare={true}
                  className="bento-3d-tile"
                  style={{
                    padding: '0.78rem 0.85rem',
                    borderRadius: '0.8rem',
                    gap: '0.28rem',
                    border: `1px solid ${card.badgeBorder}`,
                    background: `linear-gradient(155deg, #ffffff 0%, ${card.badgeBg} 100%)`,
                  }}
                >
                  <span
                    className="depth-layer-2"
                    style={{
                      fontSize: '0.66rem',
                      fontWeight: 800,
                      letterSpacing: '0.04em',
                      color: card.accentColor,
                    }}
                  >
                    {card.eyebrow}
                  </span>
                  <strong
                    className="depth-layer-1 tabular-nums"
                    style={{
                      fontSize: '0.86rem',
                      fontWeight: 800,
                      color: 'var(--ink-primary)',
                      lineHeight: 1.25,
                    }}
                  >
                    {card.title}
                  </strong>
                  <span
                    style={{
                      fontSize: '0.72rem',
                      color: 'var(--ink-muted)',
                      lineHeight: 1.35,
                    }}
                  >
                    {card.detail}
                  </span>
                </Tilt3DCard>
              ))}
            </div>
          </div>

          {/* Customer Rating Breakdown Histogram */}
          <section
            aria-label="Customer Rating Breakdown"
            style={{
              backgroundColor: PHILPZO_COLORS.white,
              border: `1px solid ${PHILPZO_COLORS.borderWarm}`,
              borderRadius: '0.95rem',
              padding: '1.15rem 1.25rem',
              display: 'grid',
              gap: '0.8rem',
              boxShadow: 'var(--shadow-sm)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <h2 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 800 }}>
                Customer Ratings &amp; Reviews
              </h2>
              <span className="tabular-nums" style={{ fontSize: '0.84rem', fontWeight: 800, color: '#0c7a48' }}>
                ★ {meta.rating.toFixed(1)} / 5 ({meta.reviewCount.toLocaleString('en-IN')})
              </span>
            </div>

            <div style={{ display: 'grid', gap: '0.45rem' }}>
              {ratingBreakdown.map((row) => (
                <div
                  key={row.stars}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '38px 1fr 42px',
                    alignItems: 'center',
                    gap: '0.6rem',
                    fontSize: '0.78rem',
                  }}
                >
                  <span className="tabular-nums" style={{ fontWeight: 700, color: 'var(--ink-primary)' }}>
                    {row.stars}★
                  </span>
                  <div
                    style={{
                      height: '8px',
                      borderRadius: '999px',
                      background: '#f1ece2',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        width: `${row.pct}%`,
                        height: '100%',
                        borderRadius: '999px',
                        backgroundColor: row.color,
                      }}
                    />
                  </div>
                  <span className="tabular-nums" style={{ textAlign: 'right', color: 'var(--ink-muted)', fontWeight: 600 }}>
                    {row.pct}%
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Right Column: Pricing, Offers, Actions, Pincode, Sellers */}
        <div
          style={{
            backgroundColor: PHILPZO_COLORS.white,
            border: `1px solid ${PHILPZO_COLORS.borderWarm}`,
            borderRadius: '0.95rem',
            padding: '1.35rem',
            display: 'grid',
            gap: '1.1rem',
            alignContent: 'start',
            boxShadow: 'var(--shadow-sm)',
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
              <strong
                style={{
                  color: mode === 'QUICK' ? '#0c7a48' : PHILPZO_COLORS.burgundy,
                  fontSize: '0.92rem',
                }}
              >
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
              <span
                className="tabular-nums"
                style={{ fontSize: '1.85rem', fontWeight: 800, color: 'var(--ink-primary)' }}
              >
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

          {/* Bank & UPI Offers Strip */}
          <div
            aria-label="Bank and UPI Offers"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
              gap: '0.6rem',
            }}
          >
            <div
              style={{
                padding: '0.65rem 0.8rem',
                borderRadius: '0.6rem',
                background: '#fef9eb',
                border: '1px solid #f3dfb0',
                display: 'grid',
                gap: '0.15rem',
              }}
            >
              <span style={{ fontSize: '0.72rem', fontWeight: 800, color: '#8c6718' }}>
                UPI INSTANT OFFER
              </span>
              <span style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--ink-primary)' }}>
                10% Instant Discount on UPI · Max ₹500
              </span>
            </div>

            <div
              style={{
                padding: '0.65rem 0.8rem',
                borderRadius: '0.6rem',
                background: '#f6edf1',
                border: '1px solid #e3c8d4',
                display: 'grid',
                gap: '0.15rem',
              }}
            >
              <span style={{ fontSize: '0.72rem', fontWeight: 800, color: PHILPZO_COLORS.burgundy }}>
                FLEXIBLE PAYMENTS
              </span>
              <span className="tabular-nums" style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--ink-primary)' }}>
                {emiPerMonthPaise !== null
                  ? `No-Cost EMI from ${formatInr(emiPerMonthPaise)}/mo`
                  : 'No-Cost EMI & Cards Accepted'}
              </span>
            </div>
          </div>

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

          {/* Primary Actions + Wishlist Heart + Compare */}
          <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap', alignItems: 'center' }}>
            {bestOffer ? (
              <>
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
              </>
            ) : null}

            <button
              type="button"
              aria-pressed={wishlisted}
              onClick={() => toggleWishlist(productId)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                padding: '0.68rem 0.95rem',
                borderRadius: '0.55rem',
                border: wishlisted ? '1.5px solid #be123c' : '1px solid var(--border-strong)',
                background: wishlisted ? '#fff1f2' : '#ffffff',
                color: wishlisted ? '#be123c' : 'var(--ink-primary)',
                fontWeight: 700,
                fontSize: '0.84rem',
                cursor: 'pointer',
              }}
            >
              <span aria-hidden="true">{wishlisted ? '♥' : '♡'}</span>
              <span>{wishlisted ? 'Saved' : 'Wishlist'}</span>
            </button>

            <button
              type="button"
              aria-pressed={compared}
              onClick={() => toggleCompare(productSummary)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                padding: '0.68rem 0.95rem',
                borderRadius: '0.55rem',
                border: compared
                  ? `1.5px solid ${PHILPZO_COLORS.burgundy}`
                  : '1px solid var(--border-strong)',
                background: compared ? '#f6edf1' : '#ffffff',
                color: compared ? PHILPZO_COLORS.burgundy : 'var(--ink-primary)',
                fontWeight: 700,
                fontSize: '0.84rem',
                cursor: 'pointer',
              }}
            >
              <span>{compared ? '✓ Compared' : '+ Compare'}</span>
            </button>
          </div>

          {/* Pincode Serviceability Checker */}
          <div
            style={{
              padding: '0.85rem 0.95rem',
              borderRadius: '0.7rem',
              background: '#fbfaf7',
              border: '1px solid var(--border-warm)',
              display: 'grid',
              gap: '0.55rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <strong style={{ fontSize: '0.86rem' }}>Check Delivery Serviceability (PIN)</strong>
              <span style={{ fontSize: '0.74rem', color: 'var(--ink-muted)' }}>
                Current Hub: {selectedHub.city} ({selectedHub.pincode})
              </span>
            </div>

            <form
              onSubmit={handleCheckPincode}
              style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}
            >
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                aria-label="Enter 6-digit Indian PIN code"
                placeholder="Enter 6-digit PIN (e.g. 560001)"
                value={pincodeInput}
                onChange={(e) => setPincodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                style={{
                  flex: '1 1 170px',
                  padding: '0.48rem 0.75rem',
                  borderRadius: '0.5rem',
                  border: '1px solid var(--border-strong)',
                  background: '#ffffff',
                  fontSize: '0.86rem',
                  fontWeight: 600,
                }}
              />
              <button
                type="submit"
                style={{
                  padding: '0.5rem 0.95rem',
                  borderRadius: '0.5rem',
                  border: `1.5px solid ${PHILPZO_COLORS.burgundy}`,
                  background: '#f6edf1',
                  color: PHILPZO_COLORS.burgundy,
                  fontWeight: 700,
                  fontSize: '0.82rem',
                  cursor: 'pointer',
                }}
              >
                Check ETA
              </button>
            </form>

            {pincodeError ? (
              <div role="alert" style={{ fontSize: '0.78rem', fontWeight: 700, color: '#b91c1c' }}>
                {pincodeError}
              </div>
            ) : (
              <div style={{ display: 'grid', gap: '0.15rem' }}>
                <span
                  style={{
                    fontSize: '0.82rem',
                    fontWeight: 700,
                    color: etaPreview.isExpress ? '#0c7a48' : PHILPZO_COLORS.burgundy,
                  }}
                >
                  ✓ {etaPreview.title}
                </span>
                <span style={{ fontSize: '0.75rem', color: 'var(--ink-muted)' }}>
                  {etaPreview.subtitle}
                </span>
              </div>
            )}
          </div>

          {meta.highlights.length > 0 ? (
            <div style={{ display: 'grid', gap: '0.35rem' }}>
              <strong style={{ fontSize: '0.88rem' }}>Key Highlights</strong>
              <ul
                style={{
                  margin: 0,
                  paddingLeft: '1.15rem',
                  display: 'grid',
                  gap: '0.25rem',
                  fontSize: '0.86rem',
                  color: 'var(--ink-muted)',
                }}
              >
                {meta.highlights.map((h) => (
                  <li key={h}>{h}</li>
                ))}
              </ul>
            </div>
          ) : null}

          <div
            style={{
              display: 'grid',
              gap: '0.65rem',
              borderTop: '1px solid var(--border-warm)',
              paddingTop: '0.95rem',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '0.4rem',
              }}
            >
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
                {activeOffers.map((offer) => {
                  const isHovered = hoveredOfferId === offer.offerId;
                  return (
                    <div
                      key={offer.offerId}
                      onMouseEnter={() => setHoveredOfferId(offer.offerId)}
                      onMouseLeave={() =>
                        setHoveredOfferId((prev) => (prev === offer.offerId ? null : prev))
                      }
                      style={{
                        padding: '0.85rem',
                        borderRadius: '0.65rem',
                        border: offer.isLowestPrice
                          ? '2px solid #0c7a48'
                          : isHovered
                            ? '1px solid rgba(214, 168, 75, 0.78)'
                            : `1px solid ${PHILPZO_COLORS.borderWarm}`,
                        backgroundColor: offer.isLowestPrice ? '#f4fbf7' : '#ffffff',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: '0.75rem',
                        transform: isHovered ? 'translateY(-3px)' : 'translateY(0)',
                        boxShadow: isHovered
                          ? 'var(--shadow-3d)'
                          : offer.isLowestPrice
                            ? '0 6px 18px rgba(12, 122, 72, 0.08)'
                            : 'var(--shadow-sm)',
                        transition:
                          'transform 0.24s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.24s ease, border-color 0.2s ease',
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
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
