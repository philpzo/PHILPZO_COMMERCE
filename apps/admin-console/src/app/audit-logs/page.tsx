import React from 'react';
import { cookies } from 'next/headers';
import { BrandShell, StatePanel, StatusBadge } from '@philpzo/ui-web';
import { PHILPZO_COLORS } from '@philpzo/design-tokens';

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000/api/v1';

export default async function AdminAuditLogsPage() {
  const cookieStore = await cookies();
  const token = cookieStore.get('philpzo_admin_access')?.value;

  if (!token) {
    return (
      <BrandShell portalTitle="Audit Logs" realmLabel="admin">
        <StatePanel
          state="permission-denied"
          title="Admin Authentication Required"
          description="Sign in and verify MFA to inspect append-only audit logs."
          actionHref="/admin/login"
          actionLabel="Admin Sign In"
        />
      </BrandShell>
    );
  }

  try {
    const res = await fetch(`${API_BASE}/admin/audit-logs?limit=25`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
    const json = await res.json();

    if (!res.ok) {
      return (
        <BrandShell portalTitle="Audit Logs" realmLabel="admin">
          <StatePanel
            state="permission-denied"
            title={res.status === 403 ? 'MFA or Permission Required' : 'Access Denied'}
            description={json?.error?.message ?? 'Cannot inspect audit logs.'}
            actionHref="/admin/mfa"
            actionLabel="Verify Admin MFA"
          />
        </BrandShell>
      );
    }

    const items: Array<{
      id: string;
      action: string;
      targetType: string;
      actorRealm: string | null;
      createdAt: string;
    }> = json.data?.items ?? [];

    if (items.length === 0) {
      return (
        <BrandShell portalTitle="Audit Logs" realmLabel="admin">
          <StatePanel
            state="empty"
            title="No Audit Events Found"
            description="No security audit records matched the current query."
          />
        </BrandShell>
      );
    }

    return (
      <BrandShell
        portalTitle="Audit Logs"
        realmLabel="admin"
        navLinks={[
          { href: '/', label: 'Overview' },
          { href: '/mfa', label: 'MFA' },
        ]}
      >
        <div style={{ display: 'grid', gap: '1rem' }}>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <StatusBadge tone="success">MFA VERIFIED</StatusBadge>
            <StatusBadge tone="neutral">APPEND-ONLY AUDIT STREAM</StatusBadge>
          </div>
          <div
            style={{
              backgroundColor: PHILPZO_COLORS.white,
              border: `1px solid ${PHILPZO_COLORS.borderWarm}`,
              borderRadius: '0.75rem',
              overflowX: 'auto',
            }}
          >
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.88rem' }}>
              <thead>
                <tr
                  style={{
                    textAlign: 'left',
                    borderBottom: `1px solid ${PHILPZO_COLORS.borderWarm}`,
                  }}
                >
                  <th style={{ padding: '0.75rem' }}>Action</th>
                  <th style={{ padding: '0.75rem' }}>Target</th>
                  <th style={{ padding: '0.75rem' }}>Realm</th>
                  <th style={{ padding: '0.75rem' }}>Timestamp (UTC)</th>
                </tr>
              </thead>
              <tbody>
                {items.map((row) => (
                  <tr
                    key={row.id}
                    style={{ borderBottom: `1px solid ${PHILPZO_COLORS.warmIvory}` }}
                  >
                    <td style={{ padding: '0.7rem', fontFamily: 'var(--font-mono, monospace)' }}>
                      {row.action}
                    </td>
                    <td style={{ padding: '0.7rem' }}>{row.targetType}</td>
                    <td style={{ padding: '0.7rem' }}>{row.actorRealm ?? 'system'}</td>
                    <td style={{ padding: '0.7rem' }}>{row.createdAt}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </BrandShell>
    );
  } catch {
    return (
      <BrandShell portalTitle="Audit Logs" realmLabel="admin">
        <StatePanel
          state="error"
          title="Audit Service Unavailable"
          description="Unable to query backend audit logs."
        />
      </BrandShell>
    );
  }
}
