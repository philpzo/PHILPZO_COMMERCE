import 'reflect-metadata';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createConfiguredApp } from './app.factory';

async function exportOpenApi(): Promise<void> {
  // Set deterministic safe placeholders if exporting OpenAPI in build/CI without live DB connections
  process.env.DATABASE_URL ??= 'postgresql://placeholder:placeholder@localhost:5432/placeholder';
  process.env.JWT_ACCESS_SECRET ??= 'openapi_export_placeholder_access_secret_32_chars';
  process.env.JWT_REFRESH_SECRET ??= 'openapi_export_placeholder_refresh_secret_32_chars';
  process.env.MFA_ENCRYPTION_KEY ??=
    '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

  const { app, openApiDocument } = await createConfiguredApp();
  const outDir = resolve(__dirname, '../../../docs/api');
  mkdirSync(outDir, { recursive: true });
  writeFileSync(resolve(outDir, 'openapi.json'), JSON.stringify(openApiDocument, null, 2) + '\n');
  await app.close();
}

exportOpenApi().catch((err) => {
  console.error('OpenAPI export failed:', err);
  process.exit(1);
});
