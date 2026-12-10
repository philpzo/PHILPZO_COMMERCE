import { NextResponse } from 'next/server';
import { VENDOR_API_BASE } from '../../../../lib/bff-proxy';

export async function GET(req: Request) {
  const url = new URL(req.url);
  const q = url.searchParams.get('q') ?? '';
  const slug = url.searchParams.get('slug');

  try {
    if (slug) {
      const res = await fetch(`${VENDOR_API_BASE}/products/${encodeURIComponent(slug)}`, {
        cache: 'no-store',
      });
      const json = await res.json().catch(() => ({}));
      return NextResponse.json(json, { status: res.status });
    }
    const res = await fetch(
      `${VENDOR_API_BASE}/products?limit=12${q ? `&q=${encodeURIComponent(q)}` : ''}`,
      { cache: 'no-store' },
    );
    const json = await res.json().catch(() => ({}));
    return NextResponse.json(json, { status: res.status });
  } catch {
    return NextResponse.json(
      { error: { code: 'API_UNREACHABLE', message: 'Catalog search service unavailable' } },
      { status: 503 },
    );
  }
}
