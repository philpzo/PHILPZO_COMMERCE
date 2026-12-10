import { proxyAdminPost } from '../../../../../../lib/bff-proxy';

export async function POST(req: Request, context: { params: Promise<{ documentId: string }> }) {
  const { documentId } = await context.params;
  const body = await req.json().catch(() => ({}));
  return proxyAdminPost(`/admin/vendors/kyc/${encodeURIComponent(documentId)}/decision`, body);
}
