import React from 'react';
import { cookies } from 'next/headers';
import { BrandShell, StatePanel, StatusBadge } from '@philpzo/ui-web';

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000/api/v1';

export default async function CustomerAccountPage() {
  const cookieStore = await cookies();
  const token = cookieStore.get('philpzo_customer_access')?.value;

  if (!token) {
    return (
      <BrandShell portalTitle="My Account" realmLabel="customer">
        <StatePanel
          state="permission-denied"
          title="Authentication Required"
          description="You must sign in to view your customer account."
          actionHref="/login"
          actionLabel="Sign In"
        />
      </BrandShell>
    );
  }

  let profile: { fullName: string; email: string | null; status: string; realm: string } | null =
    null;
  let errorMsg: string | null = null;

  try {
    const res = await fetch(`${API_BASE}/me`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
    const json = await res.json();
    if (!res.ok) {
      errorMsg = json?.error?.message ?? 'Session verification failed.';
    } else if (json.data?.realm !== 'customer') {
      errorMsg = 'Realm mismatch: customer session required.';
    } else {
      profile = json.data;
    }
  } catch {
    errorMsg = 'Backend API unreachable.';
  }

  if (errorMsg || !profile) {
    return (
      <BrandShell portalTitle="My Account" realmLabel="customer">
        <StatePanel
          state="permission-denied"
          title="Access Denied"
          description={errorMsg ?? 'Unable to verify session.'}
          actionHref="/login"
          actionLabel="Sign In Again"
        />
      </BrandShell>
    );
  }

  return (
    <BrandShell
      portalTitle="My Account"
      realmLabel="customer"
      navLinks={[{ href: '/', label: 'Home' }]}
    >
      <div style={{ display: 'grid', gap: '1rem' }}>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <StatusBadge tone="success">SERVER SESSION VERIFIED</StatusBadge>
          <StatusBadge tone="neutral">STATUS: {profile.status}</StatusBadge>
        </div>
        <StatePanel
          state="success"
          title={`Welcome, ${profile.fullName}`}
          description={`Authenticated email: ${profile.email ?? 'N/A'} (Realm: ${profile.realm})`}
        />
      </div>
    </BrandShell>
  );
}
