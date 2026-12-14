'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Button, StatePanel } from '@philpzo/ui-web';
import { PHILPZO_COLORS } from '@philpzo/design-tokens';
import { StorefrontChrome } from '../../components/StorefrontChrome';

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
    <StorefrontChrome>
      <div style={{ maxWidth: '460px', margin: '1rem auto', display: 'grid', gap: '1rem' }}>
        {error ? (
          <StatePanel state="error" title="Registration Validation" description={error} />
        ) : null}
        <form
          onSubmit={handleSubmit}
          style={{
            backgroundColor: PHILPZO_COLORS.white,
            border: `1px solid ${PHILPZO_COLORS.borderWarm}`,
            borderRadius: '0.9rem',
            padding: '1.65rem',
            display: 'grid',
            gap: '1rem',
          }}
        >
          <div>
            <h1 style={{ margin: 0, fontSize: '1.3rem' }}>Create Customer Account</h1>
            <p style={{ margin: '0.25rem 0 0', fontSize: '0.84rem', color: 'var(--ink-muted)' }}>
              Join PHILPZO for 12-minute express delivery and multi-seller deals.
            </p>
          </div>
          <label style={{ display: 'grid', gap: '0.35rem', fontSize: '0.9rem' }}>
            <span>Full Name</span>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              disabled={loading}
              required
              style={{ padding: '0.6rem', borderRadius: '0.45rem', border: '1px solid var(--border-strong)' }}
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
              style={{ padding: '0.6rem', borderRadius: '0.45rem', border: '1px solid var(--border-strong)' }}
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
              style={{ padding: '0.6rem', borderRadius: '0.45rem', border: '1px solid var(--border-strong)' }}
            />
          </label>
          <Button type="submit" disabled={loading}>
            {loading ? 'Creating account...' : 'Create Account'}
          </Button>
          <div style={{ fontSize: '0.84rem', color: 'var(--ink-muted)' }}>
            Already registered?{' '}
            <Link href="/login" style={{ color: PHILPZO_COLORS.burgundy, fontWeight: 700 }}>
              Sign in here
            </Link>
          </div>
        </form>
      </div>
    </StorefrontChrome>
  );
}
