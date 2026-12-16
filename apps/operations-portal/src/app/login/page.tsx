'use client';

import React, { useState } from 'react';
import { BrandShell, Button, StatePanel } from '@philpzo/ui-web';
import { PHILPZO_COLORS } from '@philpzo/design-tokens';

export default function OperationsLoginPage() {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/operations/api/session/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier, password }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message ?? 'Operations sign in failed.');
        return;
      }
      window.location.href = '/operations/location';
    } catch {
      setError('Unable to reach operations authentication service.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <BrandShell
      portalTitle="Operations Sign In"
      realmLabel="operations"
      navLinks={[{ href: '/operations', label: 'Overview' }]}
    >
      <div style={{ maxWidth: '460px', margin: '0 auto', display: 'grid', gap: '1rem' }}>
        {error ? (
          <StatePanel state="error" title="Operations Sign In Error" description={error} />
        ) : null}
        <form
          onSubmit={handleSubmit}
          style={{
            backgroundColor: PHILPZO_COLORS.white,
            border: `1px solid ${PHILPZO_COLORS.borderWarm}`,
            borderRadius: '0.75rem',
            padding: '1.5rem',
            display: 'grid',
            gap: '1rem',
          }}
        >
          <h1 style={{ margin: 0, fontSize: '1.25rem' }}>Store & Warehouse Sign In</h1>
          <label style={{ display: 'grid', gap: '0.35rem', fontSize: '0.9rem' }}>
            <span>Staff Email or Phone</span>
            <input
              type="text"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              disabled={loading}
              required
              style={{ padding: '0.6rem', borderRadius: '0.4rem', border: '1px solid #C9BDA8' }}
            />
          </label>
          <label style={{ display: 'grid', gap: '0.35rem', fontSize: '0.9rem' }}>
            <span>Password</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={loading}
              required
              style={{ padding: '0.6rem', borderRadius: '0.4rem', border: '1px solid #C9BDA8' }}
            />
          </label>
          <Button type="submit" disabled={loading}>
            {loading ? 'Signing in...' : 'Sign In'}
          </Button>
        </form>
      </div>
    </BrandShell>
  );
}
