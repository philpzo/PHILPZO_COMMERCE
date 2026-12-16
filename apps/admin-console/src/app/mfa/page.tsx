'use client';

import React, { useState } from 'react';
import { BrandShell, Button, StatePanel } from '@philpzo/ui-web';
import { PHILPZO_COLORS } from '@philpzo/design-tokens';

export default function AdminMfaPage() {
  const [code, setCode] = useState('');
  const [enrollData, setEnrollData] = useState<{
    otpauthUri: string;
    manualEntryKey: string;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleEnrol() {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/admin/api/session/mfa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'enrol' }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message ?? 'MFA enrollment failed.');
        return;
      }
      setEnrollData(json.data);
    } catch {
      setError('Unable to reach admin MFA service.');
    } finally {
      setLoading(false);
    }
  }

  async function handleVerify(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/admin/api/session/mfa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'verify', code }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message ?? 'Invalid TOTP code.');
        return;
      }
      window.location.href = '/admin/audit-logs';
    } catch {
      setError('Unable to verify MFA code.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <BrandShell
      portalTitle="Admin MFA Verification"
      realmLabel="admin"
      navLinks={[
        { href: '/admin', label: 'Overview' },
        { href: '/admin/audit-logs', label: 'Audit Logs' },
      ]}
    >
      <div style={{ maxWidth: '520px', margin: '0 auto', display: 'grid', gap: '1rem' }}>
        {error ? <StatePanel state="error" title="MFA Error" description={error} /> : null}
        <div
          style={{
            backgroundColor: PHILPZO_COLORS.white,
            border: `1px solid ${PHILPZO_COLORS.borderWarm}`,
            borderRadius: '0.75rem',
            padding: '1.5rem',
            display: 'grid',
            gap: '1rem',
          }}
        >
          <h1 style={{ margin: 0, fontSize: '1.25rem' }}>Mandatory Admin MFA</h1>
          <Button type="button" variant="secondary" onClick={handleEnrol} disabled={loading}>
            Enrol / Rotate TOTP Secret
          </Button>
          {enrollData ? (
            <div style={{ fontSize: '0.85rem', fontFamily: 'var(--font-mono, monospace)' }}>
              <div>Manual Key: {enrollData.manualEntryKey}</div>
            </div>
          ) : null}
          <form onSubmit={handleVerify} style={{ display: 'grid', gap: '0.85rem' }}>
            <label style={{ display: 'grid', gap: '0.35rem', fontSize: '0.9rem' }}>
              <span>6-Digit TOTP Code</span>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                disabled={loading}
                required
                style={{ padding: '0.6rem', borderRadius: '0.4rem', border: '1px solid #C9BDA8' }}
              />
            </label>
            <Button type="submit" disabled={loading}>
              {loading ? 'Verifying...' : 'Verify MFA & Elevate Session'}
            </Button>
          </form>
        </div>
      </div>
    </BrandShell>
  );
}
