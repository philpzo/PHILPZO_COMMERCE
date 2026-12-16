import React from 'react';
import { cookies } from 'next/headers';
import { BrandShell, StatePanel, StatusBadge } from '@philpzo/ui-web';
import { PHILPZO_COLORS } from '@philpzo/design-tokens';
import { ModerationActionsClient } from './ModerationActionsClient';

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000/api/v1';

interface AdminProductDetail {
  id: string;
  slug: string;
  name: string;
  description: string;
  moderationStatus: string;
  publicationStatus: string;
  isDemo: boolean;
  attributes: Record<string, unknown>;
  category: { name: string; slug: string };
  brand: { name: string; slug: string };
  variants: Array<{
    id: string;
    sku: string;
    title: string;
    attributes: Record<string, unknown>;
  }>;
  media: Array<{
    id: string;
    altText: string;
    mimeType: string;
    uploadStatus: string;
    moderationStatus: string;
    provenanceSource: string;
    rightsLicenseBasis: string;
  }>;
  moderationHistory: Array<{
    id: string;
    decision: string;
    fromStatus: string;
    toStatus: string;
    reason: string | null;
    createdAt: string;
  }>;
  attributeValidation: {
    valid: boolean;
    errors: Array<{ field: string; issue: string }>;
  };
}

export default async function AdminCatalogReviewDetailPage(props: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await props.params;
  const cookieStore = await cookies();
  const token = cookieStore.get('philpzo_admin_access')?.value;

  if (!token) {
    return (
      <BrandShell portalTitle="Product Moderation Preview" realmLabel="admin">
        <StatePanel
          state="permission-denied"
          title="Admin Authentication Required"
          description="Sign in and verify Admin MFA to inspect this submission."
          actionHref="/admin/login"
          actionLabel="Admin Sign In"
        />
      </BrandShell>
    );
  }

  try {
    const res = await fetch(`${API_BASE}/admin/catalog/${encodeURIComponent(id)}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
    const json = (await res.json()) as {
      data?: AdminProductDetail;
      error?: { message?: string };
    };

    if (!res.ok || !json.data) {
      return (
        <BrandShell portalTitle="Product Moderation Preview" realmLabel="admin">
          <StatePanel
            state="permission-denied"
            title="Unable to Open Submission"
            description={json.error?.message ?? 'Product not found or MFA required.'}
            actionHref="/admin/catalog"
            actionLabel="Back to Queue"
          />
        </BrandShell>
      );
    }

    const detail = json.data;

    return (
      <BrandShell
        portalTitle="Product Moderation Preview"
        realmLabel="admin"
        navLinks={[
          { href: '/catalog', label: 'Review Queue' },
          { href: '/audit-logs', label: 'Audit Logs' },
        ]}
      >
        <div style={{ display: 'grid', gap: '1.25rem' }}>
          <div
            style={{
              backgroundColor: PHILPZO_COLORS.white,
              border: `1px solid ${PHILPZO_COLORS.borderWarm}`,
              borderRadius: '0.75rem',
              padding: '1.25rem',
              display: 'grid',
              gap: '0.6rem',
            }}
          >
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <StatusBadge tone="brand">{detail.moderationStatus}</StatusBadge>
              <StatusBadge tone="neutral">{detail.publicationStatus}</StatusBadge>
              {detail.isDemo ? <StatusBadge tone="warning">DEMO</StatusBadge> : null}
            </div>
            <h1 style={{ margin: 0, fontSize: '1.45rem' }}>{detail.name}</h1>
            <p style={{ margin: 0, color: PHILPZO_COLORS.charcoalMuted }}>{detail.description}</p>
            <div style={{ fontSize: '0.88rem' }}>
              Category: <strong>{detail.category.name}</strong> · Brand:{' '}
              <strong>{detail.brand.name}</strong>
            </div>
          </div>

          {!detail.attributeValidation.valid ? (
            <StatePanel
              state="error"
              title="Attribute Schema Validation Feedback"
              description={detail.attributeValidation.errors
                .map((e) => `${e.field}: ${e.issue}`)
                .join(' | ')}
            />
          ) : (
            <StatePanel
              state="success"
              title="Category Attribute Validation Passed"
              description="All required product and variant attributes match the category schema."
            />
          )}

          <div
            style={{
              backgroundColor: PHILPZO_COLORS.white,
              border: `1px solid ${PHILPZO_COLORS.borderWarm}`,
              borderRadius: '0.75rem',
              padding: '1.25rem',
              display: 'grid',
              gap: '0.75rem',
            }}
          >
            <h2 style={{ margin: 0, fontSize: '1.05rem' }}>Variants ({detail.variants.length})</h2>
            {detail.variants.map((v) => (
              <div
                key={v.id}
                style={{
                  padding: '0.65rem',
                  borderRadius: '0.45rem',
                  backgroundColor: PHILPZO_COLORS.ivoryLight,
                  fontSize: '0.88rem',
                }}
              >
                <strong>{v.title}</strong> · <code>{v.sku}</code> · {JSON.stringify(v.attributes)}
              </div>
            ))}
          </div>

          <div
            style={{
              backgroundColor: PHILPZO_COLORS.white,
              border: `1px solid ${PHILPZO_COLORS.borderWarm}`,
              borderRadius: '0.75rem',
              padding: '1.25rem',
              display: 'grid',
              gap: '0.75rem',
            }}
          >
            <h2 style={{ margin: 0, fontSize: '1.05rem' }}>Media Assets ({detail.media.length})</h2>
            {detail.media.length === 0 ? (
              <span style={{ color: PHILPZO_COLORS.charcoalMuted }}>No media uploaded yet.</span>
            ) : (
              <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
                {detail.media.map((m) => (
                  <div
                    key={m.id}
                    style={{
                      border: `1px solid ${PHILPZO_COLORS.borderWarm}`,
                      borderRadius: '0.5rem',
                      padding: '0.75rem',
                      width: '220px',
                      display: 'grid',
                      gap: '0.4rem',
                      fontSize: '0.8rem',
                    }}
                  >
                    {m.uploadStatus === 'UPLOADED' ? (
                      <img
                        src={`/admin/api/catalog/media/${m.id}`}
                        alt={m.altText}
                        style={{ width: '96px', height: '96px', objectFit: 'contain' }}
                      />
                    ) : null}
                    <StatusBadge tone="neutral">
                      {m.uploadStatus} / {m.moderationStatus}
                    </StatusBadge>
                    <span>Source: {m.provenanceSource}</span>
                    <span>Rights: {m.rightsLicenseBasis}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <ModerationActionsClient
            productId={detail.id}
            currentStatus={detail.moderationStatus}
            attributesValid={detail.attributeValidation.valid}
          />

          <div
            style={{
              backgroundColor: PHILPZO_COLORS.white,
              border: `1px solid ${PHILPZO_COLORS.borderWarm}`,
              borderRadius: '0.75rem',
              padding: '1.25rem',
              display: 'grid',
              gap: '0.6rem',
            }}
          >
            <h2 style={{ margin: 0, fontSize: '1.05rem' }}>Moderation History (Append-Only)</h2>
            {detail.moderationHistory.length === 0 ? (
              <span style={{ color: PHILPZO_COLORS.charcoalMuted }}>
                No moderation decisions yet.
              </span>
            ) : (
              detail.moderationHistory.map((h) => (
                <div key={h.id} style={{ fontSize: '0.85rem' }}>
                  <strong>{h.decision}</strong> ({h.fromStatus} → {h.toStatus}) ·{' '}
                  {h.reason ?? 'No reason provided'} · {h.createdAt}
                </div>
              ))
            )}
          </div>
        </div>
      </BrandShell>
    );
  } catch {
    return (
      <BrandShell portalTitle="Product Moderation Preview" realmLabel="admin">
        <StatePanel
          state="error"
          title="Moderation Preview Unavailable"
          description="Unable to reach backend catalog moderation service."
        />
      </BrandShell>
    );
  }
}
