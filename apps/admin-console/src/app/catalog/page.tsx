import React from 'react';
import { cookies } from 'next/headers';
import { BrandShell, Button, StatePanel, StatusBadge } from '@philpzo/ui-web';
import { PHILPZO_COLORS } from '@philpzo/design-tokens';

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000/api/v1';

interface QueueItem {
  id: string;
  slug: string;
  name: string;
  moderationStatus: string;
  publicationStatus: string;
  isDemo: boolean;
  category: { name: string };
  brand: { name: string };
  variants: Array<{ sku: string }>;
  media: Array<{ id: string }>;
  attributeValidation: { valid: boolean; errors: Array<{ field: string; issue: string }> };
}

const STATUSES = ['PENDING_REVIEW', 'DRAFT', 'APPROVED', 'REJECTED', 'ARCHIVED'] as const;

export default async function AdminCatalogQueuePage(props: {
  searchParams: Promise<{ status?: string }>;
}) {
  const sp = await props.searchParams;
  const activeStatus =
    sp.status && STATUSES.includes(sp.status as (typeof STATUSES)[number])
      ? sp.status
      : 'PENDING_REVIEW';

  const cookieStore = await cookies();
  const token = cookieStore.get('philpzo_admin_access')?.value;

  if (!token) {
    return (
      <BrandShell portalTitle="Catalog Moderation" realmLabel="admin">
        <StatePanel
          state="permission-denied"
          title="Admin Authentication Required"
          description="Sign in and verify Admin MFA to review catalog submissions."
          actionHref="/admin/login"
          actionLabel="Admin Sign In"
        />
      </BrandShell>
    );
  }

  try {
    const res = await fetch(
      `${API_BASE}/admin/catalog/review-queue?status=${encodeURIComponent(activeStatus)}`,
      {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      },
    );
    const json = (await res.json()) as {
      data?: { items?: QueueItem[] };
      error?: { message?: string };
    };

    if (!res.ok) {
      return (
        <BrandShell portalTitle="Catalog Moderation" realmLabel="admin">
          <StatePanel
            state="permission-denied"
            title={res.status === 403 ? 'MFA or Moderator Permission Required' : 'Access Denied'}
            description={json.error?.message ?? 'Cannot access moderation queue.'}
            actionHref="/admin/mfa"
            actionLabel="Verify Admin MFA"
          />
        </BrandShell>
      );
    }

    const items = json.data?.items ?? [];

    return (
      <BrandShell
        portalTitle="Catalog Moderation"
        realmLabel="admin"
        navLinks={[
          { href: '/', label: 'Overview' },
          { href: '/catalog', label: 'Catalog Moderation' },
          { href: '/audit-logs', label: 'Audit Logs' },
          { href: '/mfa', label: 'MFA' },
        ]}
      >
        <div style={{ display: 'grid', gap: '1.25rem' }}>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            {STATUSES.map((st) => (
              <Button key={st} asChild variant={st === activeStatus ? 'primary' : 'secondary'}>
                <a href={`/admin/catalog?status=${st}`} style={{ textDecoration: 'none' }}>
                  {st}
                </a>
              </Button>
            ))}
          </div>

          {items.length === 0 ? (
            <StatePanel
              state="empty"
              title={`No Products in ${activeStatus}`}
              description="Switch status filters above to inspect other moderation states."
            />
          ) : (
            <div style={{ display: 'grid', gap: '0.85rem' }}>
              {items.map((item) => (
                <div
                  key={item.id}
                  style={{
                    backgroundColor: PHILPZO_COLORS.white,
                    border: `1px solid ${PHILPZO_COLORS.borderWarm}`,
                    borderRadius: '0.75rem',
                    padding: '1.15rem',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '1rem',
                  }}
                >
                  <div style={{ display: 'grid', gap: '0.35rem' }}>
                    <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                      <StatusBadge tone="brand">{item.moderationStatus}</StatusBadge>
                      {item.isDemo ? <StatusBadge tone="warning">DEMO</StatusBadge> : null}
                      <StatusBadge tone={item.attributeValidation.valid ? 'success' : 'danger'}>
                        {item.attributeValidation.valid
                          ? 'Attributes Valid'
                          : `${item.attributeValidation.errors.length} Attribute Issue(s)`}
                      </StatusBadge>
                    </div>
                    <strong>{item.name}</strong>
                    <span style={{ fontSize: '0.85rem', color: PHILPZO_COLORS.charcoalMuted }}>
                      {item.category.name} · {item.brand.name} · {item.variants.length} variant(s) ·{' '}
                      {item.media.length} media
                    </span>
                  </div>
                  <Button asChild variant="primary">
                    <a href={`/admin/catalog/${item.id}`} style={{ textDecoration: 'none' }}>
                      Inspect &amp; Moderate
                    </a>
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      </BrandShell>
    );
  } catch {
    return (
      <BrandShell portalTitle="Catalog Moderation" realmLabel="admin">
        <StatePanel
          state="error"
          title="Moderation Queue Unavailable"
          description="Unable to reach backend catalog moderation service."
        />
      </BrandShell>
    );
  }
}
