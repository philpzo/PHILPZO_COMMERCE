'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Button, StatePanel } from '@philpzo/ui-web';
import { PHILPZO_COLORS } from '@philpzo/design-tokens';
import { StorefrontChrome } from '../../components/StorefrontChrome';

export default function CustomerLoginPage() {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!identifier.trim() || !password) {
      setError('Email/phone and password are required.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/session/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier, password }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message ?? 'Sign in failed.');
        return;
      }
      setSuccess(true);
      window.location.href = '/account';
    } catch {
      setError('Unable to reach authentication service.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <StorefrontChrome>
      <div style={{ maxWidth: '460px', margin: '1rem auto', display: 'grid', gap: '1rem' }}>
        {error ? <StatePanel state="error" title="Sign In Error" description={error} /> : null}
        {success ? (
          <StatePanel
            state="success"
            title="Signed In"
            description="Redirecting to your account..."
          />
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
            <h1 style={{ margin: 0, fontSize: '1.3rem' }}>Customer Sign In</h1>
            <p style={{ margin: '0.25rem 0 0', fontSize: '0.84rem', color: 'var(--ink-muted)' }}>
              Sign in for 12-minute express groceries and marketplace orders.
            </p>
          </div>
          <label style={{ display: 'grid', gap: '0.35rem', fontSize: '0.9rem' }}>
            <span>Email or Phone</span>
            <input
              type="text"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              disabled={loading}
              required
              style={{ padding: '0.6rem', borderRadius: '0.45rem', border: '1px solid var(--border-strong)' }}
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
              style={{ padding: '0.6rem', borderRadius: '0.45rem', border: '1px solid var(--border-strong)' }}
            />
          </label>
          <Button type="submit" disabled={loading}>
            {loading ? 'Signing in...' : 'Sign In'}
          </Button>
          <div style={{ fontSize: '0.84rem', color: 'var(--ink-muted)' }}>
            New to PHILPZO?{' '}
            <Link href="/register" style={{ color: PHILPZO_COLORS.burgundy, fontWeight: 700 }}>
              Create an account
            </Link>
          </div>
        </form>
      </div>
    </StorefrontChrome>
  );
}
