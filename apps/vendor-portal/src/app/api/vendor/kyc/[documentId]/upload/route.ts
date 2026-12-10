import { proxyVendorJson } from '../../../../../../lib/bff-proxy';

export async function PUT(req: Request, context: { params: Promise<{ documentId: string }> }) {
  const { documentId } = await context.params;
  const contentType = req.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    const body = await req.json().catch(() => ({}));
    return proxyVendorJson(
      `/vendor/applications/kyc/${encodeURIComponent(documentId)}/upload`,
      'PUT',
      body,
    );
  }

  const arrBuf = await req.arrayBuffer();
  const base64 = Buffer.from(arrBuf).toString('base64');
  return proxyVendorJson(
    `/vendor/applications/kyc/${encodeURIComponent(documentId)}/upload`,
    'PUT',
    { base64 },
  );
}
