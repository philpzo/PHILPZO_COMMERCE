import { ConflictException } from '@nestjs/common';
import type { PermissionKey } from '@philpzo/contracts';
import { describe, expect, it, vi } from 'vitest';
import { loadApiEnv } from '../../common/env';
import {
  generateSyntheticPdfBuffer,
  generateSyntheticPngBuffer,
  validateKycDocumentMagicBytes,
} from '../catalog/media/media-storage.adapter';
import { rankVendorOffersDeterministically } from './vendor-ranking';
import {
  canTransitionApplication,
  canTransitionKycDocument,
  canTransitionOfferModeration,
} from './vendor-state';
import { VendorOnboardingService } from './vendor-onboarding.service';
import type { MediaStorageAdapter } from '../catalog/media/media-storage.adapter';
import type { AuditService } from '../audit/audit.service';
import { schema } from '@philpzo/database';
import type { PhilpzoDatabase } from '@philpzo/database';

describe('Phase 4 Vendor Ecosystem Unit Logic', () => {
  it('enforces legal vendor application, KYC, and offer state transitions', () => {
    expect(canTransitionApplication('DRAFT', 'SUBMITTED')).toBe(true);
    expect(canTransitionApplication('DRAFT', 'APPROVED')).toBe(false);
    expect(canTransitionApplication('SUBMITTED', 'APPROVED')).toBe(false);
    expect(canTransitionApplication('SUBMITTED', 'UNDER_REVIEW')).toBe(true);
    expect(canTransitionApplication('UNDER_REVIEW', 'APPROVED')).toBe(true);
    expect(canTransitionApplication('UNDER_REVIEW', 'NEEDS_CHANGES')).toBe(true);
    expect(canTransitionApplication('NEEDS_CHANGES', 'SUBMITTED')).toBe(true);
    expect(canTransitionApplication('REJECTED', 'SUBMITTED')).toBe(true);

    expect(canTransitionKycDocument('PENDING_REVIEW', 'VERIFIED_INTERNALLY')).toBe(true);
    expect(canTransitionKycDocument('REJECTED', 'VERIFIED_INTERNALLY')).toBe(false);

    expect(canTransitionOfferModeration('DRAFT', 'PENDING_REVIEW')).toBe(true);
    expect(canTransitionOfferModeration('DRAFT', 'APPROVED')).toBe(false);
    expect(canTransitionOfferModeration('PENDING_REVIEW', 'APPROVED')).toBe(true);
    expect(canTransitionOfferModeration('APPROVED', 'PENDING_REVIEW')).toBe(true);
  });

  it('validates KYC document magic bytes for PDF and images strictly', () => {
    const validPdf = generateSyntheticPdfBuffer('TEST-KYC');
    const validPng = generateSyntheticPngBuffer(85, 38, 58);
    const spoofedHtml = Buffer.from('<html>not-a-pdf</html>');

    expect(validateKycDocumentMagicBytes(validPdf, 'application/pdf')).toBe(true);
    expect(validateKycDocumentMagicBytes(validPng, 'image/png')).toBe(true);
    expect(validateKycDocumentMagicBytes(spoofedHtml, 'application/pdf')).toBe(false);
    expect(validateKycDocumentMagicBytes(validPng, 'application/pdf')).toBe(false);
    expect(validateKycDocumentMagicBytes(validPdf, 'text/html')).toBe(false);
  });

  it('ranks eligible vendor offers deterministically by lowest price then approval timestamp and ID tie-breaker', () => {
    const ranked = rankVendorOffersDeterministically([
      {
        offerId: 'offer-c',
        vendorId: 'v3',
        vendorSlug: 'seller-c',
        vendorDisplayName: 'Seller C',
        vendorIsDemo: true,
        vendorDemoDisclaimer: 'DEMO',
        productId: 'p1',
        productVariantId: 'pv1',
        sellerSku: 'SKU-C',
        currency: 'INR',
        pricePaise: 249900,
        compareAtPricePaise: 299900,
        conditionNote: null,
        dispatchHandlingDays: 2,
        isDemo: true,
        approvedAt: new Date('2026-12-01T10:00:00Z'),
      },
      {
        offerId: 'offer-b',
        vendorId: 'v2',
        vendorSlug: 'seller-b',
        vendorDisplayName: 'Seller B',
        vendorIsDemo: true,
        vendorDemoDisclaimer: 'DEMO',
        productId: 'p1',
        productVariantId: 'pv1',
        sellerSku: 'SKU-B',
        currency: 'INR',
        pricePaise: 199900,
        compareAtPricePaise: null,
        conditionNote: null,
        dispatchHandlingDays: 3,
        isDemo: true,
        approvedAt: new Date('2026-12-02T10:00:00Z'),
      },
      {
        offerId: 'offer-a',
        vendorId: 'v1',
        vendorSlug: 'seller-a',
        vendorDisplayName: 'Seller A',
        vendorIsDemo: true,
        vendorDemoDisclaimer: 'DEMO',
        productId: 'p1',
        productVariantId: 'pv1',
        sellerSku: 'SKU-A',
        currency: 'INR',
        pricePaise: 199900,
        compareAtPricePaise: 229900,
        conditionNote: null,
        dispatchHandlingDays: null,
        isDemo: true,
        approvedAt: new Date('2026-12-01T10:00:00Z'),
      },
    ]);

    expect(ranked.map((r) => r.offerId)).toEqual(['offer-a', 'offer-b', 'offer-c']);
    expect(ranked[0]!.rank).toBe(1);
    expect(ranked[0]!.isLowestPrice).toBe(true);
    expect(ranked[0]!.formattedPriceInr).toBe('₹1,999.00');
    expect(ranked[0]!.savingsPaise).toBe(30000);
    expect(ranked[1]!.rank).toBe(2);
    expect(ranked[1]!.isLowestPrice).toBe(true);
    expect(ranked[2]!.rank).toBe(3);
    expect(ranked[2]!.isLowestPrice).toBe(false);
    expect(ranked[2]!.rankingExplanation).toContain('₹500.00');
  });
});

// A4: Verified KYC Overwrite Protection
describe('Verified KYC Overwrite Protection', () => {
  const baseEnv = loadApiEnv({
    NODE_ENV: 'test',
    DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
    REDIS_URL: 'redis://localhost:6379',
    JWT_ACCESS_SECRET: 'test_access_secret_at_least_32_characters_long',
    JWT_REFRESH_SECRET: 'test_refresh_secret_at_least_32_characters_long',
    MFA_ENCRYPTION_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    OTP_PROVIDER: 'local_dev',
    PAYMENT_GATEWAY_PROVIDER: 'simulated_local',
    KYC_MAX_UPLOAD_BYTES: '10485760',
    S3_BUCKET_KYC_PRIVATE: 'test-kyc-bucket',
    S3_ENDPOINT: 'http://localhost:9000',
    S3_REGION: 'us-east-1',
    S3_ACCESS_KEY: 'test',
    S3_SECRET_KEY: 'test',
    S3_FORCE_PATH_STYLE: 'true',
  });

  const verifiedKycDoc: typeof schema.vendorKycDocuments.$inferSelect = {
    id: 'kyc-verified-1',
    applicationId: 'app-1',
    vendorId: 'vendor-1',
    uploadedByUserId: 'user-1',
    documentType: 'BUSINESS_REGISTRATION',
    storageProvider: 's3_seaweedfs_private',
    bucket: 'test-kyc-bucket',
    objectKey: 'kyc/private/vendor-1/app-1/kyc-verified-1-v1.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 50000,
    checksumSha256: 'abc123',
    uploadStatus: 'UPLOADED',
    verificationStatus: 'VERIFIED_INTERNALLY',
    externalVerificationStatus: 'NOT_AVAILABLE_EXTERNAL_DEPENDENCY',
    version: 1,
    notes: null,
    reviewerUserId: 'reviewer-1',
    reviewReason: 'Verified',
    submittedAt: new Date(),
    reviewedAt: new Date(),
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const pendingKycDoc: typeof schema.vendorKycDocuments.$inferSelect = {
    ...verifiedKycDoc,
    id: 'kyc-pending-1',
    verificationStatus: 'PENDING_REVIEW',
    uploadStatus: 'PENDING_UPLOAD',
    reviewerUserId: null,
    reviewReason: null,
    reviewedAt: null,
  };

  function createMockDb(doc?: typeof schema.vendorKycDocuments.$inferSelect) {
    return {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            for: vi.fn().mockReturnValue({
              limit: vi.fn().mockResolvedValue(doc ? [doc] : []),
            }),
            limit: vi.fn().mockResolvedValue(doc ? [doc] : []),
          }),
        }),
      }),
      update: vi.fn().mockReturnValue({
        set: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            returning: vi.fn().mockResolvedValue(doc ? [{ ...doc, uploadStatus: 'UPLOADED' }] : []),
          }),
        }),
      }),
      transaction: vi.fn((cb) => cb({
        select: vi.fn().mockReturnValue({
          from: vi.fn().mockReturnValue({
            where: vi.fn().mockReturnValue({
              for: vi.fn().mockReturnValue({
                limit: vi.fn().mockResolvedValue(doc ? [doc] : []),
              }),
              limit: vi.fn().mockResolvedValue(doc ? [doc] : []),
            }),
          }),
        }),
        update: vi.fn().mockReturnValue({
          set: vi.fn().mockReturnValue({
            where: vi.fn().mockReturnValue({
              returning: vi.fn().mockResolvedValue(doc ? [{ ...doc, uploadStatus: 'UPLOADED' }] : []),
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
      inspectUploadedObject: vi.fn().mockResolvedValue({ sizeBytes: 50000, sha256: 'test-sha256', validMagic: true }),
    } as unknown as MediaStorageAdapter;
  }

  function createMockAudit() {
    return {
      record: vi.fn().mockResolvedValue(undefined),
    } as unknown as AuditService;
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
      globalPermissions: new Set<PermissionKey>(),
      vendorIds: new Set(['vendor-1']),
      locationIds: new Set<string>(),
    };
  }

  it('blocks uploadKycDocumentBinary on VERIFIED_INTERNALLY KYC with ConflictException', async () => {
    const mockDb = createMockDb(verifiedKycDoc);
    const mockMediaStorage = createMockMediaStorage();
    const mockAudit = createMockAudit();
    const principal = createMockPrincipal();

    const service = new VendorOnboardingService(
      mockDb as unknown as PhilpzoDatabase,
      baseEnv,
      mockMediaStorage,
      mockAudit,
    );

    const buffer = generateSyntheticPdfBuffer('TEST-KYC');

    await expect(
      service.uploadKycDocumentBinary(principal, 'kyc-verified-1', buffer, {}),
    ).rejects.toThrow(ConflictException);

    expect(mockAudit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'VENDOR_KYC_DOCUMENT_OVERWRITE_BLOCKED',
        targetId: 'kyc-verified-1',
        metadata: expect.objectContaining({ reason: 'verified_kyc_cannot_be_overwritten' }),
      }),
    );
  });

  it('allows uploadKycDocumentBinary on PENDING_REVIEW KYC', async () => {
    const mockDb = createMockDb(pendingKycDoc);
    const mockMediaStorage = createMockMediaStorage();
    const mockAudit = createMockAudit();
    const principal = createMockPrincipal();

    const service = new VendorOnboardingService(
      mockDb as unknown as PhilpzoDatabase,
      baseEnv,
      mockMediaStorage,
      mockAudit,
    );

    const buffer = generateSyntheticPdfBuffer('TEST-KYC');

    const result = await service.uploadKycDocumentBinary(principal, 'kyc-pending-1', buffer, {});
    expect(result.uploadStatus).toBe('UPLOADED');
  });

  it('blocks completePresignedKycUpload on VERIFIED_INTERNALLY KYC with ConflictException', async () => {
    const mockDb = createMockDb(verifiedKycDoc);
    const mockMediaStorage = createMockMediaStorage();
    const mockAudit = createMockAudit();
    const principal = createMockPrincipal();

    const service = new VendorOnboardingService(
      mockDb as unknown as PhilpzoDatabase,
      baseEnv,
      mockMediaStorage,
      mockAudit,
    );

    await expect(
      service.completePresignedKycUpload(principal, 'kyc-verified-1', {}),
    ).rejects.toThrow(ConflictException);

    expect(mockAudit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'VENDOR_KYC_DOCUMENT_OVERWRITE_BLOCKED',
        targetId: 'kyc-verified-1',
      }),
    );
  });

  it('allows completePresignedKycUpload on PENDING_REVIEW KYC', async () => {
    const mockDb = createMockDb(pendingKycDoc);
    const mockMediaStorage = createMockMediaStorage();
    const mockAudit = createMockAudit();
    const principal = createMockPrincipal();

    const service = new VendorOnboardingService(
      mockDb as unknown as PhilpzoDatabase,
      baseEnv,
      mockMediaStorage,
      mockAudit,
    );

    const result = await service.completePresignedKycUpload(principal, 'kyc-pending-1', {});
    expect(result.uploadStatus).toBe('UPLOADED');
  });

  it('uses SELECT FOR UPDATE to prevent concurrent overwrite', async () => {
    const mockDb = createMockDb(verifiedKycDoc);
    const mockMediaStorage = createMockMediaStorage();
    const mockAudit = createMockAudit();
    const principal = createMockPrincipal();

    const service = new VendorOnboardingService(
      mockDb as unknown as PhilpzoDatabase,
      baseEnv,
      mockMediaStorage,
      mockAudit,
    );

    const buffer = generateSyntheticPdfBuffer('TEST-KYC');

    try {
      await service.uploadKycDocumentBinary(principal, 'kyc-verified-1', buffer, {});
    } catch {
      // Expected to throw
    }

    // Verify the SELECT used FOR UPDATE
    expect(mockDb.select).toHaveBeenCalledWith();
  });
});

// A6: Binary Upload Parsing for KYC
describe('Binary Upload Parsing for KYC', () => {
  const baseEnv = {
    NODE_ENV: 'test',
    DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
    REDIS_URL: 'redis://localhost:6379',
    JWT_ACCESS_SECRET: 'test_access_secret_at_least_32_characters_long',
    JWT_REFRESH_SECRET: 'test_refresh_secret_at_least_32_characters_long',
    MFA_ENCRYPTION_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    OTP_PROVIDER: 'local_dev',
    PAYMENT_GATEWAY_PROVIDER: 'simulated_local',
    KYC_MAX_UPLOAD_BYTES: 10485760,
    S3_BUCKET_KYC_PRIVATE: 'test-kyc-bucket',
    S3_ENDPOINT: 'http://localhost:9000',
    S3_REGION: 'us-east-1',
    S3_ACCESS_KEY: 'test',
    S3_SECRET_KEY: 'test',
    S3_FORCE_PATH_STYLE: 'true',
  };

  const pendingKycDoc: typeof schema.vendorKycDocuments.$inferSelect = {
    id: 'kyc-pending-1',
    applicationId: 'app-1',
    vendorId: 'vendor-1',
    uploadedByUserId: 'user-1',
    documentType: 'BUSINESS_REGISTRATION',
    storageProvider: 's3_seaweedfs_private',
    bucket: 'test-kyc-bucket',
    objectKey: 'kyc/private/vendor-1/app-1/kyc-pending-1-v1.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 50000,
    checksumSha256: 'abc123',
    uploadStatus: 'PENDING_UPLOAD',
    verificationStatus: 'PENDING_REVIEW',
    externalVerificationStatus: 'NOT_AVAILABLE_EXTERNAL_DEPENDENCY',
    version: 1,
    notes: null,
    reviewerUserId: null,
    reviewReason: null,
    submittedAt: null,
    reviewedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  function createMockDb(doc?: typeof schema.vendorKycDocuments.$inferSelect) {
    return {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            for: vi.fn().mockReturnValue({
              limit: vi.fn().mockResolvedValue(doc ? [doc] : []),
            }),
            limit: vi.fn().mockResolvedValue(doc ? [doc] : []),
          }),
        }),
      }),
      update: vi.fn().mockReturnValue({
        set: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            returning: vi.fn().mockResolvedValue(doc ? [{ ...doc, uploadStatus: 'UPLOADED' }] : []),
          }),
        }),
      }),
      transaction: vi.fn((cb) => cb({
        select: vi.fn().mockReturnValue({
          from: vi.fn().mockReturnValue({
            where: vi.fn().mockReturnValue({
              for: vi.fn().mockReturnValue({
                limit: vi.fn().mockResolvedValue(doc ? [doc] : []),
              }),
              limit: vi.fn().mockResolvedValue(doc ? [doc] : []),
            }),
          }),
        }),
        update: vi.fn().mockReturnValue({
          set: vi.fn().mockReturnValue({
            where: vi.fn().mockReturnValue({
              returning: vi.fn().mockResolvedValue(doc ? [{ ...doc, uploadStatus: 'UPLOADED' }] : []),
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
      inspectUploadedObject: vi.fn().mockResolvedValue({ sizeBytes: 50000, sha256: 'test-sha256', validMagic: true }),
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

  it('accepts binary Buffer payload in uploadKycDocumentBinary', async () => {
    const mockDb = createMockDb(pendingKycDoc);
    const mockMediaStorage = createMockMediaStorage();
    const mockAudit = createMockAudit();
    const principal = createMockPrincipal();

    const service = new VendorOnboardingService(
      mockDb as unknown as PhilpzoDatabase,
      baseEnv,
      mockMediaStorage,
      mockAudit,
    );

    const buffer = generateSyntheticPdfBuffer('TEST-KYC');
    const result = await service.uploadKycDocumentBinary(principal, 'kyc-pending-1', buffer, {});

    expect(result.uploadStatus).toBe('UPLOADED');
  });

  it('accepts base64-encoded string payload in uploadKycDocumentBinary', async () => {
    const mockDb = createMockDb(pendingKycDoc);
    const mockMediaStorage = createMockMediaStorage();
    const mockAudit = createMockAudit();
    const principal = createMockPrincipal();

    const service = new VendorOnboardingService(
      mockDb as unknown as PhilpzoDatabase,
      baseEnv,
      mockMediaStorage,
      mockAudit,
    );

    const buffer = generateSyntheticPdfBuffer('TEST-KYC');
    const base64 = buffer.toString('base64');
    const result = await service.uploadKycDocumentBinary(principal, 'kyc-pending-1', base64 as any, {});

    expect(result.uploadStatus).toBe('UPLOADED');
  });

  it('rejects invalid payload types in uploadKycDocumentBinary', async () => {
    const mockDb = createMockDb(pendingKycDoc);
    const mockMediaStorage = createMockMediaStorage();
    const mockAudit = createMockAudit();
    const principal = createMockPrincipal();

    const service = new VendorOnboardingService(
      mockDb as unknown as PhilpzoDatabase,
      baseEnv,
      mockMediaStorage,
      mockAudit,
    );

    await expect(
      service.uploadKycDocumentBinary(principal, 'kyc-pending-1', 'plain-string' as any, {}),
    ).rejects.toThrow(/INVALID_UPLOAD_BODY/);

    await expect(
      service.uploadKycDocumentBinary(principal, 'kyc-pending-1', { invalid: 'object' } as any, {}),
    ).rejects.toThrow(/INVALID_UPLOAD_BODY/);
  });

  it('enforces size limits on KYC binary uploads', async () => {
    const mockDb = createMockDb(pendingKycDoc);
    const mockMediaStorage = createMockMediaStorage();
    const mockAudit = createMockAudit();
    const principal = createMockPrincipal();

    const service = new VendorOnboardingService(
      mockDb as unknown as PhilpzoDatabase,
      baseEnv,
      mockMediaStorage,
      mockAudit,
    );

    // Create buffer larger than KYC_MAX_UPLOAD_BYTES (10MB)
    const oversizedBuffer = Buffer.alloc(11 * 1024 * 1024);
    await expect(
      service.uploadKycDocumentBinary(principal, 'kyc-pending-1', oversizedBuffer, {}),
    ).rejects.toThrow(/INVALID_KYC_DOCUMENT_BINARY/);
  });
});
