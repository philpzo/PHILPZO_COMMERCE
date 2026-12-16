'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button, StatePanel, StatusBadge } from '@philpzo/ui-web';
import { PHILPZO_COLORS } from '@philpzo/design-tokens';
import { formatPaiseToInr } from '@philpzo/contracts';

interface OfferItem {
  id: string;
  productId: string;
  productVariantId: string;
  sellerSku: string;
  pricePaise: number;
  compareAtPricePaise: number | null;
  status: string;
  moderationStatus: string;
  rejectionReason: string | null;
  dispatchHandlingDays: number | null;
  product: { id: string; slug: string; name: string; isDemo: boolean };
  variant: { id: string; sku: string; title: string };
}

interface CatalogSearchProduct {
  id: string;
  slug: string;
  name: string;
  isDemo: boolean;
}

interface CatalogVariantOption {
  id: string;
  sku: string;
  title: string;
}

export function VendorOffersClient({
  vendorApproved,
  vendorStatus,
  canWrite,
  initialOffers,
}: {
  vendorApproved: boolean;
  vendorStatus: string;
  canWrite: boolean;
  initialOffers: OfferItem[];
}) {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<CatalogSearchProduct[]>([]);
  const [selectedProduct, setSelectedProduct] = useState<CatalogSearchProduct | null>(null);
  const [variants, setVariants] = useState<CatalogVariantOption[]>([]);
  const [selectedVariantId, setSelectedVariantId] = useState('');
  const [sellerSku, setSellerSku] = useState('');
  const [priceInr, setPriceInr] = useState('');
  const [compareAtInr, setCompareAtInr] = useState('');
  const [handlingDays, setHandlingDays] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function searchCatalog(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch(
        `/vendor/api/vendor/catalog-search?q=${encodeURIComponent(searchQuery.trim())}`,
      );
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message ?? 'Catalog search failed.');
        return;
      }
      setSearchResults(json.data?.items ?? []);
    } catch {
      setError('Unable to search approved master catalog.');
    } finally {
      setLoading(false);
    }
  }

  async function selectCatalogProduct(p: CatalogSearchProduct) {
    setSelectedProduct(p);
    setVariants([]);
    setSelectedVariantId('');
    setLoading(true);
    try {
      const res = await fetch(`/vendor/api/vendor/catalog-search?slug=${encodeURIComponent(p.slug)}`);
      const json = await res.json();
      const loadedVariants = (json.data?.variants ?? []) as CatalogVariantOption[];
      setVariants(loadedVariants);
      setSelectedVariantId(loadedVariants[0]?.id ?? '');
    } catch {
      setError('Failed to load master product variants.');
    } finally {
      setLoading(false);
    }
  }

  async function handleCreateOffer(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedProduct || !selectedVariantId) {
      setError('Select an approved master product and variant first.');
      return;
    }
    const parsedPricePaise = Math.round(Number(priceInr) * 100);
    const parsedComparePaise = compareAtInr.trim()
      ? Math.round(Number(compareAtInr) * 100)
      : undefined;

    if (!Number.isSafeInteger(parsedPricePaise) || parsedPricePaise <= 0) {
      setError('Enter a valid positive INR price (e.g. 39990.00).');
      return;
    }

    setError(null);
    setSuccess(null);
    setLoading(true);
    try {
      const res = await fetch('/vendor/api/vendor/offers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productId: selectedProduct.id,
          productVariantId: selectedVariantId,
          sellerSku: sellerSku.trim(),
          pricePaise: parsedPricePaise,
          ...(parsedComparePaise ? { compareAtPricePaise: parsedComparePaise } : {}),
          ...(handlingDays.trim() ? { dispatchHandlingDays: Number(handlingDays) } : {}),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message ?? 'Failed to create vendor offer.');
        return;
      }
      setSuccess('Draft offer created. Submit it for moderation when ready.');
      router.refresh();
    } catch {
      setError('Unable to create vendor offer.');
    } finally {
      setLoading(false);
    }
  }

  async function submitOffer(offerId: string) {
    setError(null);
    setSuccess(null);
    setLoading(true);
    try {
      const res = await fetch(`/vendor/api/vendor/offers/${encodeURIComponent(offerId)}/submit`, {
        method: 'POST',
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message ?? 'Failed to submit offer.');
        return;
      }
      setSuccess('Offer submitted for admin moderation.');
      router.refresh();
    } catch {
      setError('Unable to submit offer.');
    } finally {
      setLoading(false);
    }
  }

  async function toggleOfferActive(offer: OfferItem) {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch(`/vendor/api/vendor/offers/${encodeURIComponent(offer.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: offer.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message ?? 'Unable to update offer visibility status.');
        return;
      }
      // Use router.refresh() instead of full page reload
      router.refresh();
    } catch {
      setError('Unable to update offer.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{ display: 'grid', gap: '1.25rem' }}>
      {error ? <StatePanel state="error" title="Offer Action Error" description={error} /> : null}
      {success ? <StatePanel state="success" title="Updated" description={success} /> : null}

      {!vendorApproved ? (
        <StatePanel
          state="permission-denied"
          title={`Vendor Status ${vendorStatus} — Offers Locked`}
          description="Only APPROVED vendors with APPROVED internal KYC can create or publish offers against master catalog variants."
          actionHref="/vendor/application"
          actionLabel="Complete Onboarding & KYC"
        />
      ) : !canWrite ? (
        <StatePanel
          state="permission-denied"
          title="Read-Only Offer View"
          description="Your assigned staff role lacks vendor:offer:write permission."
        />
      ) : (
        <div
          style={{
            backgroundColor: PHILPZO_COLORS.white,
            border: `1px solid ${PHILPZO_COLORS.borderWarm}`,
            borderRadius: '0.75rem',
            padding: '1.25rem',
            display: 'grid',
            gap: '0.9rem',
          }}
        >
          <h2 style={{ margin: 0, fontSize: '1.05rem' }}>
            Create Offer Against Approved Master Variant
          </h2>

          <form
            onSubmit={searchCatalog}
            style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}
          >
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search approved catalog products (e.g. AetherPhone, Kurta)..."
              style={{
                flex: '1 1 240px',
                padding: '0.55rem',
                borderRadius: '0.4rem',
                border: '1px solid #C9BDA8',
              }}
            />
            <Button type="submit" variant="secondary" disabled={loading}>
              Search Master Catalog
            </Button>
          </form>

          {searchResults.length > 0 ? (
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              {searchResults.map((p) => (
                <Button
                  key={p.id}
                  type="button"
                  variant={selectedProduct?.id === p.id ? 'primary' : 'secondary'}
                  onClick={() => selectCatalogProduct(p)}
                >
                  {p.name}
                </Button>
              ))}
            </div>
          ) : null}

          {selectedProduct ? (
            <form onSubmit={handleCreateOffer} style={{ display: 'grid', gap: '0.75rem' }}>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                  gap: '0.75rem',
                }}
              >
                <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.85rem' }}>
                  <span>Master Variant</span>
                  <select
                    value={selectedVariantId}
                    onChange={(e) => setSelectedVariantId(e.target.value)}
                    disabled={loading}
                    required
                    style={{
                      padding: '0.55rem',
                      borderRadius: '0.4rem',
                      border: '1px solid #C9BDA8',
                    }}
                  >
                    {variants.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.title} ({v.sku})
                      </option>
                    ))}
                  </select>
                </label>
                <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.85rem' }}>
                  <span>Seller SKU</span>
                  <input
                    value={sellerSku}
                    onChange={(e) => setSellerSku(e.target.value)}
                    disabled={loading}
                    required
                    placeholder="MY-SELLER-SKU-01"
                    style={{
                      padding: '0.55rem',
                      borderRadius: '0.4rem',
                      border: '1px solid #C9BDA8',
                    }}
                  />
                </label>
                <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.85rem' }}>
                  <span>Offer Price (INR ₹)</span>
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    value={priceInr}
                    onChange={(e) => setPriceInr(e.target.value)}
                    disabled={loading}
                    required
                    placeholder="39990.00"
                    style={{
                      padding: '0.55rem',
                      borderRadius: '0.4rem',
                      border: '1px solid #C9BDA8',
                    }}
                  />
                </label>
                <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.85rem' }}>
                  <span>Compare-At MRP (INR ₹, optional)</span>
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    value={compareAtInr}
                    onChange={(e) => setCompareAtInr(e.target.value)}
                    disabled={loading}
                    style={{
                      padding: '0.55rem',
                      borderRadius: '0.4rem',
                      border: '1px solid #C9BDA8',
                    }}
                  />
                </label>
                <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.85rem' }}>
                  <span>Handling Days (1–30, optional)</span>
                  <input
                    type="number"
                    min="1"
                    max="30"
                    value={handlingDays}
                    onChange={(e) => setHandlingDays(e.target.value)}
                    disabled={loading}
                    style={{
                      padding: '0.55rem',
                      borderRadius: '0.4rem',
                      border: '1px solid #C9BDA8',
                    }}
                  />
                </label>
              </div>
              <div>
                <Button type="submit" disabled={loading || variants.length === 0}>
                  {loading ? 'Creating...' : 'Create Draft Offer'}
                </Button>
              </div>
            </form>
          ) : null}
        </div>
      )}

      {initialOffers.length === 0 ? (
        <StatePanel
          state="empty"
          title="No Vendor Offers Yet"
          description="Search an approved master product above to create your first INR offer."
        />
      ) : (
        <div style={{ display: 'grid', gap: '0.75rem' }}>
          {initialOffers.map((o) => (
            <div
              key={o.id}
              style={{
                backgroundColor: PHILPZO_COLORS.white,
                border: `1px solid ${PHILPZO_COLORS.borderWarm}`,
                borderRadius: '0.75rem',
                padding: '1rem',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '0.75rem',
              }}
            >
              <div style={{ display: 'grid', gap: '0.25rem' }}>
                <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                  <StatusBadge
                    tone={
                      o.moderationStatus === 'APPROVED'
                        ? 'success'
                        : o.moderationStatus === 'REJECTED'
                          ? 'danger'
                          : 'warning'
                    }
                  >
                    {o.moderationStatus}
                  </StatusBadge>
                  <StatusBadge tone="neutral">{o.status}</StatusBadge>
                </div>
                <strong>
                  {o.product.name} — {o.variant.title}
                </strong>
                <div style={{ fontSize: '0.84rem', color: PHILPZO_COLORS.charcoalMuted }}>
                  Price: <strong>{formatPaiseToInr(o.pricePaise)}</strong> · Seller SKU:{' '}
                  <code>{o.sellerSku}</code> · Master SKU: <code>{o.variant.sku}</code>
                </div>
                {o.rejectionReason ? (
                  <div style={{ fontSize: '0.82rem', color: PHILPZO_COLORS.danger }}>
                    Moderation note: {o.rejectionReason}
                  </div>
                ) : null}
              </div>

              {canWrite ? (
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  {(o.moderationStatus === 'DRAFT' ||
                    o.moderationStatus === 'NEEDS_CHANGES' ||
                    o.moderationStatus === 'REJECTED') &&
                  vendorApproved ? (
                    <Button type="button" disabled={loading} onClick={() => submitOffer(o.id)}>
                      Submit for Moderation
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={loading}
                    onClick={() => toggleOfferActive(o)}
                  >
                    {o.status === 'ACTIVE' ? 'Pause Offer' : 'Activate Offer'}
                  </Button>
                </div>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
