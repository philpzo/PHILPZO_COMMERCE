'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@philpzo/ui-web';

export function SignOutButton() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  async function handleSignOut() {
    setLoading(true);
    try {
      await fetch('/operations/api/session/logout', { method: 'POST' });
    } finally {
      router.push('/login');
      router.refresh();
    }
  }

  return (
    <Button type="button" variant="secondary" disabled={loading} onClick={handleSignOut}>
      {loading ? 'Signing out...' : 'Sign Out'}
    </Button>
  );
}