import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000/api/v1';

export async function GET(_req: Request, context: { params: Promise<{ assetId: string }> }) {
  const cookieStore = await cookies();
  const token = cookieStore.get('philpzo_admin_access')?.value;
  if (!token) {
    return new NextResponse('Unauthorized', { status: 401 });
  }

  const { assetId } = await context.params;
  try {
    const apiRes = await fetch(
      `${API_BASE}/admin/catalog/media/${encodeURIComponent(assetId)}/content`,
      {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      },
    );
    if (!apiRes.ok) {
      return new NextResponse('Not found', { status: apiRes.status });
    }
    const contentType = apiRes.headers.get('content-type') ?? 'image/png';
    const bytes = await apiRes.arrayBuffer();
    return new NextResponse(bytes, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return new NextResponse('Media service unavailable', { status: 503 });
  }
}
