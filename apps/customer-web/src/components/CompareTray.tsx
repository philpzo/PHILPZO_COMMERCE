'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { PHILPZO_COLORS } from '@philpzo/design-tokens';
import {
  formatInr,
  getProductFulfillmentMode,
  getProductMeta,
  type PublicProductSummary,
} from '../lib/catalog-types';
import { useStorefront } from './StorefrontProvider';

export function CompareTray() {
  const {
    compareProducts,
    toggleCompare,
    clearCompare,
    compareOpen,
    setCompareOpen,
    selectedHub,
    addToCart,
  } = useStorefront();

  useEffect(() => {
    if (!compareOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setCompareOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [compareOpen, setCompareOpen]);

  if (compareProducts.length === 0) {
    return null;
  }

  const handleQuickAdd = (product: PublicProductSummary) => {
    const offer = product.lowestOffer;
    const variant = product.defaultVariant;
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
        fulfillmentMode: getProductFulfillmentMode(product),
        mediaId: product.primaryMedia?.id ?? null,
      },
      false,
    );
  };

  return (
    <>
      <div
        className="compare-dock"
        role="region"
        aria-label="Product comparison tray"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.9rem',
          flexWrap: 'wrap',
          padding: '0.65rem 1rem',
          borderRadius: '0.95rem',
          backgroundColor: 'rgba(63, 27, 43, 0.96)',
          color: '#ffffff',
          border: '1px solid var(--brand-gold)',
          boxShadow: 'var(--shadow-lg)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
          <span
            className="tabular-nums"
            style={{
              fontSize: '0.82rem',
              fontWeight: 700,
              color: 'var(--brand-gold)',
              letterSpacing: '0.02em',
            }}
          >
            Compare ({compareProducts.length}/3)
          </span>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            {compareProducts.map((product) => (
              <div
                key={product.id}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  backgroundColor: 'rgba(255, 255, 255, 0.12)',
                  border: '1px solid rgba(255, 255, 255, 0.2)',
                  borderRadius: '0.6rem',
                  padding: '0.25rem 0.45rem',
                }}
              >
                <div
                  style={{
                    width: '28px',
                    height: '28px',
                    borderRadius: '0.35rem',
                    backgroundColor: '#ffffff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    overflow: 'hidden',
                    flexShrink: 0,
                  }}
                >
                  {product.primaryMedia ? (
                    <img
                      src={`/api/media/${product.primaryMedia.id}`}
                      alt={product.primaryMedia.altText || product.name}
                      style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                    />
                  ) : (
                    <span style={{ fontSize: '0.62rem', color: 'var(--ink-muted)' }}>Item</span>
                  )}
                </div>

                <span
                  style={{
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    maxWidth: '120px',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {product.name}
                </span>

                <button
                  type="button"
                  aria-label={`Remove ${product.name} from compare`}
                  onClick={() => toggleCompare(product)}
                  style={{
                    border: 'none',
                    background: 'transparent',
                    color: 'rgba(255,255,255,0.8)',
                    cursor: 'pointer',
                    fontSize: '0.8rem',
                    fontWeight: 700,
                    padding: '0 0.15rem',
                    lineHeight: 1,
                  }}
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <button
            type="button"
            onClick={clearCompare}
            style={{
              padding: '0.42rem 0.75rem',
              borderRadius: '0.5rem',
              border: '1px solid rgba(255, 255, 255, 0.28)',
              backgroundColor: 'transparent',
              color: '#ffffff',
              fontSize: '0.78rem',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Clear
          </button>
          <button
            type="button"
            onClick={() => setCompareOpen(true)}
            style={{
              padding: '0.45rem 0.95rem',
              borderRadius: '0.5rem',
              border: 'none',
              backgroundColor: 'var(--brand-gold)',
              color: 'var(--ink-primary)',
              fontSize: '0.8rem',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            Compare Now
          </button>
        </div>
      </div>

      {compareOpen ? (
        <div
          className="modal-backdrop"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setCompareOpen(false);
            }
          }}
        >
          <div
            className="modal-card-3d"
            role="dialog"
            aria-modal="true"
            aria-label="Side-by-side product comparison"
            style={{
              width: 'min(980px, 95vw)',
              maxHeight: '90vh',
              overflowY: 'auto',
              backgroundColor: 'var(--bg-surface)',
              borderRadius: '1.1rem',
              border: '1px solid var(--border-warm)',
              padding: '1.35rem',
              boxShadow: 'var(--shadow-lg)',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '0.75rem',
                marginBottom: '1rem',
                paddingBottom: '0.75rem',
                borderBottom: '1px solid var(--border-warm)',
              }}
            >
              <div>
                <h2 style={{ margin: 0, fontSize: '1.2rem', color: 'var(--ink-primary)' }}>
                  Side-by-Side Product Comparison
                </h2>
                <p style={{ margin: '0.2rem 0 0', fontSize: '0.8rem', color: 'var(--ink-muted)' }}>
                  Comparing {compareProducts.length} of 3 selected items against {selectedHub.hubName}
                </p>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <button
                  type="button"
                  onClick={clearCompare}
                  style={{
                    padding: '0.4rem 0.75rem',
                    borderRadius: '0.5rem',
                    border: '1px solid var(--border-warm)',
                    backgroundColor: 'var(--bg-canvas)',
                    color: 'var(--ink-muted)',
                    fontSize: '0.78rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Clear All
                </button>
                <button
                  type="button"
                  aria-label="Close comparison modal"
                  onClick={() => setCompareOpen(false)}
                  style={{
                    width: '2rem',
                    height: '2rem',
                    borderRadius: '999px',
                    border: '1px solid var(--border-warm)',
                    backgroundColor: 'var(--bg-canvas)',
                    color: 'var(--ink-primary)',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  ✕
                </button>
              </div>
            </div>

            <div style={{ overflowX: 'auto' }}>
              <table
                style={{
                  width: '100%',
                  borderCollapse: 'collapse',
                  minWidth: '580px',
                  fontSize: '0.84rem',
                }}
              >
                <thead>
                  <tr>
                    <th
                      style={{
                        textAlign: 'left',
                        padding: '0.75rem',
                        width: '150px',
                        color: 'var(--ink-muted)',
                        fontWeight: 700,
                        borderBottom: '1px solid var(--border-warm)',
                        verticalAlign: 'top',
                      }}
                    >
                      Specification
                    </th>
                    {compareProducts.map((product) => (
                      <th
                        key={product.id}
                        style={{
                          textAlign: 'left',
                          padding: '0.75rem',
                          borderBottom: '1px solid var(--border-warm)',
                          verticalAlign: 'top',
                        }}
                      >
                        <div style={{ display: 'grid', gap: '0.55rem' }}>
                          <div
                            style={{
                              height: '120px',
                              borderRadius: '0.65rem',
                              backgroundColor: '#fbfaf7',
                              border: '1px solid var(--border-warm)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              padding: '0.5rem',
                              position: 'relative',
                            }}
                          >
                            {product.primaryMedia ? (
                              <img
                                src={`/api/media/${product.primaryMedia.id}`}
                                alt={product.primaryMedia.altText || product.name}
                                style={{ maxHeight: '100%', maxWidth: '100%', objectFit: 'contain' }}
                              />
                            ) : (
                              <span style={{ fontSize: '0.74rem', color: 'var(--ink-muted)' }}>No image</span>
                            )}
                            <button
                              type="button"
                              aria-label={`Remove ${product.name}`}
                              onClick={() => toggleCompare(product)}
                              style={{
                                position: 'absolute',
                                top: '0.35rem',
                                right: '0.35rem',
                                width: '1.5rem',
                                height: '1.5rem',
                                borderRadius: '999px',
                                border: '1px solid var(--border-warm)',
                                backgroundColor: '#ffffff',
                                color: 'var(--ink-muted)',
                                fontSize: '0.72rem',
                                cursor: 'pointer',
                              }}
                            >
                              ✕
                            </button>
                          </div>

                          <Link
                            href={`/catalog/${product.slug}`}
                            onClick={() => setCompareOpen(false)}
                            style={{
                              textDecoration: 'none',
                              fontWeight: 700,
                              fontSize: '0.9rem',
                              color: 'var(--ink-primary)',
                              lineHeight: 1.3,
                            }}
                          >
                            {product.name}
                          </Link>

                          {product.lowestOffer && product.defaultVariant ? (
                            <button
                              type="button"
                              onClick={() => handleQuickAdd(product)}
                              className={`add-btn ${
                                getProductFulfillmentMode(product) === 'MARKETPLACE'
                                  ? 'add-btn--market'
                                  : ''
                              }`}
                              style={{ justifySelf: 'start' }}
                            >
                              + Add to Basket
                            </button>
                          ) : null}
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td style={{ padding: '0.7rem 0.75rem', fontWeight: 700, color: 'var(--ink-muted)', borderBottom: '1px solid var(--border-warm)' }}>
                      Price (INR)
                    </td>
                    {compareProducts.map((product) => {
                      const offer = product.lowestOffer;
                      return (
                        <td
                          key={product.id}
                          className="tabular-nums"
                          style={{ padding: '0.7rem 0.75rem', borderBottom: '1px solid var(--border-warm)', fontWeight: 800, fontSize: '1rem' }}
                        >
                          {offer ? formatInr(offer.pricePaise) : 'Check sellers'}
                        </td>
                      );
                    })}
                  </tr>

                  <tr>
                    <td style={{ padding: '0.7rem 0.75rem', fontWeight: 700, color: 'var(--ink-muted)', borderBottom: '1px solid var(--border-warm)' }}>
                      MRP Savings
                    </td>
                    {compareProducts.map((product) => {
                      const offer = product.lowestOffer;
                      const savings =
                        offer?.compareAtPricePaise && offer.compareAtPricePaise > offer.pricePaise
                          ? offer.compareAtPricePaise - offer.pricePaise
                          : 0;
                      return (
                        <td
                          key={product.id}
                          className="tabular-nums"
                          style={{ padding: '0.7rem 0.75rem', borderBottom: '1px solid var(--border-warm)' }}
                        >
                          {savings > 0 && offer ? (
                            <span style={{ color: '#0c7a48', fontWeight: 700 }}>
                              Save {formatInr(savings)} ({offer.discountPercent}% OFF)
                            </span>
                          ) : (
                            <span style={{ color: 'var(--ink-muted)' }}>Best Price Listed</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>

                  <tr>
                    <td style={{ padding: '0.7rem 0.75rem', fontWeight: 700, color: 'var(--ink-muted)', borderBottom: '1px solid var(--border-warm)' }}>
                      Delivery ETA
                    </td>
                    {compareProducts.map((product) => {
                      const mode = getProductFulfillmentMode(product);
                      const meta = getProductMeta(product.attributes);
                      return (
                        <td
                          key={product.id}
                          style={{ padding: '0.7rem 0.75rem', borderBottom: '1px solid var(--border-warm)' }}
                        >
                          <span
                            style={{
                              fontSize: '0.76rem',
                              fontWeight: 700,
                              padding: '0.2rem 0.5rem',
                              borderRadius: '0.35rem',
                              backgroundColor: mode === 'QUICK' ? '#e6f6ee' : '#f6edf1',
                              color: mode === 'QUICK' ? '#0c7a48' : PHILPZO_COLORS.burgundy,
                            }}
                          >
                            {mode === 'QUICK'
                              ? `${selectedHub.etaMins} mins (Express)`
                              : meta.etaText || '2-3 days'}
                          </span>
                        </td>
                      );
                    })}
                  </tr>

                  <tr>
                    <td style={{ padding: '0.7rem 0.75rem', fontWeight: 700, color: 'var(--ink-muted)', borderBottom: '1px solid var(--border-warm)' }}>
                      Brand
                    </td>
                    {compareProducts.map((product) => (
                      <td
                        key={product.id}
                        style={{ padding: '0.7rem 0.75rem', borderBottom: '1px solid var(--border-warm)', fontWeight: 600 }}
                      >
                        {product.brand.name}
                      </td>
                    ))}
                  </tr>

                  <tr>
                    <td style={{ padding: '0.7rem 0.75rem', fontWeight: 700, color: 'var(--ink-muted)', borderBottom: '1px solid var(--border-warm)' }}>
                      Rating
                    </td>
                    {compareProducts.map((product) => {
                      const meta = getProductMeta(product.attributes);
                      return (
                        <td
                          key={product.id}
                          className="tabular-nums"
                          style={{ padding: '0.7rem 0.75rem', borderBottom: '1px solid var(--border-warm)', color: '#0c7a48', fontWeight: 700 }}
                        >
                          ★ {meta.rating.toFixed(1)} ({meta.reviewCount.toLocaleString('en-IN')})
                        </td>
                      );
                    })}
                  </tr>

                  <tr>
                    <td style={{ padding: '0.7rem 0.75rem', fontWeight: 700, color: 'var(--ink-muted)', borderBottom: '1px solid var(--border-warm)' }}>
                      Seller Count
                    </td>
                    {compareProducts.map((product) => {
                      const count = product.offerCount ?? (product.lowestOffer ? 1 : 0);
                      return (
                        <td
                          key={product.id}
                          style={{ padding: '0.7rem 0.75rem', borderBottom: '1px solid var(--border-warm)' }}
                        >
                          <div style={{ fontWeight: 600 }}>
                            {count} Verified Seller{count === 1 ? '' : 's'}
                          </div>
                          {product.lowestOffer ? (
                            <div style={{ fontSize: '0.75rem', color: 'var(--ink-muted)' }}>
                              Lowest: {product.lowestOffer.vendorName}
                            </div>
                          ) : null}
                        </td>
                      );
                    })}
                  </tr>

                  <tr>
                    <td style={{ padding: '0.7rem 0.75rem', fontWeight: 700, color: 'var(--ink-muted)', verticalAlign: 'top' }}>
                      Highlights
                    </td>
                    {compareProducts.map((product) => {
                      const meta = getProductMeta(product.attributes);
                      return (
                        <td
                          key={product.id}
                          style={{ padding: '0.7rem 0.75rem', verticalAlign: 'top', color: 'var(--ink-muted)' }}
                        >
                          {meta.highlights.length > 0 ? (
                            <ul style={{ margin: 0, paddingLeft: '1rem', display: 'grid', gap: '0.25rem' }}>
                              {meta.highlights.slice(0, 4).map((h) => (
                                <li key={h}>{h}</li>
                              ))}
                            </ul>
                          ) : (
                            <span>{product.description}</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
