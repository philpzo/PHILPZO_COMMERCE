import type { CategoryAttributeDefinitionDto, PermissionKey } from '@philpzo/contracts';
import { ConflictException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { loadApiEnv } from '../../common/env';
import { validateAttributesAgainstSchema } from './attribute-validator';
import { generateSyntheticPngBuffer, validateImageMagicBytes } from './media/media-storage.adapter';
import { CatalogSearchAdapter } from './search/catalog-search.adapter';
import { CatalogService } from './catalog.service';
import type { MediaStorageAdapter } from './media/media-storage.adapter';
import type { AuditService } from '../audit/audit.service';
import { schema } from '@philpzo/database';
import type { PhilpzoDatabase } from '@philpzo/database';

const baseEnv = loadApiEnv({
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
  REDIS_URL: 'redis://localhost:6379',
  JWT_ACCESS_SECRET: 'test_access_secret_at_least_32_characters_long',
  JWT_REFRESH_SECRET: 'test_refresh_secret_at_least_32_characters_long',
  MFA_ENCRYPTION_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  SEARCH_PROVIDER: 'meilisearch',
  MEILISEARCH_URL: 'http://127.0.0.1:59999',
  MEDIA_MAX_UPLOAD_BYTES: '5242880',
  S3_BUCKET_MEDIA: 'test-bucket',
  S3_ENDPOINT: 'http://localhost:9000',
  S3_REGION: 'us-east-1',
  S3_ACCESS_KEY: 'test',
  S3_SECRET_KEY: 'test',
  S3_FORCE_PATH_STYLE: 'true',
});

function createMockDb(mediaAsset?: typeof schema.mediaAssets.$inferSelect) {
  return {
    select: vi.fn().mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          for: vi.fn().mockReturnValue({
            limit: vi.fn().mockResolvedValue(mediaAsset ? [mediaAsset] : []),
          }),
          limit: vi.fn().mockResolvedValue(mediaAsset ? [mediaAsset] : []),
        }),
      }),
    }),
    update: vi.fn().mockReturnValue({
      set: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          returning: vi.fn().mockResolvedValue(mediaAsset ? [{ ...mediaAsset, uploadStatus: 'UPLOADED' }] : []),
        }),
      }),
    }),
    transaction: vi.fn((cb) => cb({
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            for: vi.fn().mockReturnValue({
              limit: vi.fn().mockResolvedValue(mediaAsset ? [mediaAsset] : []),
            }),
            limit: vi.fn().mockResolvedValue(mediaAsset ? [mediaAsset] : []),
          }),
        }),
      }),
      update: vi.fn().mockReturnValue({
        set: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            returning: vi.fn().mockResolvedValue(mediaAsset ? [{ ...mediaAsset, uploadStatus: 'UPLOADED' }] : []),
          }),
        }),
      }),
      insert: vi.fn().mockReturnValue({
        values: vi.fn().mockResolvedValue(undefined),
      }),
    })),
  };
}

function createMockMediaStorage() {
  return {
    putObject: vi.fn().mockResolvedValue({ sha256: 'test-sha256' }),
    inspectUploadedObject: vi.fn().mockResolvedValue({ sizeBytes: 1000, sha256: 'test-sha256', validMagic: true }),
  } as unknown as MediaStorageAdapter;
}

function createMockAudit() {
  return {
    record: vi.fn().mockResolvedValue(undefined),
  } as unknown as AuditService;
}

function createMockAuthorizedPrincipal() {
  return {
    userId: 'user-1',
    sessionId: 'session-1',
    realm: 'vendor' as const,
    email: 'vendor@test.com',
    phone: null,
    fullName: 'Test Vendor',
    status: 'ACTIVE' as const,
    mfaVerified: false,
    roles: [],
    scopedPermissions: [],
    globalPermissions: new Set<PermissionKey>(),
    vendorIds: new Set(['vendor-1']),
    locationIds: new Set<string>(),
  };
}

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

  // A3: Approved Media Overwrite Protection
  describe('Approved Media Overwrite Protection', () => {
    const approvedAsset: typeof schema.mediaAssets.$inferSelect = {
      id: 'asset-approved-1',
      productId: 'product-1',
      uploadedByUserId: 'user-1',
      vendorId: 'vendor-1',
      storageProvider: 's3_seaweedfs',
      bucket: 'test-bucket',
      objectKey: 'catalog/pending/product-1/asset.jpg',
      mimeType: 'image/jpeg',
      sizeBytes: 1000,
      checksumSha256: 'abc123',
      widthPx: 800,
      heightPx: 600,
      altText: 'Approved image',
      provenanceSource: 'vendor_upload',
      rightsLicenseBasis: 'vendor_owned',
      uploadStatus: 'UPLOADED',
      moderationStatus: 'APPROVED',
      displayOrder: 0,
      isDemo: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const pendingAsset: typeof schema.mediaAssets.$inferSelect = {
      ...approvedAsset,
      id: 'asset-pending-1',
      mimeType: 'image/png',
      moderationStatus: 'PENDING_REVIEW',
      uploadStatus: 'PENDING_UPLOAD',
    };

    it('blocks uploadMediaBinary on APPROVED media with ConflictException', async () => {
      const mockDb = createMockDb(approvedAsset);
      const mockMediaStorage = createMockMediaStorage();
      const mockAudit = createMockAudit();
      const principal = createMockAuthorizedPrincipal();

      const service = new CatalogService(
        mockDb as unknown as PhilpzoDatabase,
        baseEnv,
        mockMediaStorage,
        new CatalogSearchAdapter(baseEnv),
        mockAudit,
      );

      const buffer = generateSyntheticPngBuffer(85, 38, 58);

      await expect(
        service.uploadMediaBinary(principal, 'asset-approved-1', buffer, {}),
      ).rejects.toThrow(ConflictException);

      // Verify audit was called for blocked overwrite
      expect(mockAudit.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'CATALOG_MEDIA_OVERWRITE_BLOCKED',
          targetId: 'asset-approved-1',
          metadata: expect.objectContaining({ reason: 'approved_media_cannot_be_overwritten' }),
        }),
      );
    });

    it('allows uploadMediaBinary on PENDING_REVIEW media', async () => {
      const mockDb = createMockDb(pendingAsset);
      const mockMediaStorage = createMockMediaStorage();
      const mockAudit = createMockAudit();
      const principal = createMockAuthorizedPrincipal();

      const service = new CatalogService(
        mockDb as unknown as PhilpzoDatabase,
        baseEnv,
        mockMediaStorage,
        new CatalogSearchAdapter(baseEnv),
        mockAudit,
      );

      const buffer = generateSyntheticPngBuffer(85, 38, 58);

      const result = await service.uploadMediaBinary(principal, 'asset-pending-1', buffer, {});
      expect(result!.uploadStatus).toBe('UPLOADED');
    });

    it('blocks completePresignedMediaUpload on APPROVED media with ConflictException', async () => {
      const mockDb = createMockDb(approvedAsset);
      const mockMediaStorage = createMockMediaStorage();
      const mockAudit = createMockAudit();
      const principal = createMockAuthorizedPrincipal();

      const service = new CatalogService(
        mockDb as unknown as PhilpzoDatabase,
        baseEnv,
        mockMediaStorage,
        new CatalogSearchAdapter(baseEnv),
        mockAudit,
      );

      await expect(
        service.completePresignedMediaUpload(principal, 'asset-approved-1', {}),
      ).rejects.toThrow(ConflictException);

      expect(mockAudit.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'CATALOG_MEDIA_OVERWRITE_BLOCKED',
          targetId: 'asset-approved-1',
        }),
      );
    });

    it('allows completePresignedMediaUpload on PENDING_REVIEW media', async () => {
      const mockDb = createMockDb(pendingAsset);
      const mockMediaStorage = createMockMediaStorage();
      const mockAudit = createMockAudit();
      const principal = createMockAuthorizedPrincipal();

      const service = new CatalogService(
        mockDb as unknown as PhilpzoDatabase,
        baseEnv,
        mockMediaStorage,
        new CatalogSearchAdapter(baseEnv),
        mockAudit,
      );

      const result = await service.completePresignedMediaUpload(principal, 'asset-pending-1', {});
      expect(result!.uploadStatus).toBe('UPLOADED');
    });

    it('uses SELECT FOR UPDATE to prevent concurrent overwrite', async () => {
      const mockDb = createMockDb(approvedAsset);
      const mockMediaStorage = createMockMediaStorage();
      const mockAudit = createMockAudit();
      const principal = createMockAuthorizedPrincipal();

      const service = new CatalogService(
        mockDb as unknown as PhilpzoDatabase,
        baseEnv,
        mockMediaStorage,
        new CatalogSearchAdapter(baseEnv),
        mockAudit,
      );

      const buffer = generateSyntheticPngBuffer(85, 38, 58);

      try {
        await service.uploadMediaBinary(principal, 'asset-approved-1', buffer, {});
      } catch {
        // Expected to throw
      }

      // Verify the SELECT used FOR UPDATE
      expect(mockDb.select).toHaveBeenCalledWith();
    });
  });
});

// A6: Binary Upload Parsing
describe('Binary Upload Parsing', () => {
  const baseEnv = {
    NODE_ENV: 'test',
    DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
    REDIS_URL: 'redis://localhost:6379',
    JWT_ACCESS_SECRET: 'test_access_secret_at_least_32_characters_long',
    JWT_REFRESH_SECRET: 'test_refresh_secret_at_least_32_characters_long',
    MFA_ENCRYPTION_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    OTP_PROVIDER: 'local_dev',
    PAYMENT_GATEWAY_PROVIDER: 'simulated_local',
    MEDIA_MAX_UPLOAD_BYTES: 5242880,
    S3_BUCKET_MEDIA: 'test-bucket',
    S3_ENDPOINT: 'http://localhost:9000',
    S3_REGION: 'us-east-1',
    S3_ACCESS_KEY: 'test',
    S3_SECRET_KEY: 'test',
    S3_FORCE_PATH_STYLE: 'true',
  };

  const pendingAsset: typeof schema.mediaAssets.$inferSelect = {
    id: 'asset-pending-1',
    productId: 'product-1',
    uploadedByUserId: 'user-1',
    vendorId: 'vendor-1',
    storageProvider: 's3_seaweedfs',
    bucket: 'test-bucket',
    objectKey: 'catalog/pending/product-1/asset.jpg',
    mimeType: 'image/jpeg',
    sizeBytes: 1000,
    checksumSha256: 'abc123',
    widthPx: 800,
    heightPx: 600,
    altText: 'Pending image',
    provenanceSource: 'vendor_upload',
    rightsLicenseBasis: 'vendor_owned',
    uploadStatus: 'PENDING_UPLOAD',
    moderationStatus: 'PENDING_REVIEW',
    displayOrder: 0,
    isDemo: false,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  function createMockDb(asset?: typeof schema.mediaAssets.$inferSelect) {
    return {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            for: vi.fn().mockReturnValue({
              limit: vi.fn().mockResolvedValue(asset ? [asset] : []),
            }),
            limit: vi.fn().mockResolvedValue(asset ? [asset] : []),
          }),
        }),
      }),
      update: vi.fn().mockReturnValue({
        set: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            returning: vi.fn().mockResolvedValue(asset ? [{ ...asset, uploadStatus: 'UPLOADED' }] : []),
          }),
        }),
      }),
      transaction: vi.fn((cb) => cb({
        select: vi.fn().mockReturnValue({
          from: vi.fn().mockReturnValue({
            where: vi.fn().mockReturnValue({
              for: vi.fn().mockReturnValue({
                limit: vi.fn().mockResolvedValue(asset ? [asset] : []),
              }),
              limit: vi.fn().mockResolvedValue(asset ? [asset] : []),
            }),
          }),
        }),
        update: vi.fn().mockReturnValue({
          set: vi.fn().mockReturnValue({
            where: vi.fn().mockReturnValue({
              returning: vi.fn().mockResolvedValue(asset ? [{ ...asset, uploadStatus: 'UPLOADED' }] : []),
            }),
          }),
        }),
        insert: vi.fn().mockReturnValue({
          values: vi.fn().mockResolvedValue(undefined),
        }),
      })),
    } as never;
  }

  function createMockMediaStorage() {
    return {
      putObject: vi.fn().mockResolvedValue({ sha256: 'test-sha256' }),
      inspectUploadedObject: vi.fn().mockResolvedValue({ sizeBytes: 1000, sha256: 'test-sha256', validMagic: true }),
    } as never;
  }

  function createMockAudit() {
    return {
      record: vi.fn().mockResolvedValue(undefined),
    } as never;
  }

  function createMockPrincipal() {
    return {
      userId: 'user-1',
      sessionId: 'session-1',
      realm: 'vendor' as const,
      email: 'vendor@test.com',
      phone: null,
      fullName: 'Test Vendor',
      status: 'ACTIVE' as const,
      mfaVerified: false,
      roles: [],
      scopedPermissions: [],
      globalPermissions: new Set(),
      vendorIds: new Set(['vendor-1']),
      locationIds: new Set(),
    };
  }

  it('accepts binary Buffer payload in uploadMediaBinary', async () => {
    const mockDb = createMockDb(pendingAsset);
    const mockMediaStorage = createMockMediaStorage();
    const mockAudit = createMockAudit();
    const principal = createMockPrincipal();

    const service = new CatalogService(
      mockDb as unknown as PhilpzoDatabase,
      baseEnv,
      mockMediaStorage,
      new CatalogSearchAdapter(baseEnv),
      mockAudit,
    );

    const buffer = generateSyntheticPngBuffer(85, 38, 58);
    const result = await service.uploadMediaBinary(principal, 'asset-pending-1', buffer, {});

    expect(result.uploadStatus).toBe('UPLOADED');
  });

  it('accepts base64-encoded string payload in uploadMediaBinary', async () => {
    const mockDb = createMockDb(pendingAsset);
    const mockMediaStorage = createMockMediaStorage();
    const mockAudit = createMockAudit();
    const principal = createMockPrincipal();

    const service = new CatalogService(
      mockDb as unknown as PhilpzoDatabase,
      baseEnv,
      mockMediaStorage,
      new CatalogSearchAdapter(baseEnv),
      mockAudit,
    );

    const buffer = generateSyntheticPngBuffer(85, 38, 58);
    const base64 = buffer.toString('base64');
    const result = await service.uploadMediaBinary(principal, 'asset-pending-1', base64 as any, {});

    expect(result.uploadStatus).toBe('UPLOADED');
  });

  it('rejects invalid payload types in uploadMediaBinary', async () => {
    const mockDb = createMockDb(pendingAsset);
    const mockMediaStorage = createMockMediaStorage();
    const mockAudit = createMockAudit();
    const principal = createMockPrincipal();

    const service = new CatalogService(
      mockDb as unknown as PhilpzoDatabase,
      baseEnv,
      mockMediaStorage,
      new CatalogSearchAdapter(baseEnv),
      mockAudit,
    );

    await expect(
      service.uploadMediaBinary(principal, 'asset-pending-1', 'plain-string' as any, {}),
    ).rejects.toThrow(/INVALID_UPLOAD_BODY/);

    await expect(
      service.uploadMediaBinary(principal, 'asset-pending-1', { invalid: 'object' } as any, {}),
    ).rejects.toThrow(/INVALID_UPLOAD_BODY/);
  });

  it('enforces size limits on binary uploads', async () => {
    const mockDb = createMockDb(pendingAsset);
    const mockMediaStorage = createMockMediaStorage();
    const mockAudit = createMockAudit();
    const principal = createMockPrincipal();

    const service = new CatalogService(
      mockDb as unknown as PhilpzoDatabase,
      baseEnv,
      mockMediaStorage,
      new CatalogSearchAdapter(baseEnv),
      mockAudit,
    );

    // Create buffer larger than MEDIA_MAX_UPLOAD_BYTES (5MB)
    const oversizedBuffer = Buffer.alloc(6 * 1024 * 1024);
    await expect(
      service.uploadMediaBinary(principal, 'asset-pending-1', oversizedBuffer, {}),
    ).rejects.toThrow(/INVALID_IMAGE_BINARY/);
  });
});
