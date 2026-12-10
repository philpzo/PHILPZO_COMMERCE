import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000/api/v1';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const apiRes = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...body, realm: 'operations' }),
      cache: 'no-store',
    });
    const json = await apiRes.json();
    if (!apiRes.ok) {
      return NextResponse.json(json, { status: apiRes.status });
    }

    const cookieStore = await cookies();
    cookieStore.set('philpzo_ops_access', json.data.accessToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: json.data.expiresInSeconds ?? 900,
    });

    return NextResponse.json({ data: { user: json.data.user }, meta: json.meta });
  } catch {
    return NextResponse.json(
      {
        error: {
          code: 'API_UNREACHABLE',
          message: 'Operations authentication service unavailable',
        },
      },
      { status: 503 },
    );
  }
}
