'use client';

import React, { useState } from 'react';
import { Button, StatePanel, StatusBadge } from '@philpzo/ui-web';
import { PHILPZO_COLORS } from '@philpzo/design-tokens';

interface VendorRow {
  id: string;
  displayName: string;
  legalName: string | null;
  status: string;
  kycStatus: string;
  externalGovKycStatus: string;
  isDemo: boolean;
  suspendedReason: string | null;
}

export function VendorLifecycleClient({ vendors }: { vendors: VendorRow[] }) {
  const [reason, setReason] = useState('');
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function runAction(vendorId: string, action: 'suspend' | 'reactivate') {
    if (reason.trim().length < 5) {
      setError('Enter an audit reason of at least 5 characters before suspending or reactivating.');
      return;
    }
    setError(null);
    setSuccess(null);
    setLoadingId(vendorId);
    try {
      const res = await fetch(`/admin/api/vendors/${encodeURIComponent(vendorId)}/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: reason.trim() }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message ?? `Unable to ${action} vendor.`);
        return;
      }
      setSuccess(`Vendor ${action} action recorded.`);
      window.location.reload();
    } catch {
      setError('Unable to reach vendor governance service.');
    } finally {
      setLoadingId(null);
    }
  }

  return (
    <div style={{ display: 'grid', gap: '0.85rem' }}>
      {error ? (
        <StatePanel state="error" title="Governance Action Rejected" description={error} />
      ) : null}
      {success ? <StatePanel state="success" title="Updated" description={success} /> : null}

      <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.85rem' }}>
        <span>Governance Audit Reason (applied to Suspend / Reactivate)</span>
        <input
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Document compliance/audit reason (min 5 chars)..."
          style={{ padding: '0.55rem', borderRadius: '0.4rem', border: '1px solid #C9BDA8' }}
        />
      </label>

      {vendors.length === 0 ? (
        <StatePanel
          state="empty"
          title="No Vendors Registered"
          description="Vendor records appear here once sellers register or onboarding completes."
        />
      ) : (
        vendors.map((v) => (
          <div
            key={v.id}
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
              <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                <strong>{v.displayName}</strong>
                <StatusBadge
                  tone={
                    v.status === 'APPROVED'
                      ? 'success'
                      : v.status === 'SUSPENDED' || v.status === 'REJECTED'
                        ? 'danger'
                        : 'warning'
                  }
                >
                  {v.status}
                </StatusBadge>
                <StatusBadge tone="neutral">KYC: {v.kycStatus}</StatusBadge>
                {v.isDemo ? <StatusBadge tone="warning">DEMO</StatusBadge> : null}
              </div>
              <div style={{ fontSize: '0.8rem', color: PHILPZO_COLORS.charcoalMuted }}>
                Gov KYC: {v.externalGovKycStatus}
                {v.suspendedReason ? ` · Suspended: ${v.suspendedReason}` : ''}
              </div>
            </div>

            <div style={{ display: 'flex', gap: '0.5rem' }}>
              {v.status === 'APPROVED' ? (
                <Button
                  type="button"
                  variant="danger"
                  disabled={loadingId === v.id}
                  onClick={() => runAction(v.id, 'suspend')}
                >
                  Suspend
                </Button>
              ) : null}
              {v.status === 'SUSPENDED' && v.kycStatus === 'APPROVED' ? (
                <Button
                  type="button"
                  variant="secondary"
                  disabled={loadingId === v.id}
                  onClick={() => runAction(v.id, 'reactivate')}
                >
                  Reactivate
                </Button>
              ) : null}
            </div>
          </div>
        ))
      )}
    </div>
  );
}
