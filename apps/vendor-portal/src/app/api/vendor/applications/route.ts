import { proxyVendorJson } from '../../../../lib/bff-proxy';

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  return proxyVendorJson('/vendor/applications', 'POST', body);
}
