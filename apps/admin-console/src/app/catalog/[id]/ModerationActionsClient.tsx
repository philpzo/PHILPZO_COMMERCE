'use client';

import React, { useState } from 'react';
import { Button, StatePanel } from '@philpzo/ui-web';
import { PHILPZO_COLORS } from '@philpzo/design-tokens';

export function ModerationActionsClient({
  productId,
  currentStatus,
  attributesValid,
}: {
  productId: string;
  currentStatus: string;
  attributesValid: boolean;
}) {
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function submitDecision(
    decision: 'APPROVED' | 'REJECTED' | 'REQUEST_CHANGES' | 'ARCHIVED',
  ) {
    setError(null);
    setSuccess(null);
    if (decision !== 'APPROVED' && reason.trim().length < 5) {
      setError(
        'A reason of at least 5 characters is required for rejection, changes, or archival.',
      );
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(`/admin/api/catalog/${encodeURIComponent(productId)}/decision`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          decision,
          reason: reason.trim() || undefined,
          approvePendingMedia: decision === 'APPROVED',
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message ?? 'Moderation decision failed.');
        return;
      }
      setSuccess(`Moderation decision ${decision} recorded.`);
      window.location.reload();
    } catch {
      setError('Unable to reach moderation service.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      style={{
        backgroundColor: PHILPZO_COLORS.white,
        border: `1px solid ${PHILPZO_COLORS.borderWarm}`,
        borderRadius: '0.75rem',
        padding: '1.25rem',
        display: 'grid',
        gap: '1rem',
      }}
    >
      <h2 style={{ margin: 0, fontSize: '1.05rem' }}>Moderator Decision</h2>
      {error ? <StatePanel state="error" title="Moderation Rejected" description={error} /> : null}
      {success ? <StatePanel state="success" title="Updated" description={success} /> : null}

      <label style={{ display: 'grid', gap: '0.35rem', fontSize: '0.88rem' }}>
        <span>Decision Reason (required for Reject / Request Changes / Archive)</span>
        <textarea
          rows={3}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          disabled={loading}
          placeholder="Document moderation rationale for append-only audit trail..."
          style={{ padding: '0.6rem', borderRadius: '0.4rem', border: '1px solid #C9BDA8' }}
        />
      </label>

      <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap' }}>
        <Button
          type="button"
          disabled={loading || currentStatus !== 'PENDING_REVIEW' || !attributesValid}
          onClick={() => submitDecision('APPROVED')}
        >
          Approve &amp; Publish
        </Button>
        <Button
          type="button"
          variant="secondary"
          disabled={loading || currentStatus !== 'PENDING_REVIEW'}
          onClick={() => submitDecision('REQUEST_CHANGES')}
        >
          Request Changes
        </Button>
        <Button
          type="button"
          variant="danger"
          disabled={loading || currentStatus !== 'PENDING_REVIEW'}
          onClick={() => submitDecision('REJECTED')}
        >
          Reject
        </Button>
        <Button
          type="button"
          variant="ghost"
          disabled={loading || currentStatus === 'ARCHIVED'}
          onClick={() => submitDecision('ARCHIVED')}
        >
          Archive
        </Button>
      </div>
    </div>
  );
}
