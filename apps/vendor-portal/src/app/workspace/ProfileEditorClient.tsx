'use client';

import React, { useState } from 'react';
import { Button, StatePanel } from '@philpzo/ui-web';
import { PHILPZO_COLORS } from '@philpzo/design-tokens';

export function ProfileEditorClient({
  canEdit,
  initialProfile,
}: {
  canEdit: boolean;
  initialProfile: {
    displayName: string;
    publicStoreName: string | null;
    contactEmail: string | null;
    contactPhone: string | null;
  };
}) {
  const [displayName, setDisplayName] = useState(initialProfile.displayName);
  const [publicStoreName, setPublicStoreName] = useState(initialProfile.publicStoreName ?? '');
  const [contactEmail, setContactEmail] = useState(initialProfile.contactEmail ?? '');
  const [contactPhone, setContactPhone] = useState(initialProfile.contactPhone ?? '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  if (!canEdit) {
    return (
      <StatePanel
        state="permission-denied"
        title="Read-Only Profile View"
        description="Your assigned vendor role does not include vendor:profile:write permission."
      />
    );
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setLoading(true);
    try {
      const payload: Record<string, unknown> = { displayName };

      // Allow intentional clearing of optional fields
      if (publicStoreName.trim()) {
        payload.publicStoreName = publicStoreName.trim();
      } else {
        payload.publicStoreName = null; // Explicitly clear
      }

      if (contactEmail.trim()) {
        payload.contactEmail = contactEmail.trim();
      } else {
        payload.contactEmail = null; // Explicitly clear
      }

      if (contactPhone.trim()) {
        payload.contactPhone = contactPhone.trim();
      } else {
        payload.contactPhone = null; // Explicitly clear
      }

      const res = await fetch('/vendor/api/vendor/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message ?? 'Failed to update vendor profile.');
        return;
      }
      setSuccess('Vendor store profile updated.');
    } catch {
      setError('Unable to reach vendor service.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <form
      onSubmit={handleSave}
      style={{
        backgroundColor: PHILPZO_COLORS.white,
        border: `1px solid ${PHILPZO_COLORS.borderWarm}`,
        borderRadius: '0.75rem',
        padding: '1.25rem',
        display: 'grid',
        gap: '0.85rem',
      }}
    >
      <h2 style={{ margin: 0, fontSize: '1.05rem' }}>Permitted Store Profile Settings</h2>
      {error ? <StatePanel state="error" title="Update Rejected" description={error} /> : null}
      {success ? <StatePanel state="success" title="Saved" description={success} /> : null}

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '0.85rem',
        }}
      >
        <label style={{ display: 'grid', gap: '0.3rem', fontSize: '0.86rem' }}>
          <span>Business Display Name</span>
          <input
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            disabled={loading}
            required
            style={{ padding: '0.55rem', borderRadius: '0.4rem', border: '1px solid #C9BDA8' }}
          />
        </label>
        <label style={{ display: 'grid', gap: '0.3rem', fontSize: '0.86rem' }}>
          <span>Public Store Name</span>
          <input
            value={publicStoreName}
            onChange={(e) => setPublicStoreName(e.target.value)}
            disabled={loading}
            placeholder="Shown on approved customer offers"
            style={{ padding: '0.55rem', borderRadius: '0.4rem', border: '1px solid #C9BDA8' }}
          />
        </label>
        <label style={{ display: 'grid', gap: '0.3rem', fontSize: '0.86rem' }}>
          <span>Operations Contact Email</span>
          <input
            type="email"
            value={contactEmail}
            onChange={(e) => setContactEmail(e.target.value)}
            disabled={loading}
            style={{ padding: '0.55rem', borderRadius: '0.4rem', border: '1px solid #C9BDA8' }}
          />
        </label>
        <label style={{ display: 'grid', gap: '0.3rem', fontSize: '0.86rem' }}>
          <span>Operations Contact Phone</span>
          <input
            value={contactPhone}
            onChange={(e) => setContactPhone(e.target.value)}
            disabled={loading}
            style={{ padding: '0.55rem', borderRadius: '0.4rem', border: '1px solid #C9BDA8' }}
          />
        </label>
      </div>

      <div>
        <Button type="submit" disabled={loading}>
          {loading ? 'Saving...' : 'Save Store Profile'}
        </Button>
      </div>
    </form>
  );
}
