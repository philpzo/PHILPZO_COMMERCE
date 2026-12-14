import React from 'react';
import { cookies } from 'next/headers';
import { StatePanel, StatusBadge } from '@philpzo/ui-web';
import { StorefrontChrome } from '../../components/StorefrontChrome';
import { SignOutButton } from '../../components/SignOutButton';

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000/api/v1';

export default async function CustomerAccountPage() {
  const cookieStore = await cookies();
  const token = cookieStore.get('philpzo_customer_access')?.value;

  if (!token) {
    return (
      <StorefrontChrome>
        <StatePanel
          state="permission-denied"
          title="Sign in to view your account"
          description="Access your saved delivery addresses, profile details, and customer preferences."
          actionHref="/login"
          actionLabel="Sign In"
        />
      </StorefrontChrome>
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
      errorMsg = 'Customer account session required.';
    } else {
      profile = json.data;
    }
  } catch {
    errorMsg = 'Backend API unreachable.';
  }

  if (errorMsg || !profile) {
    return (
      <StorefrontChrome>
        <StatePanel
          state="permission-denied"
          title="Session Expired or Invalid"
          description={errorMsg ?? 'Unable to verify session.'}
          actionHref="/login"
          actionLabel="Sign In Again"
        />
      </StorefrontChrome>
    );
  }

  return (
    <StorefrontChrome>
      <div style={{ display: 'grid', gap: '1rem', maxWidth: '720px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <StatusBadge tone="success">SIGNED IN</StatusBadge>
            <StatusBadge tone="neutral">STATUS: {profile.status}</StatusBadge>
          </div>
          <SignOutButton />
        </div>
        <StatePanel
          state="success"
          title={`Welcome, ${profile.fullName}`}
          description={`Signed in as ${profile.email ?? 'N/A'} (${profile.realm} account)`}
          actionHref="/catalog"
          actionLabel="Continue Shopping"
        />
      </div>
    </StorefrontChrome>
  );
}
