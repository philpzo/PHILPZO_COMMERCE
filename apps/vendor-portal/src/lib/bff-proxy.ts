import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';

export const VENDOR_API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000/api/v1';

export const VENDOR_NAV_LINKS = [
  { href: '/vendor', label: 'Overview' },
  { href: '/vendor/workspace', label: 'Dashboard' },
  { href: '/vendor/application', label: 'Application & KYC' },
  { href: '/vendor/staff', label: 'Staff' },
  { href: '/vendor/offers', label: 'Offers' },
  { href: '/vendor/login', label: 'Sign In' },
];

export async function getVendorAccessToken(): Promise<string | null> {
  const cookieStore = await cookies();
  return cookieStore.get('philpzo_vendor_access')?.value ?? null;
}

export async function proxyVendorJson(
  path: string,
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
  body?: unknown,
): Promise<NextResponse> {
  const token = await getVendorAccessToken();
  if (!token) {
    return NextResponse.json(
      { error: { code: 'UNAUTHENTICATED', message: 'Vendor authentication required' } },
      { status: 401 },
    );
  }

  try {
    const apiRes = await fetch(`${VENDOR_API_BASE}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      cache: 'no-store',
    });
    const json = await apiRes.json().catch(() => ({}));
    return NextResponse.json(json, { status: apiRes.status });
  } catch {
    return NextResponse.json(
      { error: { code: 'API_UNREACHABLE', message: 'Vendor service unavailable' } },
      { status: 503 },
    );
  }
}

export async function proxyVendorStream(path: string): Promise<Response> {
  const token = await getVendorAccessToken();
  if (!token) {
    return NextResponse.json(
      { error: { code: 'UNAUTHENTICATED', message: 'Vendor authentication required' } },
      { status: 401 },
    );
  }

  try {
    const apiRes = await fetch(`${VENDOR_API_BASE}${path}`, {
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
      { error: { code: 'API_UNREACHABLE', message: 'Vendor service unavailable' } },
      { status: 503 },
    );
  }
}
