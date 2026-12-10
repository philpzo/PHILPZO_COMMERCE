import { proxyVendorJson } from '../../../../../lib/bff-proxy';

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const body = await req.json().catch(() => ({}));
  return proxyVendorJson(`/vendor/memberships/${encodeURIComponent(id)}`, 'PATCH', body);
}

export async function DELETE(_req: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return proxyVendorJson(`/vendor/memberships/${encodeURIComponent(id)}`, 'DELETE');
}
