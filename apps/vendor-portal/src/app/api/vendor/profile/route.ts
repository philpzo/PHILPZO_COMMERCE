import { proxyVendorJson } from '../../../../lib/bff-proxy';

export async function PATCH(req: Request) {
  const body = await req.json().catch(() => ({}));
  return proxyVendorJson('/vendor/profile', 'PATCH', body);
}
