import { proxyVendorStream } from '../../../../../../lib/bff-proxy';

export async function GET(_req: Request, context: { params: Promise<{ documentId: string }> }) {
  const { documentId } = await context.params;
  return proxyVendorStream(`/vendor/applications/kyc/${encodeURIComponent(documentId)}/content`);
}
