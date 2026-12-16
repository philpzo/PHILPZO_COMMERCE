'use client';

import React, { useState } from 'react';
import { Button, StatePanel, StatusBadge } from '@philpzo/ui-web';
import { PHILPZO_COLORS } from '@philpzo/design-tokens';
import { formatPaiseToInr } from '@philpzo/contracts';

interface AdminOfferRow {
  id: string;
  sellerSku: string;
  pricePaise: number;
  compareAtPricePaise: number | null;
  status: string;
  moderationStatus: string;
  rejectionReason: string | null;
  vendor: { id: string; displayName: string; status: string; kycStatus: string };
  product: { id: string; slug: string; name: string };
  variant: { id: string; sku: string; title: string };
}

export function OfferModerationClient({ offers }: { offers: AdminOfferRow[] }) {
  const [reason, setReason] = useState('');
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function decideOffer(offerId: string, decision: 'APPROVED' | 'NEEDS_CHANGES' | 'REJECTED') {
    if (decision !== 'APPROVED' && reason.trim().length < 5) {
      setError(
        'Enter a moderation reason (min 5 characters) when rejecting or requesting changes.',
      );
      return;
    }
    setError(null);
    setSuccess(null);
    setLoadingId(offerId);
    try {
      const res = await fetch(`/admin/api/offers/${encodeURIComponent(offerId)}/decision`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          decision,
          ...(reason.trim() ? { reason: reason.trim() } : {}),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message ?? 'Offer moderation decision failed.');
        return;
      }
      setSuccess(`Offer decision ${decision} recorded.`);
      window.location.reload();
    } catch {
      setError('Unable to reach offer moderation service.');
    } finally {
      setLoadingId(null);
    }
  }

  return (
    <div style={{ display: 'grid', gap: '1rem' }}>
      {error ? <StatePanel state="error" title="Moderation Rejected" description={error} /> : null}
      {success ? <StatePanel state="success" title="Updated" description={success} /> : null}

      <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.85rem' }}>
        <span>Moderation Reason (required for Reject / Needs Changes)</span>
        <input
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Document offer moderation decision..."
          style={{ padding: '0.55rem', borderRadius: '0.4rem', border: '1px solid #C9BDA8' }}
        />
      </label>

      {offers.length === 0 ? (
        <StatePanel
          state="empty"
          title="No Offers in This Filter"
          description="Select another status filter or wait for vendor offer submissions."
        />
      ) : (
        offers.map((o) => (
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
                <StatusBadge tone="brand">{o.moderationStatus}</StatusBadge>
                <StatusBadge tone={o.vendor.status === 'APPROVED' ? 'success' : 'warning'}>
                  Seller: {o.vendor.displayName} ({o.vendor.status})
                </StatusBadge>
              </div>
              <strong>
                {o.product.name} — {o.variant.title}
              </strong>
              <div style={{ fontSize: '0.84rem', color: PHILPZO_COLORS.charcoalMuted }}>
                Offer: <strong>{formatPaiseToInr(o.pricePaise)}</strong> · Seller SKU:{' '}
                <code>{o.sellerSku}</code> · Master SKU: <code>{o.variant.sku}</code>
              </div>
            </div>

            {o.moderationStatus === 'PENDING_REVIEW' ? (
              <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                <Button
                  type="button"
                  disabled={loadingId === o.id}
                  onClick={() => decideOffer(o.id, 'APPROVED')}
                >
                  Approve
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={loadingId === o.id}
                  onClick={() => decideOffer(o.id, 'NEEDS_CHANGES')}
                >
                  Request Changes
                </Button>
                <Button
                  type="button"
                  variant="danger"
                  disabled={loadingId === o.id}
                  onClick={() => decideOffer(o.id, 'REJECTED')}
                >
                  Reject
                </Button>
              </div>
            ) : null}
          </div>
        ))
      )}
    </div>
  );
}
