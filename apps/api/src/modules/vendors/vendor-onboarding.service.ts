import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type {
  AdminKycDocumentDecisionDto,
  AdminVendorApplicationDecisionDto,
  AdminVendorLifecycleActionDto,
  CreateVendorApplicationDto,
  KycDocumentVerificationStatus,
  PresignKycDocumentDto,
  UpdateVendorApplicationDto,
  UpdateVendorProfileDto,
  VendorApplicationStatus,
} from '@philpzo/contracts';
import { schema, type PhilpzoDatabase } from '@philpzo/database';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import type { ApiEnv } from '../../common/env';
import { API_ENV, DRIZZLE_DB } from '../../infra/database.module';
import { AuditService } from '../audit/audit.service';
import {
  ALLOWED_KYC_MIME_TO_EXT,
  MediaStorageAdapter,
  validateKycDocumentMagicBytes,
} from '../catalog/media/media-storage.adapter';
import type { AuthenticatedPrincipal } from '../identity/identity.types';
import {
  assertVendorOwnership,
  canTransitionApplication,
  canTransitionKycDocument,
  isPgUniqueViolation,
  normalizeSlug,
  resolveScopedVendorId,
  type VendorRequestMeta,
} from './vendor-state';

function toSafeKycDocumentView(
  doc: typeof schema.vendorKycDocuments.$inferSelect,
  portalScope: 'vendor' | 'admin',
) {
  return {
    id: doc.id,
    applicationId: doc.applicationId,
    vendorId: doc.vendorId,
    documentType: doc.documentType,
    mimeType: doc.mimeType,
    sizeBytes: doc.sizeBytes,
    checksumSha256: doc.checksumSha256,
    uploadStatus: doc.uploadStatus,
    verificationStatus: doc.verificationStatus,
    externalVerificationStatus: doc.externalVerificationStatus,
    version: doc.version,
    notes: doc.notes,
    reviewReason: doc.reviewReason,
    submittedAt: doc.submittedAt,
    reviewedAt: doc.reviewedAt,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
    contentPath:
      portalScope === 'admin'
        ? `/api/v1/admin/vendors/kyc/${doc.id}/content`
        : `/api/v1/vendor/applications/kyc/${doc.id}/content`,
  };
}

function getLatestDocsByType(
  docs: Array<typeof schema.vendorKycDocuments.$inferSelect>,
): Map<string, typeof schema.vendorKycDocuments.$inferSelect> {
  const latest = new Map<string, typeof schema.vendorKycDocuments.$inferSelect>();
  for (const doc of docs) {
    const current = latest.get(doc.documentType);
    if (!current || doc.version > current.version) {
      latest.set(doc.documentType, doc);
    }
  }
  return latest;
}

@Injectable()
export class VendorOnboardingService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: PhilpzoDatabase,
    @Inject(API_ENV) private readonly env: ApiEnv,
    @Inject(MediaStorageAdapter) private readonly mediaStorage: MediaStorageAdapter,
    @Inject(AuditService) private readonly auditService: AuditService,
  ) {}

  async getMyVendorDashboard(actor: AuthenticatedPrincipal) {
    const vendorId = resolveScopedVendorId(actor);
    const [vendor] = await this.db
      .select()
      .from(schema.vendors)
      .where(eq(schema.vendors.id, vendorId))
      .limit(1);

    if (!vendor) {
      throw new NotFoundException({ code: 'VENDOR_NOT_FOUND', message: 'Vendor not found' });
    }

    const [application] = await this.db
      .select()
      .from(schema.vendorApplications)
      .where(eq(schema.vendorApplications.vendorId, vendorId))
      .limit(1);

    const kycDocs = application
      ? await this.db
          .select()
          .from(schema.vendorKycDocuments)
          .where(eq(schema.vendorKycDocuments.applicationId, application.id))
          .orderBy(
            desc(schema.vendorKycDocuments.version),
            asc(schema.vendorKycDocuments.createdAt),
          )
      : [];

    const [memberCountRow] = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(schema.vendorMemberships)
      .where(
        and(
          eq(schema.vendorMemberships.vendorId, vendorId),
          eq(schema.vendorMemberships.status, 'ACTIVE'),
        ),
      );

    const offerRows = await this.db
      .select({ moderationStatus: schema.vendorOffers.moderationStatus })
      .from(schema.vendorOffers)
      .where(eq(schema.vendorOffers.vendorId, vendorId));

    const offerCounts = {
      total: offerRows.length,
      approved: offerRows.filter((o) => o.moderationStatus === 'APPROVED').length,
      pendingReview: offerRows.filter((o) => o.moderationStatus === 'PENDING_REVIEW').length,
      draftOrNeedsChanges: offerRows.filter(
        (o) => o.moderationStatus === 'DRAFT' || o.moderationStatus === 'NEEDS_CHANGES',
      ).length,
      rejected: offerRows.filter((o) => o.moderationStatus === 'REJECTED').length,
    };

    const vendorRole = actor.roles.find((r) => r.scopeType === 'VENDOR' && r.scopeId === vendorId);

    return {
      vendor,
      membershipRoleKey: vendorRole?.roleKey ?? null,
      permissions: Array.from(
        new Set([
          ...actor.globalPermissions,
          ...actor.scopedPermissions
            .filter((sp) => sp.scopeId === null || sp.scopeId === vendorId)
            .map((sp) => sp.permission),
        ]),
      ),
      application: application ?? null,
      kycDocuments: kycDocs.map((d) => toSafeKycDocumentView(d, 'vendor')),
      activeStaffCount: memberCountRow?.count ?? 0,
      offerCounts,
    };
  }

  async getMyVendorProfile(actor: AuthenticatedPrincipal) {
    const vendorId = resolveScopedVendorId(actor);
    const [vendor] = await this.db
      .select()
      .from(schema.vendors)
      .where(eq(schema.vendors.id, vendorId))
      .limit(1);

    if (!vendor) {
      throw new NotFoundException({ code: 'VENDOR_NOT_FOUND', message: 'Vendor not found' });
    }
    return vendor;
  }

  async updateMyVendorProfile(
    actor: AuthenticatedPrincipal,
    dto: UpdateVendorProfileDto,
    ctx: VendorRequestMeta,
  ) {
    const vendorId = resolveScopedVendorId(actor);
    const [existing] = await this.db
      .select()
      .from(schema.vendors)
      .where(eq(schema.vendors.id, vendorId))
      .limit(1);

    if (!existing) {
      throw new NotFoundException({ code: 'VENDOR_NOT_FOUND', message: 'Vendor not found' });
    }
    assertVendorOwnership(actor, existing.id);

    const now = new Date();
    const [updated] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .update(schema.vendors)
        .set({
          ...(dto.displayName !== undefined ? { displayName: dto.displayName } : {}),
          ...(dto.publicStoreName !== undefined ? { publicStoreName: dto.publicStoreName } : {}),
          ...(dto.contactEmail !== undefined ? { contactEmail: dto.contactEmail } : {}),
          ...(dto.contactPhone !== undefined ? { contactPhone: dto.contactPhone } : {}),
          ...(dto.businessAddress !== undefined ? { businessAddress: dto.businessAddress } : {}),
          updatedAt: now,
        })
        .where(eq(schema.vendors.id, vendorId))
        .returning();

      await this.auditService.record(
        {
          actorUserId: actor.userId,
          actorRealm: actor.realm,
          action: 'VENDOR_PROFILE_UPDATED',
          targetType: 'vendor',
          targetId: vendorId,
          realm: actor.realm,
          vendorId,
          correlationId: ctx.correlationId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: { fieldsUpdated: Object.keys(dto) },
        },
        tx,
      );

      return rows;
    });

    return updated;
  }

  async getMyApplication(actor: AuthenticatedPrincipal) {
    const vendorId = resolveScopedVendorId(actor);
    const [application] = await this.db
      .select()
      .from(schema.vendorApplications)
      .where(eq(schema.vendorApplications.vendorId, vendorId))
      .limit(1);

    if (!application) {
      return { application: null, kycDocuments: [], history: [] };
    }

    const docs = await this.db
      .select()
      .from(schema.vendorKycDocuments)
      .where(eq(schema.vendorKycDocuments.applicationId, application.id))
      .orderBy(desc(schema.vendorKycDocuments.version), asc(schema.vendorKycDocuments.createdAt));

    const history = await this.db
      .select()
      .from(schema.vendorApplicationHistory)
      .where(eq(schema.vendorApplicationHistory.applicationId, application.id))
      .orderBy(desc(schema.vendorApplicationHistory.createdAt));

    return {
      application,
      kycDocuments: docs.map((d) => toSafeKycDocumentView(d, 'vendor')),
      history,
    };
  }

  async createDraftApplication(
    actor: AuthenticatedPrincipal,
    dto: CreateVendorApplicationDto,
    ctx: VendorRequestMeta,
  ) {
    const vendorId = resolveScopedVendorId(actor);
    const [existing] = await this.db
      .select()
      .from(schema.vendorApplications)
      .where(eq(schema.vendorApplications.vendorId, vendorId))
      .limit(1);

    if (existing) {
      throw new ConflictException({
        code: 'VENDOR_APPLICATION_EXISTS',
        message:
          'A vendor application already exists for this vendor workspace; update the existing draft instead.',
      });
    }

    const now = new Date();
    try {
      const [created] = await this.db.transaction(async (tx) => {
        const rows = await tx
          .insert(schema.vendorApplications)
          .values({
            vendorId,
            applicantUserId: actor.userId,
            businessDisplayName: dto.businessDisplayName,
            legalBusinessName: dto.legalBusinessName,
            businessType: dto.businessType,
            publicStoreSlug: dto.publicStoreSlug ?? null,
            contactEmail: dto.contactEmail,
            contactPhone: dto.contactPhone,
            businessAddress: dto.businessAddress,
            notes: dto.notes ?? null,
            status: 'DRAFT',
            submissionVersion: 0,
            createdAt: now,
            updatedAt: now,
          })
          .returning();

        const appRow = rows[0]!;
        await tx.insert(schema.vendorApplicationHistory).values({
          applicationId: appRow.id,
          vendorId,
          actorUserId: actor.userId,
          actorRealm: actor.realm,
          fromStatus: 'DRAFT',
          toStatus: 'DRAFT',
          action: 'APPLICATION_DRAFT_CREATED',
          submissionVersion: 0,
        });

        await this.auditService.record(
          {
            actorUserId: actor.userId,
            actorRealm: actor.realm,
            action: 'VENDOR_APPLICATION_CREATED',
            targetType: 'vendor_application',
            targetId: appRow.id,
            realm: actor.realm,
            vendorId,
            correlationId: ctx.correlationId,
            ipAddress: ctx.ipAddress,
            userAgent: ctx.userAgent,
            metadata: { businessType: dto.businessType },
          },
          tx,
        );

        return rows;
      });

      return created;
    } catch (err) {
      if (isPgUniqueViolation(err)) {
        throw new ConflictException({
          code: 'VENDOR_APPLICATION_EXISTS',
          message: 'A vendor application already exists for this vendor workspace',
        });
      }
      throw err;
    }
  }

  async updateApplication(
    actor: AuthenticatedPrincipal,
    applicationId: string,
    dto: UpdateVendorApplicationDto,
    ctx: VendorRequestMeta,
  ) {
    const [existing] = await this.db
      .select()
      .from(schema.vendorApplications)
      .where(eq(schema.vendorApplications.id, applicationId))
      .limit(1);

    if (!existing) {
      throw new NotFoundException({
        code: 'APPLICATION_NOT_FOUND',
        message: 'Vendor application not found',
      });
    }

    assertVendorOwnership(actor, existing.vendorId);

    if (
      existing.status !== 'DRAFT' &&
      existing.status !== 'NEEDS_CHANGES' &&
      existing.status !== 'REJECTED'
    ) {
      throw new ConflictException({
        code: 'APPLICATION_NOT_EDITABLE',
        message: `Application in status ${existing.status} cannot be edited directly`,
      });
    }

    const [updated] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .update(schema.vendorApplications)
        .set({
          ...(dto.businessDisplayName !== undefined
            ? { businessDisplayName: dto.businessDisplayName }
            : {}),
          ...(dto.legalBusinessName !== undefined
            ? { legalBusinessName: dto.legalBusinessName }
            : {}),
          ...(dto.businessType !== undefined ? { businessType: dto.businessType } : {}),
          ...(dto.publicStoreSlug !== undefined ? { publicStoreSlug: dto.publicStoreSlug } : {}),
          ...(dto.contactEmail !== undefined ? { contactEmail: dto.contactEmail } : {}),
          ...(dto.contactPhone !== undefined ? { contactPhone: dto.contactPhone } : {}),
          ...(dto.businessAddress !== undefined ? { businessAddress: dto.businessAddress } : {}),
          ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
          updatedAt: new Date(),
        })
        .where(eq(schema.vendorApplications.id, applicationId))
        .returning();

      await this.auditService.record(
        {
          actorUserId: actor.userId,
          actorRealm: actor.realm,
          action: 'VENDOR_APPLICATION_UPDATED',
          targetType: 'vendor_application',
          targetId: applicationId,
          realm: actor.realm,
          vendorId: existing.vendorId,
          correlationId: ctx.correlationId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
        },
        tx,
      );

      return rows;
    });

    return updated;
  }

  async presignKycDocument(
    actor: AuthenticatedPrincipal,
    applicationId: string,
    dto: PresignKycDocumentDto,
    ctx: VendorRequestMeta,
  ) {
    const ext = ALLOWED_KYC_MIME_TO_EXT[dto.mimeType];
    if (!ext) {
      throw new BadRequestException({
        code: 'UNSUPPORTED_KYC_MIME_TYPE',
        message: 'Only image/jpeg, image/png, image/webp, and application/pdf are allowed for KYC',
      });
    }

    if (dto.sizeBytes > this.env.KYC_MAX_UPLOAD_BYTES) {
      throw new BadRequestException({
        code: 'KYC_FILE_TOO_LARGE',
        message: `KYC document exceeds maximum size of ${this.env.KYC_MAX_UPLOAD_BYTES} bytes`,
      });
    }

    const [application] = await this.db
      .select()
      .from(schema.vendorApplications)
      .where(eq(schema.vendorApplications.id, applicationId))
      .limit(1);

    if (!application) {
      throw new NotFoundException({
        code: 'APPLICATION_NOT_FOUND',
        message: 'Vendor application not found',
      });
    }
    assertVendorOwnership(actor, application.vendorId);

    if (application.status === 'APPROVED') {
      throw new ConflictException({
        code: 'APPLICATION_ALREADY_APPROVED',
        message: 'Cannot attach new onboarding KYC documents to an already approved application',
      });
    }

    const existingDocs = await this.db
      .select({ version: schema.vendorKycDocuments.version })
      .from(schema.vendorKycDocuments)
      .where(
        and(
          eq(schema.vendorKycDocuments.applicationId, application.id),
          eq(schema.vendorKycDocuments.documentType, dto.documentType),
        ),
      )
      .orderBy(desc(schema.vendorKycDocuments.version))
      .limit(1);

    const nextVersion = (existingDocs[0]?.version ?? 0) + 1;
    const documentId = randomUUID();
    const objectKey = `kyc/private/${application.vendorId}/${application.id}/${documentId}-v${nextVersion}.${ext}`;
    const presignedPutUrl = await this.mediaStorage.createPresignedPutUrl(
      objectKey,
      dto.mimeType,
      300,
      this.env.S3_BUCKET_KYC_PRIVATE,
    );

    const [created] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .insert(schema.vendorKycDocuments)
        .values({
          id: documentId,
          applicationId: application.id,
          vendorId: application.vendorId,
          uploadedByUserId: actor.userId,
          documentType: dto.documentType,
          storageProvider: 's3_seaweedfs_private',
          bucket: this.env.S3_BUCKET_KYC_PRIVATE,
          objectKey,
          mimeType: dto.mimeType,
          sizeBytes: dto.sizeBytes,
          uploadStatus: 'PENDING_UPLOAD',
          verificationStatus: 'PENDING_REVIEW',
          externalVerificationStatus: 'NOT_AVAILABLE_EXTERNAL_DEPENDENCY',
          version: nextVersion,
          notes: dto.notes ?? null,
        })
        .returning();

      await this.auditService.record(
        {
          actorUserId: actor.userId,
          actorRealm: actor.realm,
          action: 'VENDOR_KYC_DOCUMENT_PRESIGNED',
          targetType: 'vendor_kyc_document',
          targetId: documentId,
          realm: actor.realm,
          vendorId: application.vendorId,
          correlationId: ctx.correlationId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: {
            documentType: dto.documentType,
            mimeType: dto.mimeType,
            version: nextVersion,
          },
        },
        tx,
      );

      return rows;
    });

    return {
      documentId: created!.id,
      documentType: created!.documentType,
      version: created!.version,
      uploadMethod: 'PUT',
      presignedPutUrl,
      directProxyUploadPath: `/api/v1/vendor/applications/kyc/${created!.id}/upload`,
      expiresInSeconds: 300,
    };
  }

  async uploadKycDocumentBinary(
    actor: AuthenticatedPrincipal,
    documentId: string,
    bodyBuffer: Buffer,
    ctx: VendorRequestMeta,
  ) {
    const [doc] = await this.db
      .select()
      .from(schema.vendorKycDocuments)
      .where(eq(schema.vendorKycDocuments.id, documentId))
      .for('update')
      .limit(1);

    if (!doc) {
      throw new NotFoundException({
        code: 'KYC_DOCUMENT_NOT_FOUND',
        message: 'KYC document not found',
      });
    }

    // A4: Protect VERIFIED_INTERNALLY KYC documents from overwrite
    if (doc.verificationStatus === 'VERIFIED_INTERNALLY') {
      await this.auditService.record({
        actorUserId: actor.userId,
        actorRealm: actor.realm,
        action: 'VENDOR_KYC_DOCUMENT_OVERWRITE_BLOCKED',
        targetType: 'vendor_kyc_document',
        targetId: documentId,
        realm: actor.realm,
        vendorId: doc.vendorId,
        correlationId: ctx.correlationId,
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
        metadata: { reason: 'verified_kyc_cannot_be_overwritten' },
      });
      throw new ConflictException({
        code: 'VERIFIED_KYC_IMMUTABLE',
        message: 'VERIFIED_INTERNALLY KYC documents cannot be overwritten. Submit a new document version instead.',
      });
    }

    assertVendorOwnership(actor, doc.vendorId);

    if (
      bodyBuffer.length === 0 ||
      bodyBuffer.length > this.env.KYC_MAX_UPLOAD_BYTES ||
      !validateKycDocumentMagicBytes(bodyBuffer, doc.mimeType)
    ) {
      await this.db
        .update(schema.vendorKycDocuments)
        .set({ uploadStatus: 'FAILED', updatedAt: new Date() })
        .where(eq(schema.vendorKycDocuments.id, documentId));

      throw new UnprocessableEntityException({
        code: 'INVALID_KYC_DOCUMENT_BINARY',
        message: 'Uploaded KYC file failed size or magic-byte signature validation',
      });
    }

    const { sha256 } = await this.mediaStorage.putObject(
      doc.objectKey,
      bodyBuffer,
      doc.mimeType,
      doc.bucket,
    );

    const now = new Date();
    const [updated] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .update(schema.vendorKycDocuments)
        .set({
          uploadStatus: 'UPLOADED',
          sizeBytes: bodyBuffer.length,
          checksumSha256: sha256,
          submittedAt: now,
          updatedAt: now,
        })
        .where(eq(schema.vendorKycDocuments.id, documentId))
        .returning();

      await this.auditService.record(
        {
          actorUserId: actor.userId,
          actorRealm: actor.realm,
          action: 'VENDOR_KYC_DOCUMENT_UPLOADED',
          targetType: 'vendor_kyc_document',
          targetId: documentId,
          realm: actor.realm,
          vendorId: doc.vendorId,
          correlationId: ctx.correlationId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: { documentType: doc.documentType, sizeBytes: bodyBuffer.length },
        },
        tx,
      );

      return rows;
    });

    return toSafeKycDocumentView(updated!, 'vendor');
  }

  async completePresignedKycUpload(
    actor: AuthenticatedPrincipal,
    documentId: string,
    ctx: VendorRequestMeta,
  ) {
    const [doc] = await this.db
      .select()
      .from(schema.vendorKycDocuments)
      .where(eq(schema.vendorKycDocuments.id, documentId))
      .for('update')
      .limit(1);

    if (!doc) {
      throw new NotFoundException({
        code: 'KYC_DOCUMENT_NOT_FOUND',
        message: 'KYC document not found',
      });
    }

    // A4: Protect VERIFIED_INTERNALLY KYC documents from overwrite
    if (doc.verificationStatus === 'VERIFIED_INTERNALLY') {
      await this.auditService.record({
        actorUserId: actor.userId,
        actorRealm: actor.realm,
        action: 'VENDOR_KYC_DOCUMENT_OVERWRITE_BLOCKED',
        targetType: 'vendor_kyc_document',
        targetId: documentId,
        realm: actor.realm,
        vendorId: doc.vendorId,
        correlationId: ctx.correlationId,
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
        metadata: { reason: 'verified_kyc_cannot_be_overwritten' },
      });
      throw new ConflictException({
        code: 'VERIFIED_KYC_IMMUTABLE',
        message: 'VERIFIED_INTERNALLY KYC documents cannot be overwritten. Submit a new document version instead.',
      });
    }

    assertVendorOwnership(actor, doc.vendorId);

    const inspection = await this.mediaStorage.inspectUploadedObject(
      doc.objectKey,
      doc.mimeType,
      this.env.KYC_MAX_UPLOAD_BYTES,
      doc.bucket,
      validateKycDocumentMagicBytes,
    );

    if (!inspection.validMagic) {
      await this.db
        .update(schema.vendorKycDocuments)
        .set({ uploadStatus: 'FAILED', updatedAt: new Date() })
        .where(eq(schema.vendorKycDocuments.id, documentId));

      throw new UnprocessableEntityException({
        code: 'INVALID_KYC_DOCUMENT_BINARY',
        message: 'Uploaded KYC object failed private storage magic-byte or size validation',
      });
    }

    const now = new Date();
    const [updated] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .update(schema.vendorKycDocuments)
        .set({
          uploadStatus: 'UPLOADED',
          sizeBytes: inspection.sizeBytes,
          checksumSha256: inspection.sha256,
          submittedAt: now,
          updatedAt: now,
        })
        .where(eq(schema.vendorKycDocuments.id, documentId))
        .returning();

      await this.auditService.record(
        {
          actorUserId: actor.userId,
          actorRealm: actor.realm,
          action: 'VENDOR_KYC_DOCUMENT_VERIFIED_UPLOAD',
          targetType: 'vendor_kyc_document',
          targetId: documentId,
          realm: actor.realm,
          vendorId: doc.vendorId,
          correlationId: ctx.correlationId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: { documentType: doc.documentType, sizeBytes: inspection.sizeBytes },
        },
        tx,
      );

      return rows;
    });

    return toSafeKycDocumentView(updated!, 'vendor');
  }

  async getVendorOwnKycContent(actor: AuthenticatedPrincipal, documentId: string) {
    const [doc] = await this.db
      .select()
      .from(schema.vendorKycDocuments)
      .where(eq(schema.vendorKycDocuments.id, documentId))
      .limit(1);

    if (!doc) {
      throw new NotFoundException({
        code: 'KYC_DOCUMENT_NOT_FOUND',
        message: 'KYC document not found',
      });
    }
    assertVendorOwnership(actor, doc.vendorId);

    if (doc.uploadStatus !== 'UPLOADED') {
      throw new NotFoundException({
        code: 'KYC_DOCUMENT_NOT_UPLOADED',
        message: 'KYC document binary has not finished uploading',
      });
    }

    const buffer = await this.mediaStorage.getObjectBuffer(doc.objectKey, doc.bucket);
    return { mimeType: doc.mimeType, buffer };
  }

  async submitApplication(
    actor: AuthenticatedPrincipal,
    applicationId: string,
    ctx: VendorRequestMeta,
  ) {
    const [application] = await this.db
      .select()
      .from(schema.vendorApplications)
      .where(eq(schema.vendorApplications.id, applicationId))
      .limit(1);

    if (!application) {
      throw new NotFoundException({
        code: 'APPLICATION_NOT_FOUND',
        message: 'Vendor application not found',
      });
    }
    assertVendorOwnership(actor, application.vendorId);

    if (!canTransitionApplication(application.status, 'SUBMITTED')) {
      throw new ConflictException({
        code: 'INVALID_APPLICATION_TRANSITION',
        message: `Cannot submit application in status ${application.status}`,
      });
    }

    const docs = await this.db
      .select()
      .from(schema.vendorKycDocuments)
      .where(eq(schema.vendorKycDocuments.applicationId, application.id));

    const uploadedDocs = docs.filter((d) => d.uploadStatus === 'UPLOADED');
    const latestUploadedByType = getLatestDocsByType(uploadedDocs);

    const eligibleLatestDocs = Array.from(latestUploadedByType.values()).filter(
      (d) =>
        d.verificationStatus === 'PENDING_REVIEW' || d.verificationStatus === 'VERIFIED_INTERNALLY',
    );

    if (eligibleLatestDocs.length === 0) {
      throw new UnprocessableEntityException({
        code: 'KYC_DOCUMENT_REQUIRED',
        message:
          'At least one uploaded, unrejected private KYC document is required before submitting or resubmitting an application',
      });
    }

    const now = new Date();
    const nextVersion = application.submissionVersion + 1;

    const [updated] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .update(schema.vendorApplications)
        .set({
          status: 'SUBMITTED',
          submissionVersion: nextVersion,
          submittedAt: now,
          rejectionReason: null,
          updatedAt: now,
        })
        .where(eq(schema.vendorApplications.id, application.id))
        .returning();

      await tx
        .update(schema.vendors)
        .set({
          displayName: application.businessDisplayName,
          legalName: application.legalBusinessName,
          businessType: application.businessType,
          contactEmail: application.contactEmail,
          contactPhone: application.contactPhone,
          businessAddress: application.businessAddress,
          kycStatus: 'PENDING_REVIEW',
          updatedAt: now,
        })
        .where(eq(schema.vendors.id, application.vendorId));

      await tx.insert(schema.vendorApplicationHistory).values({
        applicationId: application.id,
        vendorId: application.vendorId,
        actorUserId: actor.userId,
        actorRealm: actor.realm,
        fromStatus: application.status,
        toStatus: 'SUBMITTED',
        action: application.submissionVersion === 0 ? 'SUBMITTED' : 'RESUBMITTED',
        submissionVersion: nextVersion,
      });

      await tx.insert(schema.outboxEvents).values({
        aggregateType: 'vendor_application',
        aggregateId: application.id,
        eventType: 'VENDOR_APPLICATION_SUBMITTED',
        correlationId: ctx.correlationId ?? null,
        payload: {
          applicationId: application.id,
          vendorId: application.vendorId,
          submissionVersion: nextVersion,
        },
      });

      await this.auditService.record(
        {
          actorUserId: actor.userId,
          actorRealm: actor.realm,
          action: 'VENDOR_APPLICATION_SUBMITTED',
          targetType: 'vendor_application',
          targetId: application.id,
          realm: actor.realm,
          vendorId: application.vendorId,
          correlationId: ctx.correlationId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: { submissionVersion: nextVersion, documentCount: eligibleLatestDocs.length },
        },
        tx,
      );

      return rows;
    });

    return updated;
  }

  // ==================== ADMIN KYC & VENDOR MODERATION ====================

  async listAdminApplications(statusFilter?: string) {
    const validStatuses: VendorApplicationStatus[] = [
      'SUBMITTED',
      'UNDER_REVIEW',
      'NEEDS_CHANGES',
      'APPROVED',
      'REJECTED',
      'DRAFT',
    ];
    const targetStatus =
      statusFilter && validStatuses.includes(statusFilter as VendorApplicationStatus)
        ? (statusFilter as VendorApplicationStatus)
        : undefined;

    const rows = await this.db
      .select({
        application: schema.vendorApplications,
        vendor: schema.vendors,
      })
      .from(schema.vendorApplications)
      .innerJoin(schema.vendors, eq(schema.vendorApplications.vendorId, schema.vendors.id))
      .where(targetStatus ? eq(schema.vendorApplications.status, targetStatus) : undefined)
      .orderBy(desc(schema.vendorApplications.updatedAt));

    const items = await Promise.all(
      rows.map(async (row) => {
        const docs = await this.db
          .select()
          .from(schema.vendorKycDocuments)
          .where(eq(schema.vendorKycDocuments.applicationId, row.application.id));

        return {
          ...row.application,
          vendorStatus: row.vendor.status,
          vendorKycStatus: row.vendor.kycStatus,
          kycDocumentCount: docs.filter((d) => d.uploadStatus === 'UPLOADED').length,
          verifiedInternalCount: docs.filter(
            (d) => d.uploadStatus === 'UPLOADED' && d.verificationStatus === 'VERIFIED_INTERNALLY',
          ).length,
        };
      }),
    );

    return { items };
  }

  async getAdminApplicationDetail(applicationId: string) {
    const [row] = await this.db
      .select({
        application: schema.vendorApplications,
        vendor: schema.vendors,
      })
      .from(schema.vendorApplications)
      .innerJoin(schema.vendors, eq(schema.vendorApplications.vendorId, schema.vendors.id))
      .where(eq(schema.vendorApplications.id, applicationId))
      .limit(1);

    if (!row) {
      throw new NotFoundException({
        code: 'APPLICATION_NOT_FOUND',
        message: 'Vendor application not found',
      });
    }

    const docs = await this.db
      .select()
      .from(schema.vendorKycDocuments)
      .where(eq(schema.vendorKycDocuments.applicationId, row.application.id))
      .orderBy(desc(schema.vendorKycDocuments.version), asc(schema.vendorKycDocuments.createdAt));

    const kycReviews = await this.db
      .select()
      .from(schema.vendorKycReviewRecords)
      .where(eq(schema.vendorKycReviewRecords.vendorId, row.vendor.id))
      .orderBy(desc(schema.vendorKycReviewRecords.createdAt));

    const history = await this.db
      .select()
      .from(schema.vendorApplicationHistory)
      .where(eq(schema.vendorApplicationHistory.applicationId, row.application.id))
      .orderBy(desc(schema.vendorApplicationHistory.createdAt));

    return {
      application: row.application,
      vendor: row.vendor,
      kycDocuments: docs.map((d) => toSafeKycDocumentView(d, 'admin')),
      kycReviews,
      history,
    };
  }

  async getAdminKycContent(documentId: string) {
    const [doc] = await this.db
      .select()
      .from(schema.vendorKycDocuments)
      .where(eq(schema.vendorKycDocuments.id, documentId))
      .limit(1);

    if (!doc || doc.uploadStatus !== 'UPLOADED') {
      throw new NotFoundException({
        code: 'KYC_DOCUMENT_NOT_FOUND',
        message: 'Uploaded KYC document not found',
      });
    }

    const buffer = await this.mediaStorage.getObjectBuffer(doc.objectKey, doc.bucket);
    return { mimeType: doc.mimeType, buffer };
  }

  async decideKycDocument(
    actor: AuthenticatedPrincipal,
    documentId: string,
    dto: AdminKycDocumentDecisionDto,
    ctx: VendorRequestMeta,
  ) {
    const [doc] = await this.db
      .select()
      .from(schema.vendorKycDocuments)
      .where(eq(schema.vendorKycDocuments.id, documentId))
      .limit(1);

    if (!doc) {
      throw new NotFoundException({
        code: 'KYC_DOCUMENT_NOT_FOUND',
        message: 'KYC document not found',
      });
    }

    if (doc.uploadStatus !== 'UPLOADED') {
      throw new ConflictException({
        code: 'KYC_DOCUMENT_NOT_UPLOADED',
        message: 'Cannot review a KYC document before upload completion',
      });
    }

    const targetStatus: KycDocumentVerificationStatus = dto.decision;
    if (!canTransitionKycDocument(doc.verificationStatus, targetStatus)) {
      throw new ConflictException({
        code: 'INVALID_KYC_REVIEW_TRANSITION',
        message: `Cannot transition KYC document from ${doc.verificationStatus} to ${targetStatus}`,
      });
    }

    const now = new Date();
    const [updated] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .update(schema.vendorKycDocuments)
        .set({
          verificationStatus: targetStatus,
          reviewerUserId: actor.userId,
          reviewReason: dto.reason ?? null,
          reviewedAt: now,
          updatedAt: now,
        })
        .where(eq(schema.vendorKycDocuments.id, documentId))
        .returning();

      await tx.insert(schema.vendorKycReviewRecords).values({
        documentId: doc.id,
        vendorId: doc.vendorId,
        reviewerUserId: actor.userId,
        fromStatus: doc.verificationStatus,
        toStatus: targetStatus,
        decision: dto.decision,
        reason: dto.reason ?? null,
      });

      await this.auditService.record(
        {
          actorUserId: actor.userId,
          actorRealm: actor.realm,
          action: `ADMIN_KYC_DOCUMENT_${dto.decision}`,
          targetType: 'vendor_kyc_document',
          targetId: doc.id,
          realm: actor.realm,
          vendorId: doc.vendorId,
          correlationId: ctx.correlationId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: {
            documentType: doc.documentType,
            fromStatus: doc.verificationStatus,
            toStatus: targetStatus,
            reason: dto.reason ?? null,
          },
        },
        tx,
      );

      return rows;
    });

    return toSafeKycDocumentView(updated!, 'admin');
  }

  async decideVendorApplication(
    actor: AuthenticatedPrincipal,
    applicationId: string,
    dto: AdminVendorApplicationDecisionDto,
    ctx: VendorRequestMeta,
  ) {
    const [application] = await this.db
      .select()
      .from(schema.vendorApplications)
      .where(eq(schema.vendorApplications.id, applicationId))
      .limit(1);

    if (!application) {
      throw new NotFoundException({
        code: 'APPLICATION_NOT_FOUND',
        message: 'Vendor application not found',
      });
    }

    if (application.applicantUserId === actor.userId) {
      throw new ConflictException({
        code: 'SELF_APPROVAL_FORBIDDEN',
        message: 'Applicants cannot review or approve their own vendor application',
      });
    }

    const toStatus: VendorApplicationStatus = dto.decision;
    if (!canTransitionApplication(application.status, toStatus)) {
      throw new ConflictException({
        code: 'INVALID_APPLICATION_TRANSITION',
        message: `Cannot transition application from ${application.status} to ${toStatus}`,
      });
    }

    if (toStatus === 'APPROVED') {
      const docs = await this.db
        .select()
        .from(schema.vendorKycDocuments)
        .where(eq(schema.vendorKycDocuments.applicationId, application.id));

      const uploadedDocs = docs.filter((d) => d.uploadStatus === 'UPLOADED');
      if (uploadedDocs.length === 0) {
        throw new UnprocessableEntityException({
          code: 'KYC_DOCUMENTS_REQUIRED_FOR_APPROVAL',
          message: 'Cannot approve vendor without uploaded, internally verified KYC documents',
        });
      }

      const latestByType = getLatestDocsByType(uploadedDocs);
      const unverifiedTypes = Array.from(latestByType.values())
        .filter((d) => d.verificationStatus !== 'VERIFIED_INTERNALLY')
        .map((d) => d.documentType);

      if (unverifiedTypes.length > 0) {
        throw new UnprocessableEntityException({
          code: 'KYC_DOCUMENTS_NOT_INTERNALLY_VERIFIED',
          message: `All latest uploaded KYC documents must be VERIFIED_INTERNALLY before approval (pending/rejected: ${unverifiedTypes.join(', ')})`,
        });
      }
    }

    const now = new Date();
    const vendorSlug =
      toStatus === 'APPROVED'
        ? application.publicStoreSlug ||
          `${normalizeSlug(application.businessDisplayName, application.vendorId)}-${application.vendorId.slice(0, 6)}`
        : undefined;

    try {
      const [updatedApp] = await this.db.transaction(async (tx) => {
        const rows = await tx
          .update(schema.vendorApplications)
          .set({
            status: toStatus,
            reviewedAt: now,
            reviewerUserId: actor.userId,
            rejectionReason:
              toStatus === 'REJECTED' || toStatus === 'NEEDS_CHANGES' ? (dto.reason ?? null) : null,
            updatedAt: now,
          })
          .where(eq(schema.vendorApplications.id, application.id))
          .returning();

        if (toStatus === 'APPROVED') {
          await tx
            .update(schema.vendors)
            .set({
              slug: vendorSlug,
              displayName: application.businessDisplayName,
              publicStoreName: application.businessDisplayName,
              legalName: application.legalBusinessName,
              businessType: application.businessType,
              ownerUserId: application.applicantUserId,
              approvedApplicationId: application.id,
              contactEmail: application.contactEmail,
              contactPhone: application.contactPhone,
              businessAddress: application.businessAddress,
              status: 'APPROVED',
              kycStatus: 'APPROVED',
              externalGovKycStatus: 'NOT_AVAILABLE_EXTERNAL_DEPENDENCY',
              approvedAt: now,
              updatedAt: now,
            })
            .where(eq(schema.vendors.id, application.vendorId));
        } else if (toStatus === 'REJECTED') {
          await tx
            .update(schema.vendors)
            .set({
              status: 'REJECTED',
              kycStatus: 'REJECTED',
              updatedAt: now,
            })
            .where(eq(schema.vendors.id, application.vendorId));
        } else if (toStatus === 'NEEDS_CHANGES') {
          await tx
            .update(schema.vendors)
            .set({
              status: 'ONBOARDING_PENDING',
              kycStatus: 'NEEDS_CHANGES',
              updatedAt: now,
            })
            .where(eq(schema.vendors.id, application.vendorId));
        } else if (toStatus === 'UNDER_REVIEW') {
          await tx
            .update(schema.vendors)
            .set({
              status: 'ONBOARDING_PENDING',
              kycStatus: 'PENDING_REVIEW',
              updatedAt: now,
            })
            .where(eq(schema.vendors.id, application.vendorId));
        }

        await tx.insert(schema.vendorApplicationHistory).values({
          applicationId: application.id,
          vendorId: application.vendorId,
          actorUserId: actor.userId,
          actorRealm: actor.realm,
          fromStatus: application.status,
          toStatus,
          action: `ADMIN_${dto.decision}`,
          reason: dto.reason ?? null,
          submissionVersion: application.submissionVersion,
        });

        await tx.insert(schema.outboxEvents).values({
          aggregateType: 'vendor',
          aggregateId: application.vendorId,
          eventType: `VENDOR_APPLICATION_${dto.decision}`,
          correlationId: ctx.correlationId ?? null,
          payload: {
            applicationId: application.id,
            vendorId: application.vendorId,
            fromStatus: application.status,
            toStatus,
          },
        });

        await this.auditService.record(
          {
            actorUserId: actor.userId,
            actorRealm: actor.realm,
            action: `ADMIN_VENDOR_APPLICATION_${dto.decision}`,
            targetType: 'vendor_application',
            targetId: application.id,
            realm: actor.realm,
            vendorId: application.vendorId,
            correlationId: ctx.correlationId,
            ipAddress: ctx.ipAddress,
            userAgent: ctx.userAgent,
            metadata: {
              fromStatus: application.status,
              toStatus,
              reason: dto.reason ?? null,
            },
          },
          tx,
        );

        return rows;
      });

      return updatedApp;
    } catch (err) {
      if (isPgUniqueViolation(err)) {
        throw new ConflictException({
          code: 'VENDOR_SLUG_CONFLICT',
          message: 'Public vendor store slug already exists',
        });
      }
      throw err;
    }
  }

  async listAdminVendors(statusFilter?: string) {
    const rows = await this.db
      .select()
      .from(schema.vendors)
      .where(statusFilter ? eq(schema.vendors.status, statusFilter) : undefined)
      .orderBy(desc(schema.vendors.updatedAt));
    return { items: rows };
  }

  async suspendVendor(
    actor: AuthenticatedPrincipal,
    vendorId: string,
    dto: AdminVendorLifecycleActionDto,
    ctx: VendorRequestMeta,
  ) {
    const [vendor] = await this.db
      .select()
      .from(schema.vendors)
      .where(eq(schema.vendors.id, vendorId))
      .limit(1);

    if (!vendor) {
      throw new NotFoundException({ code: 'VENDOR_NOT_FOUND', message: 'Vendor not found' });
    }
    if (vendor.status !== 'APPROVED') {
      throw new ConflictException({
        code: 'INVALID_VENDOR_LIFECYCLE_STATE',
        message: `Only APPROVED vendors can be suspended (current: ${vendor.status})`,
      });
    }

    const now = new Date();
    const [updated] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .update(schema.vendors)
        .set({
          status: 'SUSPENDED',
          suspendedReason: dto.reason,
          suspendedAt: now,
          updatedAt: now,
        })
        .where(eq(schema.vendors.id, vendorId))
        .returning();

      await tx.insert(schema.outboxEvents).values({
        aggregateType: 'vendor',
        aggregateId: vendorId,
        eventType: 'VENDOR_SUSPENDED',
        correlationId: ctx.correlationId ?? null,
        payload: { vendorId, reason: dto.reason },
      });

      await this.auditService.record(
        {
          actorUserId: actor.userId,
          actorRealm: actor.realm,
          action: 'ADMIN_VENDOR_SUSPENDED',
          targetType: 'vendor',
          targetId: vendorId,
          realm: actor.realm,
          vendorId,
          correlationId: ctx.correlationId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: { reason: dto.reason },
        },
        tx,
      );

      return rows;
    });

    return updated;
  }

  async reactivateVendor(
    actor: AuthenticatedPrincipal,
    vendorId: string,
    dto: AdminVendorLifecycleActionDto,
    ctx: VendorRequestMeta,
  ) {
    const [vendor] = await this.db
      .select()
      .from(schema.vendors)
      .where(eq(schema.vendors.id, vendorId))
      .limit(1);

    if (!vendor) {
      throw new NotFoundException({ code: 'VENDOR_NOT_FOUND', message: 'Vendor not found' });
    }
    if (vendor.status !== 'SUSPENDED' || vendor.kycStatus !== 'APPROVED') {
      throw new ConflictException({
        code: 'INVALID_VENDOR_LIFECYCLE_STATE',
        message: `Only SUSPENDED vendors with APPROVED KYC can be reactivated (status: ${vendor.status}, kyc: ${vendor.kycStatus})`,
      });
    }

    const now = new Date();
    const [updated] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .update(schema.vendors)
        .set({
          status: 'APPROVED',
          suspendedReason: null,
          suspendedAt: null,
          updatedAt: now,
        })
        .where(eq(schema.vendors.id, vendorId))
        .returning();

      await tx.insert(schema.outboxEvents).values({
        aggregateType: 'vendor',
        aggregateId: vendorId,
        eventType: 'VENDOR_REACTIVATED',
        correlationId: ctx.correlationId ?? null,
        payload: { vendorId, reason: dto.reason },
      });

      await this.auditService.record(
        {
          actorUserId: actor.userId,
          actorRealm: actor.realm,
          action: 'ADMIN_VENDOR_REACTIVATED',
          targetType: 'vendor',
          targetId: vendorId,
          realm: actor.realm,
          vendorId,
          correlationId: ctx.correlationId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: { reason: dto.reason },
        },
        tx,
      );

      return rows;
    });

    return updated;
  }
}
