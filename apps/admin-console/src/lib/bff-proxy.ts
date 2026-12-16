import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';

export const ADMIN_API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000/api/v1';

export const ADMIN_NAV_LINKS = [
  { href: '/admin', label: 'Overview' },
  { href: '/admin/login', label: 'Admin Sign In' },
  { href: '/admin/mfa', label: 'MFA Verification' },
  { href: '/admin/catalog', label: 'Catalog Moderation' },
  { href: '/admin/vendors', label: 'Vendor KYC' },
  { href: '/admin/offers', label: 'Offer Moderation' },
  { href: '/admin/audit-logs', label: 'Audit Logs' },
];

export async function getAdminAccessToken(): Promise<string | null> {
  const cookieStore = await cookies();
  return cookieStore.get('philpzo_admin_access')?.value ?? null;
}

export async function proxyAdminPost(path: string, body: unknown): Promise<NextResponse> {
  const token = await getAdminAccessToken();
  if (!token) {
    return NextResponse.json(
      { error: { code: 'UNAUTHENTICATED', message: 'Admin authentication required' } },
      { status: 401 },
    );
  }

  try {
    const apiRes = await fetch(`${ADMIN_API_BASE}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
      cache: 'no-store',
    });
    const json = await apiRes.json().catch(() => ({}));
    return NextResponse.json(json, { status: apiRes.status });
  } catch {
    return NextResponse.json(
      { error: { code: 'API_UNREACHABLE', message: 'Admin moderation service unavailable' } },
      { status: 503 },
    );
  }
}

export async function proxyAdminStream(path: string): Promise<Response> {
  const token = await getAdminAccessToken();
  if (!token) {
    return NextResponse.json(
      { error: { code: 'UNAUTHENTICATED', message: 'Admin authentication required' } },
      { status: 401 },
    );
  }

  try {
    const apiRes = await fetch(`${ADMIN_API_BASE}${path}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
    if (!apiRes.ok) {
      const json = await apiRes.json().catch(() => ({}));
      return NextResponse.json(json, { status: apiRes.status });
    }
    const buf = await apiRes.arrayBuffer();
    return new NextResponse(buf, {
      status: 200,
      headers: {
        'Content-Type': apiRes.headers.get('content-type') ?? 'application/octet-stream',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store',
      },
    });
  } catch {
    return NextResponse.json(
      { error: { code: 'API_UNREACHABLE', message: 'Admin KYC service unavailable' } },
      { status: 503 },
    );
  }
}
