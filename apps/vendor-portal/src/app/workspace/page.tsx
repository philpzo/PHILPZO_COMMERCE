import React from 'react';
import { BrandShell, Button, StatePanel, StatusBadge } from '@philpzo/ui-web';
import { PHILPZO_COLORS } from '@philpzo/design-tokens';
import { getVendorAccessToken, VENDOR_API_BASE, VENDOR_NAV_LINKS } from '../../lib/bff-proxy';
import { ProfileEditorClient } from './ProfileEditorClient';

interface DashboardResponse {
  vendor: {
    id: string;
    slug: string | null;
    displayName: string;
    legalName: string | null;
    publicStoreName: string | null;
    contactEmail: string | null;
    contactPhone: string | null;
    status: string;
    kycStatus: string;
    externalGovKycStatus: string;
    isDemo: boolean;
    suspendedReason: string | null;
  };
  membershipRoleKey: string | null;
  permissions: string[];
  application: {
    id: string;
    status: string;
    submissionVersion: number;
    rejectionReason: string | null;
  } | null;
  activeStaffCount: number;
  offerCounts: {
    total: number;
    approved: number;
    pendingReview: number;
    draftOrNeedsChanges: number;
    rejected: number;
  };
}

export default async function VendorWorkspacePage() {
  const token = await getVendorAccessToken();
  if (!token) {
    return (
      <BrandShell portalTitle="Seller Dashboard" realmLabel="vendor" navLinks={VENDOR_NAV_LINKS}>
        <StatePanel
          state="permission-denied"
          title="Vendor Authentication Required"
          description="Sign in with a vendor-realm account to access your isolated seller workspace."
          actionHref="/vendor/login"
          actionLabel="Vendor Sign In"
        />
      </BrandShell>
    );
  }

  try {
    const res = await fetch(`${VENDOR_API_BASE}/vendor/dashboard`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
    const json = (await res.json()) as { data?: DashboardResponse; error?: { message?: string } };

    if (!res.ok || !json.data) {
      return (
        <BrandShell portalTitle="Seller Dashboard" realmLabel="vendor" navLinks={VENDOR_NAV_LINKS}>
          <StatePanel
            state="permission-denied"
            title="Vendor Workspace Access Denied"
            description={json?.error?.message ?? 'Valid vendor-realm membership required.'}
            actionHref="/vendor/login"
            actionLabel="Vendor Sign In"
          />
        </BrandShell>
      );
    }

    const d = json.data;
    const canWriteProfile = d.permissions.includes('vendor:profile:write');

    return (
      <BrandShell
        portalTitle="Seller Dashboard"
        realmLabel="vendor"
        subtitle={`Scoped Tenant: ${d.vendor.displayName}`}
        navLinks={VENDOR_NAV_LINKS}
      >
        <div style={{ display: 'grid', gap: '1.25rem' }}>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <StatusBadge
              tone={
                d.vendor.status === 'APPROVED'
                  ? 'success'
                  : d.vendor.status === 'SUSPENDED' || d.vendor.status === 'REJECTED'
                    ? 'danger'
                    : 'warning'
              }
            >
              VENDOR: {d.vendor.status}
            </StatusBadge>
            <StatusBadge tone={d.vendor.kycStatus === 'APPROVED' ? 'success' : 'warning'}>
              INTERNAL KYC: {d.vendor.kycStatus}
            </StatusBadge>
            <StatusBadge tone="neutral">ROLE: {d.membershipRoleKey ?? 'vendor'}</StatusBadge>
            {d.vendor.isDemo ? <StatusBadge tone="warning">DEMO FIXTURE</StatusBadge> : null}
          </div>

          {d.vendor.status === 'SUSPENDED' && d.vendor.suspendedReason ? (
            <StatePanel
              state="error"
              title="Vendor Account Suspended"
              description={`Reason: ${d.vendor.suspendedReason}. Approved offers are hidden until an administrator reactivates your account.`}
            />
          ) : null}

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
            <h1 style={{ margin: 0, fontSize: '1.35rem' }}>{d.vendor.displayName}</h1>
            <div style={{ fontSize: '0.86rem', color: PHILPZO_COLORS.charcoalMuted }}>
              External Government KYC Provider Status:{' '}
              <strong>{d.vendor.externalGovKycStatus}</strong> (manual internal review only;
              real-world statutory verification requires authorized provider integration).
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
                gap: '0.75rem',
              }}
            >
              {[
                { label: 'Application Status', value: d.application?.status ?? 'NOT_STARTED' },
                { label: 'Active Staff Members', value: String(d.activeStaffCount) },
                { label: 'Approved Offers', value: String(d.offerCounts.approved) },
                { label: 'Pending Review Offers', value: String(d.offerCounts.pendingReview) },
                {
                  label: 'Draft / Needs Changes',
                  value: String(d.offerCounts.draftOrNeedsChanges),
                },
              ].map((stat) => (
                <div
                  key={stat.label}
                  style={{
                    padding: '0.75rem',
                    borderRadius: '0.5rem',
                    backgroundColor: PHILPZO_COLORS.ivoryLight,
                    border: `1px solid ${PHILPZO_COLORS.borderWarm}`,
                  }}
                >
                  <div style={{ fontSize: '0.76rem', color: PHILPZO_COLORS.charcoalMuted }}>
                    {stat.label}
                  </div>
                  <div style={{ fontSize: '1.15rem', fontWeight: 700, marginTop: '0.25rem' }}>
                    {stat.value}
                  </div>
                </div>
              ))}
            </div>

            <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
              <Button asChild>
                <a href="/vendor/application" style={{ textDecoration: 'none' }}>
                  {d.application ? 'View Onboarding & KYC' : 'Start Onboarding Application'}
                </a>
              </Button>
              <Button asChild variant="secondary">
                <a href="/vendor/staff" style={{ textDecoration: 'none' }}>
                  Staff Memberships
                </a>
              </Button>
              <Button asChild variant="secondary">
                <a href="/vendor/offers" style={{ textDecoration: 'none' }}>
                  Vendor Offers
                </a>
              </Button>
            </div>
          </div>

          <ProfileEditorClient canEdit={canWriteProfile} initialProfile={d.vendor} />
        </div>
      </BrandShell>
    );
  } catch {
    return (
      <BrandShell portalTitle="Seller Dashboard" realmLabel="vendor" navLinks={VENDOR_NAV_LINKS}>
        <StatePanel
          state="error"
          title="Backend Unavailable"
          description="Unable to load vendor dashboard summary."
        />
      </BrandShell>
    );
  }
}
