import {
  type AnyPgColumn,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

export const outboxStatusEnum = pgEnum('outbox_status', [
  'PENDING',
  'PROCESSING',
  'PUBLISHED',
  'DEAD_LETTER',
]);

export const authRealmEnum = pgEnum('auth_realm', [
  'customer',
  'vendor',
  'admin',
  'delivery',
  'operations',
]);

export const userStatusEnum = pgEnum('user_status', [
  'PENDING_VERIFICATION',
  'ACTIVE',
  'SUSPENDED',
  'DEACTIVATED',
]);

export const scopeTypeEnum = pgEnum('scope_type', [
  'GLOBAL',
  'VENDOR',
  'STORE',
  'WAREHOUSE',
  'SELF',
]);

export const otpChannelEnum = pgEnum('otp_channel', ['email', 'sms']);

export const otpPurposeEnum = pgEnum('otp_purpose', ['verify_contact', 'login', 'password_reset']);

export const mfaStatusEnum = pgEnum('mfa_status', ['PENDING', 'ENABLED', 'DISABLED']);

export const locationTypeEnum = pgEnum('location_type', ['STORE', 'WAREHOUSE']);

export const outboxEvents = pgTable(
  'outbox_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    aggregateType: text('aggregate_type').notNull(),
    aggregateId: text('aggregate_id').notNull(),
    eventType: text('event_type').notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
    correlationId: text('correlation_id'),
    status: outboxStatusEnum('status').notNull().default('PENDING'),
    attempts: integer('attempts').notNull().default(0),
    availableAt: timestamp('available_at', { withTimezone: true }).notNull().defaultNow(),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_outbox_events_status_available').on(table.status, table.availableAt),
    index('idx_outbox_events_aggregate').on(table.aggregateType, table.aggregateId),
  ],
);

export const users = pgTable(
  'users',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    email: text('email'),
    phone: text('phone'),
    fullName: text('full_name').notNull(),
    passwordHash: text('password_hash').notNull(),
    status: userStatusEnum('status').notNull().default('PENDING_VERIFICATION'),
    verifiedAt: timestamp('verified_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('uq_users_email_active')
      .on(table.email)
      .where(sql`${table.email} IS NOT NULL AND ${table.deletedAt} IS NULL`),
    uniqueIndex('uq_users_phone_active')
      .on(table.phone)
      .where(sql`${table.phone} IS NOT NULL AND ${table.deletedAt} IS NULL`),
    check(
      'chk_users_contact_present',
      sql`${table.email} IS NOT NULL OR ${table.phone} IS NOT NULL`,
    ),
  ],
);

export const authSessions = pgTable(
  'auth_sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    realm: authRealmEnum('realm').notNull(),
    mfaVerifiedAt: timestamp('mfa_verified_at', { withTimezone: true }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    revocationReason: text('revocation_reason'),
    deviceMetadata: jsonb('device_metadata').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_auth_sessions_user_realm').on(table.userId, table.realm),
    index('idx_auth_sessions_expires').on(table.expiresAt),
  ],
);

export const refreshTokens = pgTable(
  'refresh_tokens',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    sessionId: uuid('session_id')
      .notNull()
      .references(() => authSessions.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull(),
    familyId: uuid('family_id').notNull(),
    parentTokenId: uuid('parent_token_id'),
    replacedByTokenId: uuid('replaced_by_token_id'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_refresh_tokens_hash').on(table.tokenHash),
    index('idx_refresh_tokens_family').on(table.familyId),
    index('idx_refresh_tokens_session').on(table.sessionId),
  ],
);

export const otpChallenges = pgTable(
  'otp_challenges',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
    realm: authRealmEnum('realm').notNull(),
    channel: otpChannelEnum('channel').notNull(),
    destination: text('destination').notNull(),
    purpose: otpPurposeEnum('purpose').notNull(),
    codeHash: text('code_hash').notNull(),
    attempts: integer('attempts').notNull().default(0),
    maxAttempts: integer('max_attempts').notNull().default(5),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    consumedAt: timestamp('consumed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_otp_challenges_dest_purpose').on(table.destination, table.purpose),
    check('chk_otp_attempts_nonnegative', sql`${table.attempts} >= 0`),
    check('chk_otp_max_attempts_positive', sql`${table.maxAttempts} > 0`),
  ],
);

export const adminMfaEnrollments = pgTable('admin_mfa_enrollments', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: 'cascade' }),
  totpSecretEncrypted: text('totp_secret_encrypted').notNull(),
  recoveryCodeHashes: jsonb('recovery_code_hashes').$type<string[]>().notNull(),
  status: mfaStatusEnum('status').notNull().default('PENDING'),
  enrolledAt: timestamp('enrolled_at', { withTimezone: true }).notNull().defaultNow(),
  verifiedAt: timestamp('verified_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const roles = pgTable('roles', {
  key: text('key').primaryKey(),
  realm: authRealmEnum('realm').notNull(),
  description: text('description').notNull(),
  requiresMfa: boolean('requires_mfa').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const permissions = pgTable('permissions', {
  key: text('key').primaryKey(),
  description: text('description').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const rolePermissions = pgTable(
  'role_permissions',
  {
    roleKey: text('role_key')
      .notNull()
      .references(() => roles.key, { onDelete: 'cascade' }),
    permissionKey: text('permission_key')
      .notNull()
      .references(() => permissions.key, { onDelete: 'cascade' }),
  },
  (table) => [primaryKey({ columns: [table.roleKey, table.permissionKey] })],
);

export const userRoleAssignments = pgTable(
  'user_role_assignments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    realm: authRealmEnum('realm').notNull(),
    roleKey: text('role_key')
      .notNull()
      .references(() => roles.key, { onDelete: 'restrict' }),
    scopeType: scopeTypeEnum('scope_type').notNull(),
    scopeId: uuid('scope_id'),
    attributes: jsonb('attributes').$type<Record<string, unknown>>(),
    grantedBy: uuid('granted_by').references(() => users.id, { onDelete: 'set null' }),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_user_role_assignments_user_realm').on(table.userId, table.realm),
    index('idx_user_role_assignments_scope').on(table.scopeType, table.scopeId),
    uniqueIndex('uq_active_role_assignment')
      .on(
        table.userId,
        table.realm,
        table.roleKey,
        table.scopeType,
        table.scopeId,
      )
      .where(sql`${table.revokedAt} IS NULL`),
  ],
);

export const kycStatusEnum = pgEnum('kyc_status', [
  'NOT_STARTED',
  'PENDING_REVIEW',
  'NEEDS_CHANGES',
  'APPROVED',
  'REJECTED',
]);

export const vendorApplicationStatusEnum = pgEnum('vendor_application_status', [
  'DRAFT',
  'SUBMITTED',
  'UNDER_REVIEW',
  'NEEDS_CHANGES',
  'APPROVED',
  'REJECTED',
]);

export const kycDocumentTypeEnum = pgEnum('kyc_document_type', [
  'BUSINESS_REGISTRATION',
  'TAX_CERTIFICATE_REF',
  'IDENTITY_PROOF_REF',
  'BANK_ACCOUNT_PROOF_REF',
  'ADDRESS_PROOF',
  'AUTHORIZED_SIGNATORY_LETTER',
]);

export const kycDocumentVerificationStatusEnum = pgEnum('kyc_document_verification_status', [
  'PENDING_REVIEW',
  'VERIFIED_INTERNALLY',
  'NEEDS_CHANGES',
  'REJECTED',
]);

export const vendorOfferModerationStatusEnum = pgEnum('vendor_offer_moderation_status', [
  'DRAFT',
  'PENDING_REVIEW',
  'APPROVED',
  'REJECTED',
  'NEEDS_CHANGES',
]);

export interface VendorAddressRecord {
  line1: string;
  line2?: string;
  city: string;
  state: string;
  postalCode: string;
  country: 'IN';
}

export const vendors = pgTable(
  'vendors',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    slug: text('slug'),
    displayName: text('display_name').notNull(),
    legalName: text('legal_name'),
    publicStoreName: text('public_store_name'),
    businessType: text('business_type'),
    ownerUserId: uuid('owner_user_id').references(() => users.id, { onDelete: 'set null' }),
    approvedApplicationId: uuid('approved_application_id'),
    contactEmail: text('contact_email'),
    contactPhone: text('contact_phone'),
    businessAddress: jsonb('business_address').$type<VendorAddressRecord>(),
    status: text('status').notNull().default('ONBOARDING_PENDING'),
    kycStatus: kycStatusEnum('kyc_status').notNull().default('NOT_STARTED'),
    externalGovKycStatus: text('external_gov_kyc_status')
      .notNull()
      .default('NOT_AVAILABLE_EXTERNAL_DEPENDENCY'),
    isDemo: boolean('is_demo').notNull().default(false),
    demoDisclaimer: text('demo_disclaimer'),
    suspendedReason: text('suspended_reason'),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    suspendedAt: timestamp('suspended_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_vendors_slug')
      .on(table.slug)
      .where(sql`${table.slug} IS NOT NULL`),
    index('idx_vendors_status').on(table.status, table.kycStatus),
  ],
);

export const vendorMemberships = pgTable(
  'vendor_memberships',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    vendorId: uuid('vendor_id')
      .notNull()
      .references(() => vendors.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    roleKey: text('role_key')
      .notNull()
      .references(() => roles.key, { onDelete: 'restrict' }),
    status: text('status').notNull().default('ACTIVE'),
    invitedByUserId: uuid('invited_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    invitedAt: timestamp('invited_at', { withTimezone: true }).notNull().defaultNow(),
    activatedAt: timestamp('activated_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    revokedByUserId: uuid('revoked_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_vendor_memberships_vendor_user').on(table.vendorId, table.userId),
    index('idx_vendor_memberships_user').on(table.userId),
  ],
);

export const locations = pgTable(
  'locations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    vendorId: uuid('vendor_id').references(() => vendors.id, { onDelete: 'set null' }),
    code: text('code').notNull().unique(),
    name: text('name').notNull(),
    locationType: locationTypeEnum('location_type').notNull(),
    status: text('status').notNull().default('ACTIVE'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_locations_vendor').on(table.vendorId)],
);

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    actorUserId: uuid('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
    actorRealm: authRealmEnum('actor_realm'),
    action: text('action').notNull(),
    targetType: text('target_type').notNull(),
    targetId: text('target_id'),
    realm: authRealmEnum('realm'),
    vendorId: uuid('vendor_id'),
    correlationId: text('correlation_id'),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    metadataRedacted: jsonb('metadata_redacted').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_audit_logs_actor').on(table.actorUserId, table.createdAt),
    index('idx_audit_logs_action').on(table.action, table.createdAt),
    index('idx_audit_logs_vendor').on(table.vendorId, table.createdAt),
  ],
);

// Phase 3 — Product Catalog, Variants, Attribute Schemas, Media Pipeline & Moderation

export const catalogStatusEnum = pgEnum('catalog_status', ['ACTIVE', 'INACTIVE']);

export const moderationStatusEnum = pgEnum('moderation_status', [
  'DRAFT',
  'PENDING_REVIEW',
  'APPROVED',
  'REJECTED',
  'ARCHIVED',
]);

export const publicationStatusEnum = pgEnum('publication_status', ['UNPUBLISHED', 'PUBLISHED']);

export const mediaUploadStatusEnum = pgEnum('media_upload_status', [
  'PENDING_UPLOAD',
  'UPLOADED',
  'FAILED',
]);

export const moderationDecisionEnum = pgEnum('moderation_decision', [
  'APPROVED',
  'REJECTED',
  'REQUEST_CHANGES',
  'ARCHIVED',
]);

export interface CategoryAttributeDefinition {
  key: string;
  label: string;
  type: 'string' | 'number' | 'enum' | 'boolean';
  required: boolean;
  level: 'product' | 'variant';
  enumValues?: string[];
  unit?: string;
}

export const categories = pgTable(
  'categories',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    parentId: uuid('parent_id').references((): AnyPgColumn => categories.id, {
      onDelete: 'restrict',
    }),
    slug: text('slug').notNull().unique(),
    name: text('name').notNull(),
    description: text('description'),
    status: catalogStatusEnum('status').notNull().default('ACTIVE'),
    isRegulated: boolean('is_regulated').notNull().default(false),
    isDemo: boolean('is_demo').notNull().default(false),
    displayOrder: integer('display_order').notNull().default(0),
    seoTitle: text('seo_title'),
    seoDescription: text('seo_description'),
    attributeSchema: jsonb('attribute_schema')
      .$type<CategoryAttributeDefinition[]>()
      .notNull()
      .default([]),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_categories_parent_order').on(table.parentId, table.displayOrder),
    index('idx_categories_status').on(table.status, table.isRegulated),
    check(
      'chk_categories_no_self_parent',
      sql`${table.parentId} IS NULL OR ${table.parentId} <> ${table.id}`,
    ),
  ],
);

export const brands = pgTable(
  'brands',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    slug: text('slug').notNull().unique(),
    name: text('name').notNull(),
    description: text('description'),
    logoObjectKey: text('logo_object_key'),
    status: catalogStatusEnum('status').notNull().default('ACTIVE'),
    isDemo: boolean('is_demo').notNull().default(false),
    demoDisclaimer: text('demo_disclaimer'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_brands_status').on(table.status)],
);

export const products = pgTable(
  'products',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    slug: text('slug').notNull().unique(),
    name: text('name').notNull(),
    description: text('description').notNull(),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'restrict' }),
    brandId: uuid('brand_id')
      .notNull()
      .references(() => brands.id, { onDelete: 'restrict' }),
    submittedByUserId: uuid('submitted_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    submittedByVendorId: uuid('submitted_by_vendor_id').references(() => vendors.id, {
      onDelete: 'set null',
    }),
    moderationStatus: moderationStatusEnum('moderation_status').notNull().default('DRAFT'),
    publicationStatus: publicationStatusEnum('publication_status').notNull().default('UNPUBLISHED'),
    isDemo: boolean('is_demo').notNull().default(false),
    demoLabel: text('demo_label'),
    attributes: jsonb('attributes').$type<Record<string, unknown>>().notNull().default({}),
    searchKeywords: text('search_keywords'),
    lastModeratedBy: uuid('last_moderated_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    lastModeratedAt: timestamp('last_moderated_at', { withTimezone: true }),
    rejectionReason: text('rejection_reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_products_public_lookup').on(
      table.moderationStatus,
      table.publicationStatus,
      table.categoryId,
      table.brandId,
    ),
    index('idx_products_vendor').on(table.submittedByVendorId),
    check(
      'chk_products_published_requires_approved',
      sql`${table.publicationStatus} <> 'PUBLISHED' OR ${table.moderationStatus} = 'APPROVED'`,
    ),
  ],
);

export const productVariants = pgTable(
  'product_variants',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    sku: text('sku').notNull().unique(),
    title: text('title').notNull(),
    attributes: jsonb('attributes').$type<Record<string, unknown>>().notNull().default({}),
    barcode: text('barcode'),
    weightGrams: integer('weight_grams'),
    displayOrder: integer('display_order').notNull().default(0),
    status: catalogStatusEnum('status').notNull().default('ACTIVE'),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_product_variants_product').on(table.productId, table.displayOrder),
    check('chk_product_variants_weight_positive', sql`${table.weightGrams} IS NULL OR ${table.weightGrams} > 0`),
  ],
);

export const mediaAssets = pgTable(
  'media_assets',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    productId: uuid('product_id').references(() => products.id, { onDelete: 'cascade' }),
    uploadedByUserId: uuid('uploaded_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    vendorId: uuid('vendor_id').references(() => vendors.id, { onDelete: 'set null' }),
    storageProvider: text('storage_provider').notNull(),
    bucket: text('bucket').notNull(),
    objectKey: text('object_key').notNull().unique(),
    mimeType: text('mime_type').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    checksumSha256: text('checksum_sha256'),
    widthPx: integer('width_px'),
    heightPx: integer('height_px'),
    altText: text('alt_text').notNull(),
    provenanceSource: text('provenance_source').notNull(),
    rightsLicenseBasis: text('rights_license_basis').notNull(),
    uploadStatus: mediaUploadStatusEnum('upload_status').notNull().default('PENDING_UPLOAD'),
    moderationStatus: moderationStatusEnum('moderation_status').notNull().default('PENDING_REVIEW'),
    displayOrder: integer('display_order').notNull().default(0),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_media_assets_product_order').on(
      table.productId,
      table.moderationStatus,
      table.uploadStatus,
      table.displayOrder,
    ),
    check('chk_media_assets_size_nonnegative', sql`${table.sizeBytes} >= 0`),
  ],
);

export const catalogModerationRecords = pgTable(
  'catalog_moderation_records',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    moderatorUserId: uuid('moderator_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    fromStatus: moderationStatusEnum('from_status').notNull(),
    toStatus: moderationStatusEnum('to_status').notNull(),
    decision: moderationDecisionEnum('decision').notNull(),
    reason: text('reason'),
    attributeValidationSnapshot: jsonb('attribute_validation_snapshot').$type<
      Record<string, unknown>
    >(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_catalog_moderation_product').on(table.productId, table.createdAt)],
);

// Phase 4 — Vendor Applications, Private KYC Documents, Staff Lifecycle, Offers & Ranking

export const vendorApplications = pgTable(
  'vendor_applications',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    vendorId: uuid('vendor_id')
      .notNull()
      .references(() => vendors.id, { onDelete: 'cascade' }),
    applicantUserId: uuid('applicant_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    businessDisplayName: text('business_display_name').notNull(),
    legalBusinessName: text('legal_business_name').notNull(),
    businessType: text('business_type').notNull(),
    publicStoreSlug: text('public_store_slug'),
    contactEmail: text('contact_email').notNull(),
    contactPhone: text('contact_phone').notNull(),
    businessAddress: jsonb('business_address').$type<VendorAddressRecord>().notNull(),
    notes: text('notes'),
    status: vendorApplicationStatusEnum('status').notNull().default('DRAFT'),
    submissionVersion: integer('submission_version').notNull().default(0),
    submittedAt: timestamp('submitted_at', { withTimezone: true }),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    reviewerUserId: uuid('reviewer_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    rejectionReason: text('rejection_reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_vendor_applications_vendor').on(table.vendorId),
    index('idx_vendor_applications_applicant').on(table.applicantUserId),
    index('idx_vendor_applications_status').on(table.status, table.updatedAt),
  ],
);

export const vendorApplicationHistory = pgTable(
  'vendor_application_history',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    applicationId: uuid('application_id')
      .notNull()
      .references(() => vendorApplications.id, { onDelete: 'cascade' }),
    vendorId: uuid('vendor_id')
      .notNull()
      .references(() => vendors.id, { onDelete: 'cascade' }),
    actorUserId: uuid('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
    actorRealm: authRealmEnum('actor_realm').notNull(),
    fromStatus: vendorApplicationStatusEnum('from_status').notNull(),
    toStatus: vendorApplicationStatusEnum('to_status').notNull(),
    action: text('action').notNull(),
    reason: text('reason'),
    submissionVersion: integer('submission_version').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_vendor_application_history_app').on(table.applicationId, table.createdAt)],
);

export const vendorKycDocuments = pgTable(
  'vendor_kyc_documents',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    applicationId: uuid('application_id')
      .notNull()
      .references(() => vendorApplications.id, { onDelete: 'cascade' }),
    vendorId: uuid('vendor_id')
      .notNull()
      .references(() => vendors.id, { onDelete: 'cascade' }),
    uploadedByUserId: uuid('uploaded_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    documentType: kycDocumentTypeEnum('document_type').notNull(),
    storageProvider: text('storage_provider').notNull(),
    bucket: text('bucket').notNull(),
    objectKey: text('object_key').notNull().unique(),
    mimeType: text('mime_type').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    checksumSha256: text('checksum_sha256'),
    uploadStatus: mediaUploadStatusEnum('upload_status').notNull().default('PENDING_UPLOAD'),
    verificationStatus: kycDocumentVerificationStatusEnum('verification_status')
      .notNull()
      .default('PENDING_REVIEW'),
    externalVerificationStatus: text('external_verification_status')
      .notNull()
      .default('NOT_AVAILABLE_EXTERNAL_DEPENDENCY'),
    version: integer('version').notNull().default(1),
    notes: text('notes'),
    reviewerUserId: uuid('reviewer_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    reviewReason: text('review_reason'),
    submittedAt: timestamp('submitted_at', { withTimezone: true }),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_vendor_kyc_docs_application').on(
      table.applicationId,
      table.documentType,
      table.version,
    ),
    index('idx_vendor_kyc_docs_vendor').on(table.vendorId, table.verificationStatus),
  ],
);

export const vendorKycReviewRecords = pgTable(
  'vendor_kyc_review_records',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    documentId: uuid('document_id')
      .notNull()
      .references(() => vendorKycDocuments.id, { onDelete: 'cascade' }),
    vendorId: uuid('vendor_id')
      .notNull()
      .references(() => vendors.id, { onDelete: 'cascade' }),
    reviewerUserId: uuid('reviewer_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    fromStatus: kycDocumentVerificationStatusEnum('from_status').notNull(),
    toStatus: kycDocumentVerificationStatusEnum('to_status').notNull(),
    decision: text('decision').notNull(),
    reason: text('reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_vendor_kyc_reviews_doc').on(table.documentId, table.createdAt)],
);

export const vendorOffers = pgTable(
  'vendor_offers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    vendorId: uuid('vendor_id')
      .notNull()
      .references(() => vendors.id, { onDelete: 'cascade' }),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    productVariantId: uuid('product_variant_id')
      .notNull()
      .references(() => productVariants.id, { onDelete: 'cascade' }),
    createdByUserId: uuid('created_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    sellerSku: text('seller_sku').notNull(),
    currency: text('currency').notNull().default('INR'),
    pricePaise: integer('price_paise').notNull(),
    compareAtPricePaise: integer('compare_at_price_paise'),
    conditionNote: text('condition_note'),
    dispatchHandlingDays: integer('dispatch_handling_days'),
    status: catalogStatusEnum('status').notNull().default('ACTIVE'),
    moderationStatus: vendorOfferModerationStatusEnum('moderation_status')
      .notNull()
      .default('DRAFT'),
    rejectionReason: text('rejection_reason'),
    isDemo: boolean('is_demo').notNull().default(false),
    submittedAt: timestamp('submitted_at', { withTimezone: true }),
    lastModeratedBy: uuid('last_moderated_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    lastModeratedAt: timestamp('last_moderated_at', { withTimezone: true }),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_vendor_offers_vendor_variant').on(table.vendorId, table.productVariantId),
    index('idx_vendor_offers_variant_public').on(
      table.productVariantId,
      table.moderationStatus,
      table.status,
      table.pricePaise,
    ),
    index('idx_vendor_offers_vendor').on(table.vendorId, table.moderationStatus),
    check('chk_vendor_offers_currency_inr', sql`${table.currency} = 'INR'`),
    check('chk_vendor_offers_price_positive', sql`${table.pricePaise} > 0`),
    check(
      'chk_vendor_offers_compare_ge_price',
      sql`${table.compareAtPricePaise} IS NULL OR ${table.compareAtPricePaise} >= ${table.pricePaise}`,
    ),
  ],
);

export const vendorOfferModerationRecords = pgTable(
  'vendor_offer_moderation_records',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    offerId: uuid('offer_id')
      .notNull()
      .references(() => vendorOffers.id, { onDelete: 'cascade' }),
    vendorId: uuid('vendor_id')
      .notNull()
      .references(() => vendors.id, { onDelete: 'cascade' }),
    moderatorUserId: uuid('moderator_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    fromStatus: vendorOfferModerationStatusEnum('from_status').notNull(),
    toStatus: vendorOfferModerationStatusEnum('to_status').notNull(),
    decision: text('decision').notNull(),
    reason: text('reason'),
    pricePaiseSnapshot: integer('price_paise_snapshot').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_vendor_offer_moderation_offer').on(table.offerId, table.createdAt)],
);
