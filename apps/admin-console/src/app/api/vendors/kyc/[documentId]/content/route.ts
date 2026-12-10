import { proxyAdminStream } from '../../../../../../lib/bff-proxy';

export async function GET(_req: Request, context: { params: Promise<{ documentId: string }> }) {
  const { documentId } = await context.params;
  return proxyAdminStream(`/admin/vendors/kyc/${encodeURIComponent(documentId)}/content`);
}
