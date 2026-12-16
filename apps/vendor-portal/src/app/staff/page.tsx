import React from 'react';
import { BrandShell, StatePanel } from '@philpzo/ui-web';
import { getVendorAccessToken, VENDOR_API_BASE, VENDOR_NAV_LINKS } from '../../lib/bff-proxy';
import { VendorStaffClient } from './VendorStaffClient';

export default async function VendorStaffPage() {
  const token = await getVendorAccessToken();
  if (!token) {
    return (
      <BrandShell portalTitle="Staff Memberships" realmLabel="vendor" navLinks={VENDOR_NAV_LINKS}>
        <StatePanel
          state="permission-denied"
          title="Vendor Authentication Required"
          description="Sign in to view or manage vendor team members."
          actionHref="/vendor/login"
          actionLabel="Vendor Sign In"
        />
      </BrandShell>
    );
  }

  try {
    const [meRes, dashRes, staffRes] = await Promise.all([
      fetch(`${VENDOR_API_BASE}/me`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      }),
      fetch(`${VENDOR_API_BASE}/vendor/dashboard`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      }),
      fetch(`${VENDOR_API_BASE}/vendor/memberships`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      }),
    ]);

    const meJson = await meRes.json();
    const dashJson = await dashRes.json();
    const staffJson = await staffRes.json();

    if (!meRes.ok || !dashRes.ok || !staffRes.ok) {
      return (
        <BrandShell portalTitle="Staff Memberships" realmLabel="vendor" navLinks={VENDOR_NAV_LINKS}>
          <StatePanel
            state="permission-denied"
            title="Access Denied"
            description={staffJson?.error?.message ?? 'Scoped vendor membership required.'}
            actionHref="/vendor/login"
            actionLabel="Vendor Sign In"
          />
        </BrandShell>
      );
    }

    const canManage = (dashJson.data?.permissions ?? []).includes('vendor:staff:manage');

    return (
      <BrandShell
        portalTitle="Staff Memberships"
        realmLabel="vendor"
        subtitle="Least-privilege vendor team roles & revocation controls"
        navLinks={VENDOR_NAV_LINKS}
      >
        <VendorStaffClient
          canManage={canManage}
          currentUserId={meJson.data?.id ?? ''}
          initialMembers={staffJson.data?.items ?? []}
        />
      </BrandShell>
    );
  } catch {
    return (
      <BrandShell portalTitle="Staff Memberships" realmLabel="vendor" navLinks={VENDOR_NAV_LINKS}>
        <StatePanel
          state="error"
          title="Backend Unavailable"
          description="Unable to load vendor staff."
        />
      </BrandShell>
    );
  }
}
