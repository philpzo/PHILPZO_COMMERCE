import { proxyVendorJson } from '../../../../../../../lib/bff-proxy';

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const body = await req.json().catch(() => ({}));
  return proxyVendorJson(
    `/vendor/applications/${encodeURIComponent(id)}/kyc/presign`,
    'POST',
    body,
  );
}
