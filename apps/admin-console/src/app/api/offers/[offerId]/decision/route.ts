import { proxyAdminPost } from '../../../../../lib/bff-proxy';

export async function POST(req: Request, context: { params: Promise<{ offerId: string }> }) {
  const { offerId } = await context.params;
  const body = await req.json().catch(() => ({}));
  return proxyAdminPost(`/admin/vendors/offers/${encodeURIComponent(offerId)}/decision`, body);
}
