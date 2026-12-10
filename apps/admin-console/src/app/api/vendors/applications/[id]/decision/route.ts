import { proxyAdminPost } from '../../../../../../lib/bff-proxy';

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const body = await req.json().catch(() => ({}));
  return proxyAdminPost(`/admin/vendors/applications/${encodeURIComponent(id)}/decision`, body);
}
