import { proxyVendorJson } from '../../../../../../lib/bff-proxy';

export async function POST(_req: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return proxyVendorJson(`/vendor/applications/${encodeURIComponent(id)}/submit`, 'POST', {});
}
