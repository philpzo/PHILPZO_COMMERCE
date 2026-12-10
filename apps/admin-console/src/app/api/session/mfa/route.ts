import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000/api/v1';

export async function POST(req: Request) {
  const cookieStore = await cookies();
  const token = cookieStore.get('philpzo_admin_access')?.value;
  if (!token) {
    return NextResponse.json(
      { error: { code: 'UNAUTHENTICATED', message: 'Admin login required before MFA' } },
      { status: 401 },
    );
  }

  const body = await req.json().catch(() => ({}));
  const action = body.action === 'enrol' ? 'enrol' : 'verify';

  try {
    const apiRes = await fetch(`${API_BASE}/admin/mfa/${action}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: action === 'verify' ? JSON.stringify({ code: body.code }) : undefined,
      cache: 'no-store',
    });
    const json = await apiRes.json();
    if (!apiRes.ok) {
      return NextResponse.json(json, { status: apiRes.status });
    }

    if (action === 'verify' && json.data?.accessToken) {
      cookieStore.set('philpzo_admin_access', json.data.accessToken, {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        path: '/',
        maxAge: json.data.expiresInSeconds ?? 900,
      });
    }

    return NextResponse.json(json);
  } catch {
    return NextResponse.json(
      { error: { code: 'API_UNREACHABLE', message: 'Admin MFA service unavailable' } },
      { status: 503 },
    );
  }
}
