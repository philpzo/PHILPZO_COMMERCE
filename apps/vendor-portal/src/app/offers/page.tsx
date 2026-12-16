import React from 'react';
import { BrandShell, StatePanel } from '@philpzo/ui-web';
import { getVendorAccessToken, VENDOR_API_BASE, VENDOR_NAV_LINKS } from '../../lib/bff-proxy';
import { VendorOffersClient } from './VendorOffersClient';

export default async function VendorOffersPage() {
  const token = await getVendorAccessToken();
  if (!token) {
    return (
      <BrandShell portalTitle="Vendor Offers" realmLabel="vendor" navLinks={VENDOR_NAV_LINKS}>
        <StatePanel
          state="permission-denied"
          title="Vendor Authentication Required"
          description="Sign in to manage vendor offers."
          actionHref="/vendor/login"
          actionLabel="Vendor Sign In"
        />
      </BrandShell>
    );
  }

  try {
    const [dashRes, offersRes] = await Promise.all([
      fetch(`${VENDOR_API_BASE}/vendor/dashboard`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      }),
      fetch(`${VENDOR_API_BASE}/vendor/offers`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      }),
    ]);

    const dashJson = await dashRes.json();
    const offersJson = await offersRes.json();

    if (!dashRes.ok || !offersRes.ok) {
      return (
        <BrandShell portalTitle="Vendor Offers" realmLabel="vendor" navLinks={VENDOR_NAV_LINKS}>
          <StatePanel
            state="permission-denied"
            title="Access Denied"
            description={offersJson?.error?.message ?? 'Vendor offer permissions required.'}
            actionHref="/vendor/login"
            actionLabel="Vendor Sign In"
          />
        </BrandShell>
      );
    }

    const vendor = dashJson.data?.vendor;
    const permissions: string[] = dashJson.data?.permissions ?? [];

    return (
      <BrandShell
        portalTitle="Vendor Offers"
        realmLabel="vendor"
        subtitle="INR pricing against approved master catalog variants"
        navLinks={VENDOR_NAV_LINKS}
      >
        <VendorOffersClient
          vendorApproved={vendor?.status === 'APPROVED' && vendor?.kycStatus === 'APPROVED'}
          vendorStatus={vendor?.status ?? 'UNKNOWN'}
          canWrite={permissions.includes('vendor:offer:write')}
          initialOffers={offersJson.data?.items ?? []}
        />
      </BrandShell>
    );
  } catch {
    return (
      <BrandShell portalTitle="Vendor Offers" realmLabel="vendor" navLinks={VENDOR_NAV_LINKS}>
        <StatePanel
          state="error"
          title="Backend Unavailable"
          description="Unable to load vendor offers."
        />
      </BrandShell>
    );
  }
}
