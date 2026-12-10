import { proxyAdminPost } from '../../../../../lib/bff-proxy';

export async function POST(req: Request, context: { params: Promise<{ vendorId: string }> }) {
  const { vendorId } = await context.params;
  const body = await req.json().catch(() => ({}));
  return proxyAdminPost(`/admin/vendors/${encodeURIComponent(vendorId)}/reactivate`, body);
}
