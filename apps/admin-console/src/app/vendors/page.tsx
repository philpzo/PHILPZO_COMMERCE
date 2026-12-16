import React from 'react';
import { BrandShell, Button, StatePanel, StatusBadge } from '@philpzo/ui-web';
import { PHILPZO_COLORS } from '@philpzo/design-tokens';
import { ADMIN_API_BASE, ADMIN_NAV_LINKS, getAdminAccessToken } from '../../lib/bff-proxy';
import { VendorLifecycleClient } from './VendorLifecycleClient';

const APP_STATUSES = [
  'SUBMITTED',
  'UNDER_REVIEW',
  'NEEDS_CHANGES',
  'APPROVED',
  'REJECTED',
  'DRAFT',
] as const;

interface ApplicationQueueItem {
  id: string;
  businessDisplayName: string;
  legalBusinessName: string;
  businessType: string;
  status: string;
  submissionVersion: number;
  vendorStatus: string;
  vendorKycStatus: string;
  kycDocumentCount: number;
  verifiedInternalCount: number;
}

export default async function AdminVendorsQueuePage(props: {
  searchParams: Promise<{ status?: string }>;
}) {
  const sp = await props.searchParams;
  const activeStatus =
    sp.status && APP_STATUSES.includes(sp.status as (typeof APP_STATUSES)[number])
      ? sp.status
      : 'SUBMITTED';

  const token = await getAdminAccessToken();
  if (!token) {
    return (
      <BrandShell
        portalTitle="Vendor KYC & Applications"
        realmLabel="admin"
        navLinks={ADMIN_NAV_LINKS}
      >
        <StatePanel
          state="permission-denied"
          title="Admin Authentication Required"
          description="Sign in and verify Admin MFA to review vendor KYC applications."
          actionHref="/admin/login"
          actionLabel="Admin Sign In"
        />
      </BrandShell>
    );
  }

  try {
    const [appsRes, vendorsRes] = await Promise.all([
      fetch(
        `${ADMIN_API_BASE}/admin/vendors/applications?status=${encodeURIComponent(activeStatus)}`,
        {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        },
      ),
      fetch(`${ADMIN_API_BASE}/admin/vendors`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      }),
    ]);

    const appsJson = await appsRes.json();
    const vendorsJson = await vendorsRes.json();

    if (!appsRes.ok || !vendorsRes.ok) {
      return (
        <BrandShell
          portalTitle="Vendor KYC & Applications"
          realmLabel="admin"
          navLinks={ADMIN_NAV_LINKS}
        >
          <StatePanel
            state="permission-denied"
            title="MFA or Moderator Permission Required"
            description={appsJson?.error?.message ?? 'Cannot access vendor moderation queue.'}
            actionHref="/admin/mfa"
            actionLabel="Verify Admin MFA"
          />
        </BrandShell>
      );
    }

    const apps = (appsJson.data?.items ?? []) as ApplicationQueueItem[];
    const vendors = vendorsJson.data?.items ?? [];

    return (
      <BrandShell
        portalTitle="Vendor KYC & Applications"
        realmLabel="admin"
        subtitle="MFA-protected onboarding verification & lifecycle governance"
        navLinks={ADMIN_NAV_LINKS}
      >
        <div style={{ display: 'grid', gap: '1.5rem' }}>
          <section style={{ display: 'grid', gap: '0.85rem' }}>
            <h2 style={{ margin: 0, fontSize: '1.15rem' }}>Onboarding Applications Queue</h2>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              {APP_STATUSES.map((st) => (
                <Button key={st} asChild variant={st === activeStatus ? 'primary' : 'secondary'}>
                  <a href={`/admin/vendors?status=${st}`} style={{ textDecoration: 'none' }}>
                    {st}
                  </a>
                </Button>
              ))}
            </div>

            {apps.length === 0 ? (
              <StatePanel
                state="empty"
                title={`No Applications in ${activeStatus}`}
                description="Select another status filter above or await vendor submissions."
              />
            ) : (
              apps.map((app) => (
                <div
                  key={app.id}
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
                    <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                      <StatusBadge tone="brand">{app.status}</StatusBadge>
                      <StatusBadge tone="neutral">v{app.submissionVersion}</StatusBadge>
                      <StatusBadge tone={app.verifiedInternalCount > 0 ? 'success' : 'warning'}>
                        KYC Docs: {app.verifiedInternalCount}/{app.kycDocumentCount} verified
                      </StatusBadge>
                    </div>
                    <strong>{app.businessDisplayName}</strong>
                    <div style={{ fontSize: '0.82rem', color: PHILPZO_COLORS.charcoalMuted }}>
                      {app.legalBusinessName} · {app.businessType}
                    </div>
                  </div>
                  <Button asChild>
                    <a
                      href={`/admin/vendors/${encodeURIComponent(app.id)}`}
                      style={{ textDecoration: 'none' }}
                    >
                      Inspect KYC &amp; Decide
                    </a>
                  </Button>
                </div>
              ))
            )}
          </section>

          <section style={{ display: 'grid', gap: '0.85rem' }}>
            <h2 style={{ margin: 0, fontSize: '1.15rem' }}>Vendor Lifecycle Controls</h2>
            <VendorLifecycleClient vendors={vendors} />
          </section>
        </div>
      </BrandShell>
    );
  } catch {
    return (
      <BrandShell
        portalTitle="Vendor KYC & Applications"
        realmLabel="admin"
        navLinks={ADMIN_NAV_LINKS}
      >
        <StatePanel
          state="error"
          title="Backend Unavailable"
          description="Unable to load vendor KYC queue."
        />
      </BrandShell>
    );
  }
}
