'use client';

import React, { useState } from 'react';
import { BrandShell, Button, StatePanel } from '@philpzo/ui-web';
import { PHILPZO_COLORS } from '@philpzo/design-tokens';

export default function CustomerRegisterPage() {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < 12) {
      setError('Password must be at least 12 characters.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/session/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fullName, email, password }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message ?? 'Registration failed.');
        return;
      }
      window.location.href = '/account';
    } catch {
      setError('Unable to reach registration service.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <BrandShell
      portalTitle="Create Customer Account"
      realmLabel="customer"
      navLinks={[
        { href: '/', label: 'Home' },
        { href: '/login', label: 'Sign In' },
      ]}
    >
      <div style={{ maxWidth: '460px', margin: '0 auto', display: 'grid', gap: '1rem' }}>
        {error ? (
          <StatePanel state="error" title="Registration Validation" description={error} />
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
          <h1 style={{ margin: 0, fontSize: '1.25rem' }}>Create Customer Account</h1>
          <label style={{ display: 'grid', gap: '0.35rem', fontSize: '0.9rem' }}>
            <span>Full Name</span>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              disabled={loading}
              required
              style={{ padding: '0.6rem', borderRadius: '0.4rem', border: '1px solid #C9BDA8' }}
            />
          </label>
          <label style={{ display: 'grid', gap: '0.35rem', fontSize: '0.9rem' }}>
            <span>Email</span>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={loading}
              required
              style={{ padding: '0.6rem', borderRadius: '0.4rem', border: '1px solid #C9BDA8' }}
            />
          </label>
          <label style={{ display: 'grid', gap: '0.35rem', fontSize: '0.9rem' }}>
            <span>Password (min 12 chars)</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={loading}
              minLength={12}
              required
              style={{ padding: '0.6rem', borderRadius: '0.4rem', border: '1px solid #C9BDA8' }}
            />
          </label>
          <Button type="submit" disabled={loading}>
            {loading ? 'Creating account...' : 'Create Account'}
          </Button>
        </form>
      </div>
    </BrandShell>
  );
}
