import React from 'react';
import { BrandShell, Button, StatePanel } from '@philpzo/ui-web';
import { ADMIN_API_BASE, ADMIN_NAV_LINKS, getAdminAccessToken } from '../../lib/bff-proxy';
import { OfferModerationClient } from './OfferModerationClient';

const OFFER_STATUSES = [
  'PENDING_REVIEW',
  'APPROVED',
  'NEEDS_CHANGES',
  'REJECTED',
  'DRAFT',
] as const;

export default async function AdminOfferModerationPage(props: {
  searchParams: Promise<{ status?: string }>;
}) {
  const sp = await props.searchParams;
  const activeStatus =
    sp.status && OFFER_STATUSES.includes(sp.status as (typeof OFFER_STATUSES)[number])
      ? sp.status
      : 'PENDING_REVIEW';

  const token = await getAdminAccessToken();
  if (!token) {
    return (
      <BrandShell portalTitle="Offer Moderation" realmLabel="admin" navLinks={ADMIN_NAV_LINKS}>
        <StatePanel
          state="permission-denied"
          title="Admin Authentication Required"
          description="Sign in and verify Admin MFA to moderate vendor offers."
          actionHref="/admin/login"
          actionLabel="Admin Sign In"
        />
      </BrandShell>
    );
  }

  try {
    const res = await fetch(
      `${ADMIN_API_BASE}/admin/vendors/offers/review-queue?status=${encodeURIComponent(activeStatus)}`,
      { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' },
    );
    const json = await res.json();

    if (!res.ok) {
      return (
        <BrandShell portalTitle="Offer Moderation" realmLabel="admin" navLinks={ADMIN_NAV_LINKS}>
          <StatePanel
            state="permission-denied"
            title="MFA or Moderator Permission Required"
            description={json?.error?.message ?? 'Cannot access offer moderation queue.'}
            actionHref="/admin/mfa"
            actionLabel="Verify Admin MFA"
          />
        </BrandShell>
      );
    }

    return (
      <BrandShell
        portalTitle="Offer Moderation"
        realmLabel="admin"
        subtitle="Verify seller INR pricing & SKU claims before storefront comparison"
        navLinks={ADMIN_NAV_LINKS}
      >
        <div style={{ display: 'grid', gap: '1.15rem' }}>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            {OFFER_STATUSES.map((st) => (
              <Button key={st} asChild variant={st === activeStatus ? 'primary' : 'secondary'}>
                <a href={`/admin/offers?status=${st}`} style={{ textDecoration: 'none' }}>
                  {st}
                </a>
              </Button>
            ))}
          </div>
          <OfferModerationClient offers={json.data?.items ?? []} />
        </div>
      </BrandShell>
    );
  } catch {
    return (
      <BrandShell portalTitle="Offer Moderation" realmLabel="admin" navLinks={ADMIN_NAV_LINKS}>
        <StatePanel
          state="error"
          title="Backend Unavailable"
          description="Unable to load offer queue."
        />
      </BrandShell>
    );
  }
}
