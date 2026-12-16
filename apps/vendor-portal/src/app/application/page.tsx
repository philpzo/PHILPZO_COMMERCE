import React from 'react';
import { BrandShell, StatePanel, StatusBadge } from '@philpzo/ui-web';
import { PHILPZO_COLORS } from '@philpzo/design-tokens';
import { getVendorAccessToken, VENDOR_API_BASE, VENDOR_NAV_LINKS } from '../../lib/bff-proxy';
import { VendorApplicationClient } from './VendorApplicationClient';

export default async function VendorApplicationPage() {
  const token = await getVendorAccessToken();
  if (!token) {
    return (
      <BrandShell portalTitle="Application & KYC" realmLabel="vendor" navLinks={VENDOR_NAV_LINKS}>
        <StatePanel
          state="permission-denied"
          title="Vendor Authentication Required"
          description="Sign in to create or inspect your vendor onboarding application."
          actionHref="/vendor/login"
          actionLabel="Vendor Sign In"
        />
      </BrandShell>
    );
  }

  try {
    const [dashRes, appRes] = await Promise.all([
      fetch(`${VENDOR_API_BASE}/vendor/dashboard`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      }),
      fetch(`${VENDOR_API_BASE}/vendor/applications/me`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      }),
    ]);

    const dashJson = await dashRes.json();
    const appJson = await appRes.json();

    if (!dashRes.ok || !appRes.ok) {
      return (
        <BrandShell portalTitle="Application & KYC" realmLabel="vendor" navLinks={VENDOR_NAV_LINKS}>
          <StatePanel
            state="permission-denied"
            title="Access Denied"
            description={
              appJson?.error?.message ?? dashJson?.error?.message ?? 'Vendor session required.'
            }
            actionHref="/vendor/login"
            actionLabel="Vendor Sign In"
          />
        </BrandShell>
      );
    }

    const canWrite = (dashJson.data?.permissions ?? []).includes('vendor:application:write');
    const history = (appJson.data?.history ?? []) as Array<{
      id: string;
      action: string;
      fromStatus: string;
      toStatus: string;
      reason: string | null;
      createdAt: string;
    }>;

    return (
      <BrandShell
        portalTitle="Application & KYC"
        realmLabel="vendor"
        subtitle="Business onboarding and private compliance document submission"
        navLinks={VENDOR_NAV_LINKS}
      >
        <div style={{ display: 'grid', gap: '1.25rem' }}>
          <VendorApplicationClient
            canWrite={canWrite}
            initialApplication={appJson.data?.application ?? null}
            initialDocs={appJson.data?.kycDocuments ?? []}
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
            <h2 style={{ margin: 0, fontSize: '1.05rem' }}>Application Audit History</h2>
            {history.length === 0 ? (
              <p style={{ margin: 0, fontSize: '0.85rem', color: PHILPZO_COLORS.charcoalMuted }}>
                No application lifecycle events recorded yet.
              </p>
            ) : (
              history.map((h) => (
                <div
                  key={h.id}
                  style={{
                    fontSize: '0.84rem',
                    borderBottom: `1px solid ${PHILPZO_COLORS.borderWarm}`,
                    paddingBottom: '0.4rem',
                  }}
                >
                  <StatusBadge tone="neutral">{h.action}</StatusBadge>{' '}
                  <span>
                    {h.fromStatus} → {h.toStatus}
                  </span>
                  {h.reason ? <span> · Reason: {h.reason}</span> : null}
                </div>
              ))
            )}
          </div>
        </div>
      </BrandShell>
    );
  } catch {
    return (
      <BrandShell portalTitle="Application & KYC" realmLabel="vendor" navLinks={VENDOR_NAV_LINKS}>
        <StatePanel
          state="error"
          title="Backend Unavailable"
          description="Unable to reach onboarding service."
        />
      </BrandShell>
    );
  }
}
