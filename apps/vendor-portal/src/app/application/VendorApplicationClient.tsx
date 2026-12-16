'use client';

import React, { useState } from 'react';
import { Button, StatePanel, StatusBadge } from '@philpzo/ui-web';
import { PHILPZO_COLORS } from '@philpzo/design-tokens';

interface ApplicationData {
  id: string;
  businessDisplayName: string;
  legalBusinessName: string;
  businessType: string;
  publicStoreSlug: string | null;
  contactEmail: string;
  contactPhone: string;
  businessAddress: {
    line1: string;
    line2?: string;
    city: string;
    state: string;
    postalCode: string;
    country: 'IN';
  };
  notes: string | null;
  status: string;
  submissionVersion: number;
  rejectionReason: string | null;
}

interface KycDocView {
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

const BUSINESS_TYPES = [
  'SOLE_PROPRIETORSHIP',
  'PARTNERSHIP',
  'LLP',
  'PRIVATE_LIMITED',
  'PUBLIC_LIMITED',
  'HUF',
  'OTHER',
] as const;

const KYC_DOC_TYPES = [
  'BUSINESS_REGISTRATION',
  'TAX_CERTIFICATE_REF',
  'IDENTITY_PROOF_REF',
  'BANK_ACCOUNT_PROOF_REF',
  'ADDRESS_PROOF',
  'AUTHORIZED_SIGNATORY_LETTER',
] as const;

export function VendorApplicationClient({
  canWrite,
  initialApplication,
  initialDocs,
}: {
  canWrite: boolean;
  initialApplication: ApplicationData | null;
  initialDocs: KycDocView[];
}) {
  const [appId, setAppId] = useState<string | null>(initialApplication?.id ?? null);
  const [status, setStatus] = useState(initialApplication?.status ?? 'NEW');
  const [businessDisplayName, setBusinessDisplayName] = useState(
    initialApplication?.businessDisplayName ?? '',
  );
  const [legalBusinessName, setLegalBusinessName] = useState(
    initialApplication?.legalBusinessName ?? '',
  );
  const [businessType, setBusinessType] = useState(
    initialApplication?.businessType ?? 'PRIVATE_LIMITED',
  );
  const [publicStoreSlug, setPublicStoreSlug] = useState(initialApplication?.publicStoreSlug ?? '');
  const [contactEmail, setContactEmail] = useState(initialApplication?.contactEmail ?? '');
  const [contactPhone, setContactPhone] = useState(initialApplication?.contactPhone ?? '');
  const [line1, setLine1] = useState(initialApplication?.businessAddress.line1 ?? '');
  const [city, setCity] = useState(initialApplication?.businessAddress.city ?? '');
  const [stateName, setStateName] = useState(initialApplication?.businessAddress.state ?? '');
  const [postalCode, setPostalCode] = useState(
    initialApplication?.businessAddress.postalCode ?? '',
  );
  const [notes, setNotes] = useState(initialApplication?.notes ?? '');

  const [docType, setDocType] = useState<string>('BUSINESS_REGISTRATION');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [declaration, setDeclaration] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  if (!canWrite) {
    return (
      <StatePanel
        state="permission-denied"
        title="Onboarding Access Restricted"
        description="Your assigned vendor role does not permit vendor application or KYC uploads."
      />
    );
  }

  const editable =
    !appId || status === 'DRAFT' || status === 'NEEDS_CHANGES' || status === 'REJECTED';

  async function handleSaveDraft(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setLoading(true);
    try {
      const payload = {
        businessDisplayName,
        legalBusinessName,
        businessType,
        ...(publicStoreSlug.trim() ? { publicStoreSlug: publicStoreSlug.trim() } : {}),
        contactEmail,
        contactPhone,
        businessAddress: { line1, city, state: stateName, postalCode, country: 'IN' as const },
        ...(notes.trim() ? { notes: notes.trim() } : {}),
      };

      const res = await fetch(
        appId
          ? `/vendor/api/vendor/applications/${encodeURIComponent(appId)}`
          : '/vendor/api/vendor/applications',
        {
          method: appId ? 'PATCH' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        },
      );
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message ?? 'Failed to save vendor application.');
        return;
      }
      setAppId(json.data.id);
      setStatus(json.data.status);
      setSuccess('Application saved. Upload private KYC documents before submitting.');
      window.location.reload();
    } catch {
      setError('Unable to reach vendor onboarding service.');
    } finally {
      setLoading(false);
    }
  }

  async function handleKycUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!appId || !selectedFile) {
      setError('Save the application draft and select a PDF, PNG, JPEG, or WebP file first.');
      return;
    }
    if (!declaration) {
      setError('Confirm the non-PII synthetic/document declaration before uploading.');
      return;
    }

    setError(null);
    setSuccess(null);
    setLoading(true);
    try {
      const presignRes = await fetch(
        `/vendor/api/vendor/applications/${encodeURIComponent(appId)}/kyc/presign`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            documentType: docType,
            mimeType: selectedFile.type || 'application/pdf',
            sizeBytes: selectedFile.size,
            declarationAccepted: true,
          }),
        },
      );
      const presignJson = await presignRes.json();
      if (!presignRes.ok) {
        setError(presignJson?.error?.message ?? 'KYC presign request failed.');
        return;
      }

      const fileBytes = await selectedFile.arrayBuffer();
      const uploadRes = await fetch(
        `/vendor/api/vendor/kyc/${encodeURIComponent(presignJson.data.documentId)}/upload`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/octet-stream' },
          body: fileBytes,
        },
      );
      const uploadJson = await uploadRes.json();
      if (!uploadRes.ok) {
        setError(uploadJson?.error?.message ?? 'KYC file upload failed signature validation.');
        return;
      }

      setSuccess('Private KYC document uploaded and verified for review.');
      window.location.reload();
    } catch {
      setError('Unable to upload KYC document.');
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmitApplication() {
    if (!appId) return;
    setError(null);
    setSuccess(null);
    setLoading(true);
    try {
      const res = await fetch(`/vendor/api/vendor/applications/${encodeURIComponent(appId)}/submit`, {
        method: 'POST',
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message ?? 'Unable to submit application.');
        return;
      }
      setSuccess('Application submitted for admin review.');
      window.location.reload();
    } catch {
      setError('Unable to submit application.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{ display: 'grid', gap: '1.25rem' }}>
      {error ? <StatePanel state="error" title="Onboarding Error" description={error} /> : null}
      {success ? <StatePanel state="success" title="Updated" description={success} /> : null}

      {initialApplication?.rejectionReason ? (
        <StatePanel
          state="error"
          title={`Moderator Feedback (${initialApplication.status})`}
          description={initialApplication.rejectionReason}
        />
      ) : null}

      <form
        onSubmit={handleSaveDraft}
        style={{
          backgroundColor: PHILPZO_COLORS.white,
          border: `1px solid ${PHILPZO_COLORS.borderWarm}`,
          borderRadius: '0.75rem',
          padding: '1.25rem',
          display: 'grid',
          gap: '0.85rem',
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
          <h2 style={{ margin: 0, fontSize: '1.05rem' }}>Business Details</h2>
          <StatusBadge tone="brand">STATUS: {status}</StatusBadge>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
            gap: '0.85rem',
          }}
        >
          <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.85rem' }}>
            <span>Business Display Name</span>
            <input
              value={businessDisplayName}
              onChange={(e) => setBusinessDisplayName(e.target.value)}
              disabled={!editable || loading}
              required
              style={{ padding: '0.55rem', borderRadius: '0.4rem', border: '1px solid #C9BDA8' }}
            />
          </label>
          <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.85rem' }}>
            <span>Legal Business Name</span>
            <input
              value={legalBusinessName}
              onChange={(e) => setLegalBusinessName(e.target.value)}
              disabled={!editable || loading}
              required
              style={{ padding: '0.55rem', borderRadius: '0.4rem', border: '1px solid #C9BDA8' }}
            />
          </label>
          <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.85rem' }}>
            <span>Business Entity Type</span>
            <select
              value={businessType}
              onChange={(e) => setBusinessType(e.target.value)}
              disabled={!editable || loading}
              style={{ padding: '0.55rem', borderRadius: '0.4rem', border: '1px solid #C9BDA8' }}
            >
              {BUSINESS_TYPES.map((bt) => (
                <option key={bt} value={bt}>
                  {bt}
                </option>
              ))}
            </select>
          </label>
          <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.85rem' }}>
            <span>Requested Store Slug</span>
            <input
              value={publicStoreSlug}
              onChange={(e) => setPublicStoreSlug(e.target.value)}
              disabled={!editable || loading}
              placeholder="e.g. zenith-retail-demo"
              style={{ padding: '0.55rem', borderRadius: '0.4rem', border: '1px solid #C9BDA8' }}
            />
          </label>
          <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.85rem' }}>
            <span>Contact Email</span>
            <input
              type="email"
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
              disabled={!editable || loading}
              required
              style={{ padding: '0.55rem', borderRadius: '0.4rem', border: '1px solid #C9BDA8' }}
            />
          </label>
          <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.85rem' }}>
            <span>Contact Phone</span>
            <input
              value={contactPhone}
              onChange={(e) => setContactPhone(e.target.value)}
              disabled={!editable || loading}
              required
              style={{ padding: '0.55rem', borderRadius: '0.4rem', border: '1px solid #C9BDA8' }}
            />
          </label>
          <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.85rem' }}>
            <span>Address Line 1</span>
            <input
              value={line1}
              onChange={(e) => setLine1(e.target.value)}
              disabled={!editable || loading}
              required
              style={{ padding: '0.55rem', borderRadius: '0.4rem', border: '1px solid #C9BDA8' }}
            />
          </label>
          <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.85rem' }}>
            <span>City</span>
            <input
              value={city}
              onChange={(e) => setCity(e.target.value)}
              disabled={!editable || loading}
              required
              style={{ padding: '0.55rem', borderRadius: '0.4rem', border: '1px solid #C9BDA8' }}
            />
          </label>
          <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.85rem' }}>
            <span>State</span>
            <input
              value={stateName}
              onChange={(e) => setStateName(e.target.value)}
              disabled={!editable || loading}
              required
              style={{ padding: '0.55rem', borderRadius: '0.4rem', border: '1px solid #C9BDA8' }}
            />
          </label>
          <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.85rem' }}>
            <span>PIN Code (India 6-digit)</span>
            <input
              value={postalCode}
              onChange={(e) => setPostalCode(e.target.value)}
              disabled={!editable || loading}
              required
              placeholder="560001"
              style={{ padding: '0.55rem', borderRadius: '0.4rem', border: '1px solid #C9BDA8' }}
            />
          </label>
        </div>

        <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.85rem' }}>
          <span>Notes (do not paste real Aadhaar/PAN/bank numbers here)</span>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            disabled={!editable || loading}
            style={{ padding: '0.55rem', borderRadius: '0.4rem', border: '1px solid #C9BDA8' }}
          />
        </label>

        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
          <Button type="submit" disabled={!editable || loading}>
            {loading
              ? 'Saving...'
              : appId
                ? 'Update Application Draft'
                : 'Create Application Draft'}
          </Button>
          {appId && editable ? (
            <Button
              type="button"
              variant="secondary"
              disabled={
                loading || initialDocs.filter((d) => d.uploadStatus === 'UPLOADED').length === 0
              }
              onClick={handleSubmitApplication}
            >
              {status === 'NEEDS_CHANGES' || status === 'REJECTED'
                ? 'Resubmit for Moderation'
                : 'Submit for Moderation'}
            </Button>
          ) : null}
        </div>
      </form>

      {appId ? (
        <form
          onSubmit={handleKycUpload}
          style={{
            backgroundColor: PHILPZO_COLORS.white,
            border: `1px solid ${PHILPZO_COLORS.borderWarm}`,
            borderRadius: '0.75rem',
            padding: '1.25rem',
            display: 'grid',
            gap: '0.85rem',
          }}
        >
          <h2 style={{ margin: 0, fontSize: '1.05rem' }}>Private KYC Documents</h2>
          <p style={{ margin: 0, fontSize: '0.84rem', color: PHILPZO_COLORS.charcoalMuted }}>
            Stored strictly in private object storage (`philpzo-dev-kyc-private`). Never use real
            personal Aadhaar/PAN/bank files for local development testing.
          </p>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: '0.85rem',
            }}
          >
            <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.85rem' }}>
              <span>Document Category</span>
              <select
                value={docType}
                onChange={(e) => setDocType(e.target.value)}
                disabled={loading || status === 'APPROVED'}
                style={{ padding: '0.55rem', borderRadius: '0.4rem', border: '1px solid #C9BDA8' }}
              >
                {KYC_DOC_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </label>

            <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.85rem' }}>
              <span>File (PDF, PNG, JPEG, WebP · max 10 MB)</span>
              <input
                type="file"
                accept="application/pdf,image/png,image/jpeg,image/webp"
                onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                disabled={loading || status === 'APPROVED'}
              />
            </label>
          </div>

          <label
            style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', fontSize: '0.84rem' }}
          >
            <input
              type="checkbox"
              checked={declaration}
              onChange={(e) => setDeclaration(e.target.checked)}
              disabled={loading || status === 'APPROVED'}
            />
            <span>
              I confirm this document is authentic or synthetic dev test fixture only (internal
              review only; no external government verification active).
            </span>
          </label>

          <div>
            <Button type="submit" disabled={loading || status === 'APPROVED'}>
              {loading ? 'Uploading...' : 'Upload Private KYC Document'}
            </Button>
          </div>

          {initialDocs.length === 0 ? (
            <StatePanel
              state="empty"
              title="No KYC Documents Uploaded"
              description="Upload at least one valid PDF or image document before submitting your application."
            />
          ) : (
            <div style={{ display: 'grid', gap: '0.5rem' }}>
              {initialDocs.map((doc) => (
                <div
                  key={doc.id}
                  style={{
                    padding: '0.75rem',
                    borderRadius: '0.5rem',
                    border: `1px solid ${PHILPZO_COLORS.borderWarm}`,
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '0.5rem',
                  }}
                >
                  <div style={{ display: 'grid', gap: '0.2rem' }}>
                    <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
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
                    <div style={{ fontSize: '0.78rem', color: PHILPZO_COLORS.charcoalMuted }}>
                      {doc.mimeType} · {doc.sizeBytes} bytes · Upload: {doc.uploadStatus} · Gov KYC:{' '}
                      {doc.externalVerificationStatus}
                    </div>
                    {doc.reviewReason ? (
                      <div style={{ fontSize: '0.8rem', color: PHILPZO_COLORS.danger }}>
                        Review note: {doc.reviewReason}
                      </div>
                    ) : null}
                  </div>
                  {doc.uploadStatus === 'UPLOADED' ? (
                    <Button asChild variant="secondary">
                      <a
                        href={`/vendor/api/vendor/kyc/${encodeURIComponent(doc.id)}/content`}
                        target="_blank"
                        rel="noreferrer"
                        style={{ textDecoration: 'none' }}
                      >
                        View Private File
                      </a>
                    </Button>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </form>
      ) : null}
    </div>
  );
}
