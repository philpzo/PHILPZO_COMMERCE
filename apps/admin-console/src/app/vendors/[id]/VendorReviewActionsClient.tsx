'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button, StatePanel, StatusBadge } from '@philpzo/ui-web';
import { PHILPZO_COLORS } from '@philpzo/design-tokens';

interface KycDocAdminView {
  id: string;
  documentType: string;
  mimeType: string;
  sizeBytes: number;
  uploadStatus: string;
  verificationStatus: string;
  externalVerificationStatus: string;
  version: number;
  reviewReason: string | null;
}

export function VendorReviewActionsClient({
  applicationId,
  applicationStatus,
  kycDocs,
}: {
  applicationId: string;
  applicationStatus: string;
  kycDocs: KycDocAdminView[];
}) {
  const router = useRouter();
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function decideKyc(
    documentId: string,
    decision: 'VERIFIED_INTERNALLY' | 'NEEDS_CHANGES' | 'REJECTED',
  ) {
    if (decision !== 'VERIFIED_INTERNALLY' && reason.trim().length < 5) {
      setError(
        'Enter a review reason of at least 5 characters before rejecting or requesting changes.',
      );
      return;
    }
    setError(null);
    setSuccess(null);
    setLoading(true);
    try {
      const res = await fetch(`/admin/api/vendors/kyc/${encodeURIComponent(documentId)}/decision`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          decision,
          ...(reason.trim() ? { reason: reason.trim() } : {}),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message ?? 'KYC document decision failed.');
        return;
      }
      setSuccess(`KYC document updated to ${decision}.`);
      router.refresh();
    } catch {
      setError('Unable to reach KYC moderation API.');
    } finally {
      setLoading(false);
    }
  }

  async function decideApplication(
    decision: 'UNDER_REVIEW' | 'APPROVED' | 'NEEDS_CHANGES' | 'REJECTED',
  ) {
    if ((decision === 'REJECTED' || decision === 'NEEDS_CHANGES') && reason.trim().length < 5) {
      setError('Enter a reason of at least 5 characters for rejection or requested changes.');
      return;
    }
    setError(null);
    setSuccess(null);
    setLoading(true);
    try {
      const res = await fetch(
        `/admin/api/vendors/applications/${encodeURIComponent(applicationId)}/decision`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            decision,
            ...(reason.trim() ? { reason: reason.trim() } : {}),
          }),
        },
      );
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message ?? 'Application decision failed.');
        return;
      }
      setSuccess(`Application transitioned to ${decision}.`);
      router.refresh();
    } catch {
      setError('Unable to reach application moderation API.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{ display: 'grid', gap: '1.25rem' }}>
      {error ? (
        <StatePanel state="error" title="Review Decision Rejected" description={error} />
      ) : null}
      {success ? (
        <StatePanel state="success" title="Decision Recorded" description={success} />
      ) : null}

      <div
        style={{
          backgroundColor: PHILPZO_COLORS.white,
          border: `1px solid ${PHILPZO_COLORS.borderWarm}`,
          borderRadius: '0.75rem',
          padding: '1.25rem',
          display: 'grid',
          gap: '0.85rem',
        }}
      >
        <h2 style={{ margin: 0, fontSize: '1.05rem' }}>Private KYC Documents Review</h2>
        <p style={{ margin: 0, fontSize: '0.84rem', color: PHILPZO_COLORS.charcoalMuted }}>
          Internal manual review verifies uploaded files only. External government KYC remains{' '}
          <strong>NOT_AVAILABLE_EXTERNAL_DEPENDENCY</strong> until authorized provider integration.
        </p>

        <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.85rem' }}>
          <span>Reviewer Rationale (required for Reject / Needs Changes)</span>
          <textarea
            rows={2}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            disabled={loading}
            placeholder="Record factual moderation reason..."
            style={{ padding: '0.55rem', borderRadius: '0.4rem', border: '1px solid #C9BDA8' }}
          />
        </label>

        {kycDocs.length === 0 ? (
          <StatePanel
            state="empty"
            title="No Uploaded KYC Documents"
            description="No uploaded compliance files attached to this application."
          />
        ) : (
          kycDocs.map((doc) => (
            <div
              key={doc.id}
              style={{
                padding: '0.85rem',
                borderRadius: '0.5rem',
                border: `1px solid ${PHILPZO_COLORS.borderWarm}`,
                display: 'grid',
                gap: '0.5rem',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '0.5rem',
                }}
              >
                <div
                  style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', alignItems: 'center' }}
                >
                  <strong>{doc.documentType}</strong>
                  <StatusBadge tone="neutral">v{doc.version}</StatusBadge>
                  <StatusBadge
                    tone={
                      doc.verificationStatus === 'VERIFIED_INTERNALLY'
                        ? 'success'
                        : doc.verificationStatus === 'REJECTED'
                          ? 'danger'
                          : 'warning'
                    }
                  >
                    {doc.verificationStatus}
                  </StatusBadge>
                </div>
                {doc.uploadStatus === 'UPLOADED' ? (
                  <Button asChild variant="secondary">
                    <a
                      href={`/admin/api/vendors/kyc/${encodeURIComponent(doc.id)}/content`}
                      target="_blank"
                      rel="noreferrer"
                      style={{ textDecoration: 'none' }}
                    >
                      Open Private KYC File
                    </a>
                  </Button>
                ) : null}
              </div>

              <div style={{ fontSize: '0.8rem', color: PHILPZO_COLORS.charcoalMuted }}>
                {doc.mimeType} · {doc.sizeBytes} bytes · Upload: {doc.uploadStatus} · External Gov
                Verification: {doc.externalVerificationStatus}
              </div>

              {doc.uploadStatus === 'UPLOADED' &&
              (doc.verificationStatus === 'PENDING_REVIEW' ||
                doc.verificationStatus === 'NEEDS_CHANGES') ? (
                <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                  <Button
                    type="button"
                    disabled={loading}
                    onClick={() => decideKyc(doc.id, 'VERIFIED_INTERNALLY')}
                  >
                    Verify Internally
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={loading}
                    onClick={() => decideKyc(doc.id, 'NEEDS_CHANGES')}
                  >
                    Request Changes
                  </Button>
                  <Button
                    type="button"
                    variant="danger"
                    disabled={loading}
                    onClick={() => decideKyc(doc.id, 'REJECTED')}
                  >
                    Reject Document
                  </Button>
                </div>
              ) : null}
            </div>
          ))
        )}
      </div>

      <div
        style={{
          backgroundColor: PHILPZO_COLORS.white,
          border: `1px solid ${PHILPZO_COLORS.borderWarm}`,
          borderRadius: '0.75rem',
          padding: '1.25rem',
          display: 'grid',
          gap: '0.85rem',
        }}
      >
        <h2 style={{ margin: 0, fontSize: '1.05rem' }}>Application Decision</h2>
        <div style={{ display: 'flex', gap: '0.55rem', flexWrap: 'wrap' }}>
          <Button
            type="button"
            variant="secondary"
            disabled={loading || applicationStatus !== 'SUBMITTED'}
            onClick={() => decideApplication('UNDER_REVIEW')}
          >
            Start Review (UNDER_REVIEW)
          </Button>
          <Button
            type="button"
            disabled={loading || applicationStatus !== 'UNDER_REVIEW'}
            onClick={() => decideApplication('APPROVED')}
          >
            Approve Vendor
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={
              loading || (applicationStatus !== 'SUBMITTED' && applicationStatus !== 'UNDER_REVIEW')
            }
            onClick={() => decideApplication('NEEDS_CHANGES')}
          >
            Request Changes
          </Button>
          <Button
            type="button"
            variant="danger"
            disabled={loading || applicationStatus !== 'UNDER_REVIEW'}
            onClick={() => decideApplication('REJECTED')}
          >
            Reject Application
          </Button>
        </div>
      </div>
    </div>
  );
}
