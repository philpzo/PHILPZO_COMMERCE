import type { CategoryAttributeDefinitionDto } from '@philpzo/contracts';
import { describe, expect, it } from 'vitest';
import { loadApiEnv } from '../../common/env';
import { validateAttributesAgainstSchema } from './attribute-validator';
import { generateSyntheticPngBuffer, validateImageMagicBytes } from './media/media-storage.adapter';
import { CatalogSearchAdapter } from './search/catalog-search.adapter';

const baseEnv = loadApiEnv({
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
  REDIS_URL: 'redis://localhost:6379',
  JWT_ACCESS_SECRET: 'test_access_secret_at_least_32_characters_long',
  JWT_REFRESH_SECRET: 'test_refresh_secret_at_least_32_characters_long',
  MFA_ENCRYPTION_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  SEARCH_PROVIDER: 'meilisearch',
  MEILISEARCH_URL: 'http://127.0.0.1:59999',
});

describe('Phase 3 Catalog Unit Tests', () => {
  it('validates category-specific product and variant attributes strictly', () => {
    const fashionSchema: CategoryAttributeDefinitionDto[] = [
      { key: 'material', label: 'Material', type: 'string', required: true, level: 'product' },
      {
        key: 'fit',
        label: 'Fit',
        type: 'enum',
        required: true,
        level: 'product',
        enumValues: ['Regular', 'Slim'],
      },
      {
        key: 'size',
        label: 'Size',
        type: 'enum',
        required: true,
        level: 'variant',
        enumValues: ['S', 'M', 'L'],
      },
      { key: 'colour', label: 'Colour', type: 'string', required: true, level: 'variant' },
    ];

    const valid = validateAttributesAgainstSchema(
      fashionSchema,
      { material: 'Cotton', fit: 'Regular' },
      [{ sku: 'SKU-1', attributes: { size: 'M', colour: 'Burgundy' } }],
    );
    expect(valid.valid).toBe(true);

    const invalid = validateAttributesAgainstSchema(
      fashionSchema,
      { material: '', fit: 'Oversized' },
      [{ sku: 'SKU-1', attributes: { size: 'XXL' } }],
    );
    expect(invalid.valid).toBe(false);
    expect(invalid.errors.length).toBe(4);
  });

  it('validates image magic bytes and rejects spoofed non-image payloads', () => {
    const realPng = generateSyntheticPngBuffer(85, 38, 58);
    expect(validateImageMagicBytes(realPng, 'image/png')).toBe(true);
    expect(validateImageMagicBytes(realPng, 'image/jpeg')).toBe(false);

    const fakePng = Buffer.from('<svg><script>alert(1)</script></svg>', 'utf8');
    expect(validateImageMagicBytes(fakePng, 'image/png')).toBe(false);
    expect(
      validateImageMagicBytes(
        Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]),
        'image/jpeg',
      ),
    ).toBe(true);
  });

  it('falls back cleanly to postgres_fallback when Meilisearch is unreachable', async () => {
    const adapter = new CatalogSearchAdapter(baseEnv);
    const searchRes = await adapter.searchPublicIds({ q: 'phone', limit: 10 });
    expect(searchRes.backend).toBe('postgres_fallback');
    expect(searchRes.hitIds).toBeNull();
  });
});
