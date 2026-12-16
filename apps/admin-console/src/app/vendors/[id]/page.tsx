import React from 'react';
import { BrandShell, StatePanel, StatusBadge } from '@philpzo/ui-web';
import { PHILPZO_COLORS } from '@philpzo/design-tokens';
import { ADMIN_API_BASE, ADMIN_NAV_LINKS, getAdminAccessToken } from '../../../lib/bff-proxy';
import { VendorReviewActionsClient } from './VendorReviewActionsClient';

export default async function AdminVendorApplicationDetailPage(props: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await props.params;
  const token = await getAdminAccessToken();
  if (!token) {
    return (
      <BrandShell
        portalTitle="Vendor Application Review"
        realmLabel="admin"
        navLinks={ADMIN_NAV_LINKS}
      >
        <StatePanel
          state="permission-denied"
          title="Admin Authentication Required"
          description="Sign in and verify Admin MFA to inspect vendor KYC submissions."
          actionHref="/admin/login"
          actionLabel="Admin Sign In"
        />
      </BrandShell>
    );
  }

  try {
    const res = await fetch(
      `${ADMIN_API_BASE}/admin/vendors/applications/${encodeURIComponent(id)}`,
      { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' },
    );
    const json = await res.json();

    if (!res.ok || !json.data) {
      return (
        <BrandShell
          portalTitle="Vendor Application Review"
          realmLabel="admin"
          navLinks={ADMIN_NAV_LINKS}
        >
          <StatePanel
            state="permission-denied"
            title="Unable to Load Application"
            description={json?.error?.message ?? 'Application not found or MFA required.'}
            actionHref="/admin/vendors"
            actionLabel="Back to Vendor Queue"
          />
        </BrandShell>
      );
    }

    const { application, vendor, kycDocuments, history } = json.data;

    return (
      <BrandShell
        portalTitle="Vendor Application Review"
        realmLabel="admin"
        subtitle={application.businessDisplayName}
        navLinks={ADMIN_NAV_LINKS}
      >
        <div style={{ display: 'grid', gap: '1.25rem' }}>
          <div
            style={{
              backgroundColor: PHILPZO_COLORS.white,
              border: `1px solid ${PHILPZO_COLORS.borderWarm}`,
              borderRadius: '0.75rem',
              padding: '1.25rem',
              display: 'grid',
              gap: '0.5rem',
            }}
          >
            <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
              <StatusBadge tone="brand">APP: {application.status}</StatusBadge>
              <StatusBadge tone="neutral">VENDOR: {vendor.status}</StatusBadge>
              <StatusBadge tone="neutral">KYC: {vendor.kycStatus}</StatusBadge>
              <StatusBadge tone="warning">Submission v{application.submissionVersion}</StatusBadge>
            </div>
            <h1 style={{ margin: 0, fontSize: '1.3rem' }}>{application.businessDisplayName}</h1>
            <div style={{ fontSize: '0.86rem', color: PHILPZO_COLORS.charcoalMuted }}>
              Legal Name: {application.legalBusinessName} · Type: {application.businessType} ·
              Contact: {application.contactEmail} / {application.contactPhone}
            </div>
            <div style={{ fontSize: '0.86rem', color: PHILPZO_COLORS.charcoalMuted }}>
              Address: {application.businessAddress.line1}, {application.businessAddress.city},{' '}
              {application.businessAddress.state} {application.businessAddress.postalCode}
            </div>
          </div>

          <VendorReviewActionsClient
            applicationId={application.id}
            applicationStatus={application.status}
            kycDocs={kycDocuments ?? []}
          />

          <div
            style={{
              backgroundColor: PHILPZO_COLORS.white,
              border: `1px solid ${PHILPZO_COLORS.borderWarm}`,
              borderRadius: '0.75rem',
              padding: '1.25rem',
              display: 'grid',
              gap: '0.5rem',
            }}
          >
            <h2 style={{ margin: 0, fontSize: '1.05rem' }}>Append-Only Application History</h2>
            {(history ?? []).length === 0 ? (
              <p style={{ margin: 0, fontSize: '0.84rem', color: PHILPZO_COLORS.charcoalMuted }}>
                No history entries recorded.
              </p>
            ) : (
              (
                history as Array<{
                  id: string;
                  action: string;
                  fromStatus: string;
                  toStatus: string;
                  reason: string | null;
                }>
              ).map((h) => (
                <div
                  key={h.id}
                  style={{
                    fontSize: '0.84rem',
                    borderBottom: `1px solid ${PHILPZO_COLORS.borderWarm}`,
                    paddingBottom: '0.35rem',
                  }}
                >
                  <StatusBadge tone="neutral">{h.action}</StatusBadge>{' '}
                  <span>
                    {h.fromStatus} → {h.toStatus}
                  </span>
                  {h.reason ? <span> · {h.reason}</span> : null}
                </div>
              ))
            )}
          </div>
        </div>
      </BrandShell>
    );
  } catch {
    return (
      <BrandShell
        portalTitle="Vendor Application Review"
        realmLabel="admin"
        navLinks={ADMIN_NAV_LINKS}
      >
        <StatePanel
          state="error"
          title="Backend Unavailable"
          description="Unable to load vendor review detail."
        />
      </BrandShell>
    );
  }
}
