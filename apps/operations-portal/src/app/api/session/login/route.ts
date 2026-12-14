import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000/api/v1';

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: { code: 'INVALID_JSON', message: 'Request body must be valid JSON' } },
      { status: 400 },
    );
  }

  try {
    const apiRes = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...(body as Record<string, unknown>), realm: 'operations' }),
      cache: 'no-store',
    });

    const json = await apiRes.json();

    if (!apiRes.ok) {
      // Preserve the API's error code and status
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
  } catch (err) {
    // Network or unexpected error
    const isNetworkError = err instanceof TypeError && err.message.includes('fetch');
    return NextResponse.json(
      {
        error: {
          code: isNetworkError ? 'API_UNREACHABLE' : 'INTERNAL_ERROR',
          message: isNetworkError
            ? 'Operations authentication service unavailable'
            : 'An unexpected error occurred during authentication',
        },
      },
      { status: isNetworkError ? 503 : 500 },
    );
  }
}
