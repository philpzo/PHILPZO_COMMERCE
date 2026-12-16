import React from 'react';
import { cookies } from 'next/headers';
import { BrandShell, StatePanel, StatusBadge } from '@philpzo/ui-web';

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000/api/v1';

export default async function OperationsLocationPage() {
  const cookieStore = await cookies();
  const token = cookieStore.get('philpzo_ops_access')?.value;

  if (!token) {
    return (
      <BrandShell portalTitle="Location Context" realmLabel="operations">
        <StatePanel
          state="permission-denied"
          title="Operations Authentication Required"
          description="Sign in with a store manager or warehouse staff account."
          actionHref="/operations/login"
          actionLabel="Operations Sign In"
        />
      </BrandShell>
    );
  }

  try {
    const meRes = await fetch(`${API_BASE}/me`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
    const meJson = await meRes.json();
    if (!meRes.ok || meJson.data?.realm !== 'operations') {
      return (
        <BrandShell portalTitle="Location Context" realmLabel="operations">
          <StatePanel
            state="permission-denied"
            title="Operations Realm Required"
            description={meJson?.error?.message ?? 'Invalid operations session.'}
            actionHref="/operations/login"
            actionLabel="Operations Sign In"
          />
        </BrandShell>
      );
    }

    const locRole = (meJson.data.roles ?? []).find(
      (r: { scopeType: string; scopeId: string | null }) =>
        (r.scopeType === 'STORE' || r.scopeType === 'WAREHOUSE') && typeof r.scopeId === 'string',
    );
    if (!locRole?.scopeId) {
      return (
        <BrandShell portalTitle="Location Context" realmLabel="operations">
          <StatePanel
            state="empty"
            title="No Store or Warehouse Assigned"
            description="No scoped store/warehouse assignment found for your account."
          />
        </BrandShell>
      );
    }

    const locRes = await fetch(`${API_BASE}/operations/locations/${locRole.scopeId}/context`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
    const locJson = await locRes.json();
    if (!locRes.ok) {
      return (
        <BrandShell portalTitle="Location Context" realmLabel="operations">
          <StatePanel
            state="permission-denied"
            title="Location Scope Denied"
            description={locJson?.error?.message ?? 'Access denied for location.'}
          />
        </BrandShell>
      );
    }

    return (
      <BrandShell
        portalTitle="Location Context"
        realmLabel="operations"
        navLinks={[{ href: '/operations', label: 'Overview' }]}
      >
        <div style={{ display: 'grid', gap: '1rem' }}>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <StatusBadge tone="success">LOCATION SCOPE VERIFIED</StatusBadge>
            <StatusBadge tone="neutral">{locJson.data.locationType}</StatusBadge>
          </div>
          <StatePanel
            state="success"
            title={`${locJson.data.name} (${locJson.data.code})`}
            description={`Location ID: ${locJson.data.id} · Role: ${locRole.roleKey}`}
          />
        </div>
      </BrandShell>
    );
  } catch {
    return (
      <BrandShell portalTitle="Location Context" realmLabel="operations">
        <StatePanel
          state="error"
          title="Backend Unavailable"
          description="Unable to verify operations location scope."
        />
      </BrandShell>
    );
  }
}
