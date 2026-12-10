import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000/api/v1';

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  const cookieStore = await cookies();
  const token = cookieStore.get('philpzo_admin_access')?.value;
  if (!token) {
    return NextResponse.json(
      { error: { code: 'UNAUTHENTICATED', message: 'Admin authentication required' } },
      { status: 401 },
    );
  }

  const { id } = await context.params;
  const body = await req.json().catch(() => ({}));

  try {
    const apiRes = await fetch(`${API_BASE}/admin/catalog/${encodeURIComponent(id)}/decision`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
      cache: 'no-store',
    });
    const json = await apiRes.json();
    return NextResponse.json(json, { status: apiRes.status });
  } catch {
    return NextResponse.json(
      { error: { code: 'API_UNREACHABLE', message: 'Moderation service unavailable' } },
      { status: 503 },
    );
  }
}
