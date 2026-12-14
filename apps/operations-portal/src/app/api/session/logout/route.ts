import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000/api/v1';

export async function POST() {
  const cookieStore = await cookies();
  const token = cookieStore.get('philpzo_operations_access')?.value;
  if (token) {
    await fetch(`${API_BASE}/auth/logout`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ allSessions: false }),
      cache: 'no-store',
    }).catch(() => undefined);
  }
  cookieStore.delete('philpzo_operations_access');
  return NextResponse.json({ data: { loggedOut: true } });
}