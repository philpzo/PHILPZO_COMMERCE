import { NextResponse } from 'next/server';

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000/api/v1';

export async function GET(_req: Request, context: { params: Promise<{ assetId: string }> }) {
  const { assetId } = await context.params;
  try {
    const res = await fetch(`${API_BASE}/catalog/media/${encodeURIComponent(assetId)}/content`, {
      cache: 'no-store',
    });
    if (!res.ok) {
      return new NextResponse('Not found', { status: res.status });
    }
    const contentType = res.headers.get('content-type') ?? 'image/png';
    const bytes = await res.arrayBuffer();
    return new NextResponse(bytes, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'public, max-age=300',
      },
    });
  } catch {
    return new NextResponse('Media service unavailable', { status: 503 });
  }
}
