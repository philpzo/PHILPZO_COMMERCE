import { proxyVendorJson } from '../../../../../lib/bff-proxy';

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const body = await req.json().catch(() => ({}));
  return proxyVendorJson(`/vendor/applications/${encodeURIComponent(id)}`, 'PATCH', body);
}
