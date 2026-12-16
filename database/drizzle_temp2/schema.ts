import {
  type AnyPgColumn,
  boolean,
  check,
  date,
  decimal,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  time,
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

export const movementTypeEnum = pgEnum('movement_type', [
  'RECEIVING',
  'PUT_AWAY',
  'PICK',
  'PACK',
  'TRANSFER_OUT',
  'TRANSFER_IN',
  'ADJUSTMENT',
  'DAMAGE',
  'RETURN',
  'CYCLE_COUNT',
]);

export const reservationStatusEnum = pgEnum('reservation_status', [
  'ACTIVE',
  'CONFIRMED',
  'RELEASED',
  'EXPIRED',
]);

export const transferStatusEnum = pgEnum('transfer_status', [
  'PENDING',
  'IN_TRANSIT',
  'RECEIVED',
  'CANCELLED',
]);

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


export const warehouses = pgTable(
  'warehouses',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    vendorId: uuid('vendor_id').references(() => vendors.id, { onDelete: 'set null' }),
    code: text('code').notNull().unique(),
    name: text('name').notNull(),
    address: jsonb('address').$type<VendorAddressRecord>(),
    latitude: decimal('latitude', { precision: 10, scale: 8 }),
    longitude: decimal('longitude', { precision: 11, scale: 8 }),
    status: text('status').notNull().default('ACTIVE'),
    operatingHours: jsonb('operating_hours'),
    capacityKg: decimal('capacity_kg', { precision: 12, scale: 3 }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_warehouses_vendor').on(table.vendorId),
    index('idx_warehouses_status').on(table.status),
  ],
);

export const stores = pgTable(
  'stores',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    warehouseId: uuid('warehouse_id').references(() => warehouses.id, { onDelete: 'set null' }),
    code: text('code').notNull().unique(),
    name: text('name').notNull(),
    address: jsonb('address').$type<VendorAddressRecord>(),
    latitude: decimal('latitude', { precision: 10, scale: 8 }),
    longitude: decimal('longitude', { precision: 11, scale: 8 }),
    serviceZonePolygon: text('service_zone_polygon'),
    operatingHours: jsonb('operating_hours'),
    pickingCapacityPerHour: integer('picking_capacity_per_hour'),
    packingCapacityPerHour: integer('packing_capacity_per_hour'),
    status: text('status').notNull().default('ACTIVE'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_stores_warehouse').on(table.warehouseId),
    index('idx_stores_status').on(table.status),
  ],
);

export const inventoryBalances = pgTable(
  'inventory_balances',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    locationId: uuid('location_id').notNull(),
    locationType: locationTypeEnum('location_type').notNull(),
    productVariantId: uuid('product_variant_id')
      .notNull()
      .references(() => productVariants.id, { onDelete: 'restrict' }),
    onHand: integer('on_hand').notNull().default(0),
    reserved: integer('reserved').notNull().default(0),
    safetyStock: integer('safety_stock').notNull().default(0),
    damaged: integer('damaged').notNull().default(0),
    inTransit: integer('in_transit').notNull().default(0),
    lastMovementAt: timestamp('last_movement_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_inventory_balances_location_variant').on(table.locationId, table.locationType, table.productVariantId),
    index('idx_inventory_balances_location').on(table.locationId, table.locationType),
    index('idx_inventory_balances_variant').on(table.productVariantId),
    index('idx_inventory_balances_low_stock').on(table.productVariantId, table.onHand, table.reserved).where(sql`${table.onHand} - ${table.reserved} <= ${table.safetyStock}`),
    check('chk_inventory_balances_on_hand_nonnegative', sql`${table.onHand} >= 0`),
    check('chk_inventory_balances_reserved_nonnegative', sql`${table.reserved} >= 0`),
    check('chk_inventory_balances_reserved_le_on_hand', sql`${table.reserved} <= ${table.onHand}`),
    check('chk_inventory_balances_safety_stock_nonnegative', sql`${table.safetyStock} >= 0`),
    check('chk_inventory_balances_damaged_nonnegative', sql`${table.damaged} >= 0`),
    check('chk_inventory_balances_in_transit_nonnegative', sql`${table.inTransit} >= 0`),
  ],
);

export const inventoryMovements = pgTable(
  'inventory_movements',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    inventoryBalanceId: uuid('inventory_balance_id')
      .notNull()
      .references(() => inventoryBalances.id, { onDelete: 'restrict' }),
    movementType: movementTypeEnum('movement_type').notNull(),
    quantity: integer('quantity').notNull(),
    referenceType: text('reference_type'),
    referenceId: uuid('reference_id'),
    batchNumber: text('batch_number'),
    expiryDate: timestamp('expiry_date', { withTimezone: true }),
    reason: text('reason'),
    performedBy: uuid('performed_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_inventory_movements_balance').on(table.inventoryBalanceId, table.createdAt),
    index('idx_inventory_movements_reference').on(table.referenceType, table.referenceId),
    index('idx_inventory_movements_type').on(table.movementType, table.createdAt),
  ],
);

export const inventoryReservations = pgTable(
  'inventory_reservations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    inventoryBalanceId: uuid('inventory_balance_id')
      .notNull()
      .references(() => inventoryBalances.id, { onDelete: 'restrict' }),
    orderId: uuid('order_id'),
    orderItemId: uuid('order_item_id'),
    quantity: integer('quantity').notNull(),
    status: reservationStatusEnum('status').notNull().default('ACTIVE'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
    releasedAt: timestamp('released_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_inventory_reservations_balance').on(table.inventoryBalanceId, table.status),
    index('idx_inventory_reservations_order').on(table.orderId),
    index('idx_inventory_reservations_expires').on(table.expiresAt).where(sql`${table.status} = 'ACTIVE'`),
    check('chk_inventory_reservations_quantity_positive', sql`${table.quantity} > 0`),
  ],
);

export const stockTransfers = pgTable(
  'stock_transfers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    fromLocationId: uuid('from_location_id').notNull(),
    fromLocationType: locationTypeEnum('from_location_type').notNull(),
    toLocationId: uuid('to_location_id').notNull(),
    toLocationType: locationTypeEnum('to_location_type').notNull(),
    status: transferStatusEnum('status').notNull().default('PENDING'),
    requestedBy: uuid('requested_by').references(() => users.id, { onDelete: 'set null' }),
    receivedBy: uuid('received_by').references(() => users.id, { onDelete: 'set null' }),
    requestedAt: timestamp('requested_at', { withTimezone: true }).notNull().defaultNow(),
    shippedAt: timestamp('shipped_at', { withTimezone: true }),
    receivedAt: timestamp('received_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_stock_transfers_from').on(table.fromLocationId, table.fromLocationType, table.status),
    index('idx_stock_transfers_to').on(table.toLocationId, table.toLocationType, table.status),
    index('idx_stock_transfers_status').on(table.status, table.requestedAt),
  ],
);

export const stockTransferItems = pgTable(
  'stock_transfer_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    transferId: uuid('transfer_id')
      .notNull()
      .references(() => stockTransfers.id, { onDelete: 'cascade' }),
    productVariantId: uuid('product_variant_id')
      .notNull()
      .references(() => productVariants.id, { onDelete: 'restrict' }),
    quantity: integer('quantity').notNull(),
    receivedQuantity: integer('received_quantity').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_stock_transfer_items_transfer_variant').on(table.transferId, table.productVariantId),
    index('idx_stock_transfer_items_transfer').on(table.transferId),
    index('idx_stock_transfer_items_variant').on(table.productVariantId),
    check('chk_stock_transfer_items_quantity_positive', sql`${table.quantity} > 0`),
    check('chk_stock_transfer_items_received_le_quantity', sql`${table.receivedQuantity} <= ${table.quantity}`),
    check('chk_stock_transfer_items_received_nonnegative', sql`${table.receivedQuantity} >= 0`),
  ],
);

// Phase 6 — Cart, Checkout, Promotions, Orders, Returns

export const cartStatusEnum = pgEnum('cart_status', ['ACTIVE', 'ABANDONED', 'CONVERTED', 'EXPIRED']);

export const checkoutSessionStatusEnum = pgEnum('checkout_session_status', [
  'DRAFT',
  'PENDING_PAYMENT',
  'PAYMENT_FAILED',
  'CONFIRMED',
  'CANCELLED',
  'EXPIRED',
]);

export const orderStatusEnum = pgEnum('order_status', [
  'PENDING',
  'CONFIRMED',
  'PROCESSING',
  'PACKED',
  'SHIPPED',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED',
  'RETURNED',
  'REFUNDED',
]);

export const vendorOrderStatusEnum = pgEnum('vendor_order_status', [
  'PENDING',
  'ACCEPTED',
  'REJECTED',
  'READY_TO_SHIP',
  'SHIPPED',
  'DELIVERED',
  'CANCELLED',
  'RETURNED',
]);

export const fulfilmentOrderStatusEnum = pgEnum('fulfilment_order_status', [
  'PENDING',
  'PICKING',
  'PACKED',
  'HANDOVER',
  'IN_TRANSIT',
  'DELIVERED',
  'FAILED',
  'RETURNED',
]);

export const couponTypeEnum = pgEnum('coupon_type', [
  'PERCENTAGE_OFF',
  'FLAT_AMOUNT_OFF',
  'FREE_SHIPPING',
  'BUY_X_GET_Y',
]);

export const promotionStatusEnum = pgEnum('promotion_status', [
  'DRAFT',
  'SCHEDULED',
  'ACTIVE',
  'PAUSED',
  'EXPIRED',
  'EXHAUSTED',
]);

export const returnStatusEnum = pgEnum('return_status', [
  'REQUESTED',
  'APPROVED',
  'REJECTED',
  'RECEIVED',
  'INSPECTED',
  'REFUNDED',
  'REJECTED',
]);

export const carts = pgTable(
  'carts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
    sessionId: uuid('session_id'),
    status: cartStatusEnum('status').notNull().default('ACTIVE'),
    currency: text('currency').notNull().default('INR'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_carts_user').on(table.userId),
    index('idx_carts_session').on(table.sessionId),
    index('idx_carts_status_expires').on(table.status, table.expiresAt),
  ],
);

export const cartItems = pgTable(
  'cart_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    cartId: uuid('cart_id')
      .notNull()
      .references(() => carts.id, { onDelete: 'cascade' }),
    productVariantId: uuid('product_variant_id')
      .notNull()
      .references(() => productVariants.id, { onDelete: 'restrict' }),
    quantity: integer('quantity').notNull(),
    unitPricePaise: integer('unit_price_paise').notNull(),
    compareAtPricePaise: integer('compare_at_price_paise'),
    sellerId: uuid('seller_id').references(() => vendors.id, { onDelete: 'set null' }),
    fulfilmentType: text('fulfilment_type').notNull().default('STANDARD'),
    storeId: uuid('store_id').references(() => stores.id, { onDelete: 'set null' }),
    addedAt: timestamp('added_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_cart_items_cart_variant_seller_fulfilment').on(
      table.cartId,
      table.productVariantId,
      table.sellerId,
      table.fulfilmentType,
      table.storeId,
    ),
    index('idx_cart_items_cart').on(table.cartId),
    index('idx_cart_items_variant').on(table.productVariantId),
    check('chk_cart_items_quantity_positive', sql`${table.quantity} > 0`),
  ],
);

export const checkoutSessions = pgTable(
  'checkout_sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    cartId: uuid('cart_id')
      .notNull()
      .references(() => carts.id, { onDelete: 'restrict' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    idempotencyKey: text('idempotency_key').notNull(),
    status: checkoutSessionStatusEnum('status').notNull().default('DRAFT'),
    currency: text('currency').notNull().default('INR'),
    shippingAddress: jsonb('shipping_address').$type<Record<string, unknown>>().notNull(),
    billingAddress: jsonb('billing_address').$type<Record<string, unknown>>(),
    subtotalPaise: integer('subtotal_paise').notNull(),
    discountPaise: integer('discount_paise').notNull().default(0),
    shippingPaise: integer('shipping_paise').notNull().default(0),
    taxPaise: integer('tax_paise').notNull().default(0),
    totalPaise: integer('total_paise').notNull(),
    couponCode: text('coupon_code'),
    couponId: uuid('coupon_id').references(() => coupons.id, { onDelete: 'set null' }),
    shippingMethod: text('shipping_method'),
    shippingEstimateDays: integer('shipping_estimate_days'),
    paymentIntentId: uuid('payment_intent_id'),
    paymentMethod: text('payment_method'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_checkout_sessions_idempotency').on(table.idempotencyKey),
    index('idx_checkout_sessions_user').on(table.userId),
    index('idx_checkout_sessions_status').on(table.status, table.expiresAt),
    check('chk_checkout_sessions_subtotal_nonnegative', sql`${table.subtotalPaise} >= 0`),
    check('chk_checkout_sessions_discount_nonnegative', sql`${table.discountPaise} >= 0`),
    check('chk_checkout_sessions_total_nonnegative', sql`${table.totalPaise} >= 0`),
  ],
);

export const quoteLines = pgTable(
  'quote_lines',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    checkoutSessionId: uuid('checkout_session_id')
      .notNull()
      .references(() => checkoutSessions.id, { onDelete: 'cascade' }),
    cartItemId: uuid('cart_item_id')
      .notNull()
      .references(() => cartItems.id, { onDelete: 'restrict' }),
    productVariantId: uuid('product_variant_id')
      .notNull()
      .references(() => productVariants.id, { onDelete: 'restrict' }),
    sellerId: uuid('seller_id').references(() => vendors.id, { onDelete: 'set null' }),
    fulfilmentType: text('fulfilment_type').notNull(),
    storeId: uuid('store_id').references(() => stores.id, { onDelete: 'set null' }),
    quantity: integer('quantity').notNull(),
    unitPricePaise: integer('unit_price_paise').notNull(),
    compareAtPricePaise: integer('compare_at_price_paise'),
    lineSubtotalPaise: integer('line_subtotal_paise').notNull(),
    lineDiscountPaise: integer('line_discount_paise').notNull().default(0),
    lineTaxPaise: integer('line_tax_paise').notNull().default(0),
    shippingPaise: integer('shipping_paise').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_quote_lines_session').on(table.checkoutSessionId),
    index('idx_quote_lines_variant').on(table.productVariantId),
    check('chk_quote_lines_quantity_positive', sql`${table.quantity} > 0`),
  ],
);

export const coupons = pgTable(
  'coupons',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    code: text('code').notNull(),
    name: text('name').notNull(),
    description: text('description'),
    type: couponTypeEnum('type').notNull(),
    valuePaise: integer('value_paise'),
    valuePercent: integer('value_percent'),
    maxDiscountPaise: integer('max_discount_paise'),
    minOrderPaise: integer('min_order_paise').notNull().default(0),
    maxUsesTotal: integer('max_uses_total'),
    maxUsesPerUser: integer('max_uses_per_user').notNull().default(1),
    usedCount: integer('used_count').notNull().default(0),
    validFrom: timestamp('valid_from', { withTimezone: true }).notNull().defaultNow(),
    validUntil: timestamp('valid_until', { withTimezone: true }),
    status: promotionStatusEnum('status').notNull().default('DRAFT'),
    applicableVendorIds: jsonb('applicable_vendor_ids').$type<string[]>(),
    applicableCategoryIds: jsonb('applicable_category_ids').$type<string[]>(),
    applicableVariantIds: jsonb('applicable_variant_ids').$type<string[]>(),
    stackable: boolean('stackable').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_coupons_code').on(table.code),
    index('idx_coupons_status_valid').on(table.status, table.validFrom, table.validUntil),
  ],
);

export const couponRedemptions = pgTable(
  'coupon_redemptions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    couponId: uuid('coupon_id')
      .notNull()
      .references(() => coupons.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    checkoutSessionId: uuid('checkout_session_id')
      .notNull()
      .references(() => checkoutSessions.id, { onDelete: 'restrict' }),
    discountPaise: integer('discount_paise').notNull(),
    redeemedAt: timestamp('redeemed_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_coupon_redemptions_coupon_session').on(table.couponId, table.checkoutSessionId),
    index('idx_coupon_redemptions_coupon').on(table.couponId),
    index('idx_coupon_redemptions_user').on(table.userId),
    check('chk_coupon_redemptions_discount_nonnegative', sql`${table.discountPaise} >= 0`),
  ],
);

export const campaigns = pgTable(
  'campaigns',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: text('name').notNull(),
    description: text('description'),
    startAt: timestamp('start_at', { withTimezone: true }).notNull(),
    endAt: timestamp('end_at', { withTimezone: true }),
    budgetPaise: integer('budget_paise'),
    spentPaise: integer('spent_paise').notNull().default(0),
    status: promotionStatusEnum('status').notNull().default('DRAFT'),
    couponIds: jsonb('coupon_ids').$type<string[]>(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_campaigns_status').on(table.status, table.startAt, table.endAt),
  ],
);

export const orders = pgTable(
  'orders',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    orderNumber: text('order_number').notNull(),
    status: orderStatusEnum('status').notNull().default('PENDING'),
    currency: text('currency').notNull().default('INR'),
    shippingAddress: jsonb('shipping_address').$type<Record<string, unknown>>().notNull(),
    billingAddress: jsonb('billing_address').$type<Record<string, unknown>>(),
    subtotalPaise: integer('subtotal_paise').notNull(),
    discountPaise: integer('discount_paise').notNull().default(0),
    shippingPaise: integer('shipping_paise').notNull().default(0),
    taxPaise: integer('tax_paise').notNull().default(0),
    totalPaise: integer('total_paise').notNull(),
    couponCode: text('coupon_code'),
    couponId: uuid('coupon_id').references(() => coupons.id, { onDelete: 'set null' }),
    discountPaiseBreakdown: jsonb('discount_paise_breakdown').$type<Record<string, number>>(),
    shippingMethod: text('shipping_method'),
    shippingEstimateDays: integer('shipping_estimate_days'),
    paymentIntentId: uuid('payment_intent_id'),
    paymentMethod: text('payment_method'),
    paymentStatus: text('payment_status').notNull().default('PENDING'),
    paidAt: timestamp('paid_at', { withTimezone: true }),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    cancelReason: text('cancel_reason'),
    idempotencyKey: text('idempotency_key').notNull(),
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_orders_number').on(table.orderNumber),
    uniqueIndex('uq_orders_idempotency').on(table.idempotencyKey),
    index('idx_orders_user').on(table.userId),
    index('idx_orders_status').on(table.status, table.createdAt),
    index('idx_orders_payment_intent').on(table.paymentIntentId),
    check('chk_orders_subtotal_nonnegative', sql`${table.subtotalPaise} >= 0`),
    check('chk_orders_total_nonnegative', sql`${table.totalPaise} >= 0`),
  ],
);

export const vendorOrders = pgTable(
  'vendor_orders',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    vendorId: uuid('vendor_id')
      .notNull()
      .references(() => vendors.id, { onDelete: 'restrict' }),
    status: vendorOrderStatusEnum('status').notNull().default('PENDING'),
    subtotalPaise: integer('subtotal_paise').notNull(),
    commissionPaise: integer('commission_paise').notNull().default(0),
    taxPaise: integer('tax_paise').notNull().default(0),
    shippingPaise: integer('shipping_paise').notNull().default(0),
    totalPaise: integer('total_paise').notNull(),
    commissionRateBps: integer('commission_rate_bps').notNull().default(0),
    commissionRuleId: uuid('commission_rule_id'),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }),
    rejectedAt: timestamp('rejected_at', { withTimezone: true }),
    readyToShipAt: timestamp('ready_to_ship_at', { withTimezone: true }),
    shippedAt: timestamp('shipped_at', { withTimezone: true }),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    cancelReason: text('cancel_reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_vendor_orders_order_vendor').on(table.orderId, table.vendorId),
    index('idx_vendor_orders_order').on(table.orderId),
    index('idx_vendor_orders_vendor').on(table.vendorId, table.status),
    check('chk_vendor_orders_subtotal_nonnegative', sql`${table.subtotalPaise} >= 0`),
    check('chk_vendor_orders_total_nonnegative', sql`${table.totalPaise} >= 0`),
  ],
);

export const fulfilmentOrders = pgTable(
  'fulfilment_orders',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    vendorOrderId: uuid('vendor_order_id')
      .notNull()
      .references(() => vendorOrders.id, { onDelete: 'cascade' }),
    storeId: uuid('store_id').references(() => stores.id, { onDelete: 'set null' }),
    warehouseId: uuid('warehouse_id').references(() => warehouses.id, { onDelete: 'set null' }),
    status: fulfilmentOrderStatusEnum('status').notNull().default('PENDING'),
    deliveryPartnerId: uuid('delivery_partner_id').references(() => users.id, { onDelete: 'set null' }),
    assignedAt: timestamp('assigned_at', { withTimezone: true }),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }),
    trackingNumber: text('tracking_number'),
    trackingUrl: text('tracking_url'),
    carrierName: text('carrier_name'),
    pickedAt: timestamp('picked_at', { withTimezone: true }),
    packedAt: timestamp('packed_at', { withTimezone: true }),
    handedOverAt: timestamp('handed_over_at', { withTimezone: true }),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
    failedAt: timestamp('failed_at', { withTimezone: true }),
    failureReason: text('failure_reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_fulfilment_orders_vendor_order').on(table.vendorOrderId),
    index('idx_fulfilment_orders_partner').on(table.deliveryPartnerId, table.status),
    index('idx_fulfilment_orders_store').on(table.storeId, table.status),
  ],
);

export const orderItems = pgTable(
  'order_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    vendorOrderId: uuid('vendor_order_id').references(() => vendorOrders.id, { onDelete: 'cascade' }),
    fulfilmentOrderId: uuid('fulfilment_order_id').references(() => fulfilmentOrders.id, { onDelete: 'set null' }),
    productVariantId: uuid('product_variant_id')
      .notNull()
      .references(() => productVariants.id, { onDelete: 'restrict' }),
    sellerId: uuid('seller_id').references(() => vendors.id, { onDelete: 'set null' }),
    productName: text('product_name').notNull(),
    variantTitle: text('variant_title').notNull(),
    variantSku: text('variant_sku').notNull(),
    sellerSku: text('seller_sku'),
    quantity: integer('quantity').notNull(),
    unitPricePaise: integer('unit_price_paise').notNull(),
    compareAtPricePaise: integer('compare_at_price_paise'),
    lineSubtotalPaise: integer('line_subtotal_paise').notNull(),
    lineDiscountPaise: integer('line_discount_paise').notNull().default(0),
    lineTaxPaise: integer('line_tax_paise').notNull().default(0),
    fulfilmentType: text('fulfilment_type').notNull().default('STANDARD'),
    storeId: uuid('store_id').references(() => stores.id, { onDelete: 'set null' }),
    warehouseId: uuid('warehouse_id').references(() => warehouses.id, { onDelete: 'set null' }),
    status: text('status').notNull().default('PENDING'),
    fulfilledQuantity: integer('fulfilled_quantity').notNull().default(0),
    cancelledQuantity: integer('cancelled_quantity').notNull().default(0),
    returnedQuantity: integer('returned_quantity').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_order_items_order').on(table.orderId),
    index('idx_order_items_vendor_order').on(table.vendorOrderId),
    index('idx_order_items_fulfilment').on(table.fulfilmentOrderId),
    index('idx_order_items_variant').on(table.productVariantId),
    check('chk_order_items_quantity_positive', sql`${table.quantity} > 0`),
  ],
);

export const returns = pgTable(
  'returns',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'restrict' }),
    vendorOrderId: uuid('vendor_order_id').references(() => vendorOrders.id, { onDelete: 'set null' }),
    orderItemId: uuid('order_item_id')
      .notNull()
      .references(() => orderItems.id, { onDelete: 'restrict' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    vendorId: uuid('vendor_id').references(() => vendors.id, { onDelete: 'set null' }),
    status: returnStatusEnum('status').notNull().default('REQUESTED'),
    reason: text('reason').notNull(),
    quantity: integer('quantity').notNull(),
    refundPaise: integer('refund_paise'),
    approvedBy: uuid('approved_by').references(() => users.id, { onDelete: 'set null' }),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    rejectedBy: uuid('rejected_by').references(() => users.id, { onDelete: 'set null' }),
    rejectedAt: timestamp('rejected_at', { withTimezone: true }),
    rejectReason: text('reject_reason'),
    receivedAt: timestamp('received_at', { withTimezone: true }),
    inspectedAt: timestamp('inspected_at', { withTimezone: true }),
    inspectedBy: uuid('inspected_by').references(() => users.id, { onDelete: 'set null' }),
    refundedAt: timestamp('refunded_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_returns_order').on(table.orderId),
    index('idx_returns_user').on(table.userId),
    index('idx_returns_vendor').on(table.vendorId, table.status),
    check('chk_returns_quantity_positive', sql`${table.quantity} > 0`),
    check('chk_returns_refund_nonnegative', sql`${table.refundPaise} IS NULL OR ${table.refundPaise} >= 0`),
  ],
);

// Phase 7 — Payments, Ledger, Commissions, Settlements, Refunds, Webhooks

export const paymentStatusEnum = pgEnum('payment_status', [
  'PENDING',
  'AUTHORIZED',
  'CAPTURED',
  'FAILED',
  'CANCELLED',
  'REFUNDED',
  'PARTIALLY_REFUNDED',
  'EXPIRED',
]);

export const paymentMethodEnum = pgEnum('payment_method', [
  'RAZORPAY',
  'CARD',
  'UPI',
  'NETBANKING',
  'WALLET',
  'EMI',
  'COD',
]);

export const ledgerAccountTypeEnum = pgEnum('ledger_account_type', [
  'ASSET',
  'LIABILITY',
  'EQUITY',
  'REVENUE',
  'EXPENSE',
]);

export const settlementStatusEnum = pgEnum('settlement_status', [
  'PENDING',
  'PROCESSING',
  'COMPLETED',
  'FAILED',
  'REVERSED',
]);

export const refundStatusEnum = pgEnum('refund_status', [
  'PENDING',
  'APPROVED',
  'REJECTED',
  'PROCESSING',
  'COMPLETED',
  'FAILED',
]);

export const webhookEventTypeEnum = pgEnum('webhook_event_type', [
  'PAYMENT_AUTHORIZED',
  'PAYMENT_CAPTURED',
  'PAYMENT_FAILED',
  'REFUND_PROCESSED',
  'REFUND_FAILED',
  'SETTLEMENT_COMPLETED',
  'SETTLEMENT_FAILED',
]);

export const paymentGateways = pgTable(
  'payment_gateways',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: text('name').notNull().unique(),
    displayName: text('display_name').notNull(),
    config: jsonb('config').$type<Record<string, unknown>>().notNull().default({}),
    isActive: boolean('is_active').notNull().default(true),
    isSandbox: boolean('is_sandbox').notNull().default(false),
    supportedMethods: jsonb('supported_methods').$type<string[]>().notNull().default([]),
    supportedCurrencies: jsonb('supported_currencies').$type<string[]>().notNull().default(['INR']),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_payment_gateways_name').on(table.name),
  ],
);

export const paymentIntents = pgTable(
  'payment_intents',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'restrict' }),
    gatewayId: uuid('gateway_id')
      .notNull()
      .references(() => paymentGateways.id, { onDelete: 'restrict' }),
    externalId: text('external_id'),
    status: paymentStatusEnum('status').notNull().default('PENDING'),
    amountPaise: integer('amount_paise').notNull(),
    currency: text('currency').notNull().default('INR'),
    method: paymentMethodEnum('method'),
    customerEmail: text('customer_email'),
    customerPhone: text('customer_phone'),
    customerName: text('customer_name'),
    description: text('description'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>(),
    authorizedAt: timestamp('authorized_at', { withTimezone: true }),
    capturedAt: timestamp('captured_at', { withTimezone: true }),
    failedAt: timestamp('failed_at', { withTimezone: true }),
    failureReason: text('failure_reason'),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    cancelledReason: text('cancelled_reason'),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_payment_intents_order').on(table.orderId),
    index('idx_payment_intents_status').on(table.status, table.createdAt),
    index('idx_payment_intents_external').on(table.externalId),
    index('idx_payment_intents_gateway').on(table.gatewayId),
  ],
);

export const paymentAttempts = pgTable(
  'payment_attempts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    paymentIntentId: uuid('payment_intent_id')
      .notNull()
      .references(() => paymentIntents.id, { onDelete: 'cascade' }),
    gatewayId: uuid('gateway_id')
      .notNull()
      .references(() => paymentGateways.id, { onDelete: 'restrict' }),
    externalId: text('external_id'),
    status: paymentStatusEnum('status').notNull(),
    amountPaise: integer('amount_paise').notNull(),
    method: paymentMethodEnum('method'),
    errorCode: text('error_code'),
    errorMessage: text('error_message'),
    errorDescription: text('error_description'),
    gatewayResponse: jsonb('gateway_response').$type<Record<string, unknown>>(),
    attemptedAt: timestamp('attempted_at', { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp('completed_at', { withTimezone: true }),
  },
  (table) => [
    index('idx_payment_attempts_intent').on(table.paymentIntentId),
    index('idx_payment_attempts_status').on(table.status, table.attemptedAt),
  ],
);

export const webhookInbox = pgTable(
  'webhook_inbox',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    gatewayId: uuid('gateway_id')
      .notNull()
      .references(() => paymentGateways.id, { onDelete: 'restrict' }),
    eventType: webhookEventTypeEnum('event_type').notNull(),
    providerEventId: text('provider_event_id').notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
    headers: jsonb('headers').$type<Record<string, unknown>>(),
    signature: text('signature'),
    verified: boolean('verified').notNull().default(false),
    verifiedAt: timestamp('verified_at', { withTimezone: true }),
    processingStatus: text('processing_status').notNull().default('PENDING'),
    processedAt: timestamp('processed_at', { withTimezone: true }),
    errorMessage: text('error_message'),
    retryCount: integer('retry_count').notNull().default(0),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_webhook_inbox_gateway_event').on(table.gatewayId, table.providerEventId),
    index('idx_webhook_inbox_status').on(table.processingStatus, table.receivedAt),
    index('idx_webhook_inbox_event').on(table.eventType, table.receivedAt),
  ],
);

export const refunds = pgTable(
  'refunds',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    paymentIntentId: uuid('payment_intent_id')
      .notNull()
      .references(() => paymentIntents.id, { onDelete: 'restrict' }),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'restrict' }),
    vendorOrderId: uuid('vendor_order_id').references(() => vendorOrders.id, { onDelete: 'set null' }),
    returnId: uuid('return_id').references(() => returns.id, { onDelete: 'set null' }),
    gatewayId: uuid('gateway_id')
      .notNull()
      .references(() => paymentGateways.id, { onDelete: 'restrict' }),
    externalId: text('external_id'),
    status: refundStatusEnum('status').notNull().default('PENDING'),
    amountPaise: integer('amount_paise').notNull(),
    currency: text('currency').notNull().default('INR'),
    reason: text('reason'),
    initiatedBy: uuid('initiated_by').references(() => users.id, { onDelete: 'set null' }),
    approvedBy: uuid('approved_by').references(() => users.id, { onDelete: 'set null' }),
    rejectedBy: uuid('rejected_by').references(() => users.id, { onDelete: 'set null' }),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    rejectedAt: timestamp('rejected_at', { withTimezone: true }),
    rejectedReason: text('rejected_reason'),
    gatewayRefundId: text('gateway_refund_id'),
    gatewayResponse: jsonb('gateway_response').$type<Record<string, unknown>>(),
    processedAt: timestamp('processed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_refunds_payment_intent').on(table.paymentIntentId),
    index('idx_refunds_order').on(table.orderId),
    index('idx_refunds_status').on(table.status, table.createdAt),
    index('idx_refunds_return').on(table.returnId),
  ],
);

// Forward declaration for self-reference
const ledgerAccounts: any = { id: undefined } as any;

export const ledgerAccounts = pgTable(
  'ledger_accounts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    code: text('code').notNull().unique(),
    name: text('name').notNull(),
    type: ledgerAccountTypeEnum('type').notNull(),
    parentId: uuid('parent_id').references(() => ledgerAccounts.id, { onDelete: 'set null' }),
    currency: text('currency').notNull().default('INR'),
    isActive: boolean('is_active').notNull().default(true),
    description: text('description'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_ledger_accounts_code').on(table.code),
    index('idx_ledger_accounts_type').on(table.type),
  ],
);

// For self-referencing in ledgerEntries
import { AnyPgColumn } from 'drizzle-orm/pg-core';
const ledgerAccountsRef: AnyPgColumn = ledgerAccounts;

// For self-referencing in ledgerEntries
const ledgerAccountsRef: AnyPgColumn = ledgerAccounts;

export const ledgerTransactions = pgTable(
  'ledger_transactions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    transactionNumber: text('transaction_number').notNull().unique(),
    description: text('description').notNull(),
    referenceType: text('reference_type'),
    referenceId: uuid('reference_id'),
    currency: text('currency').notNull().default('INR'),
    totalDebitPaise: integer('total_debit_paise').notNull(),
    totalCreditPaise: integer('total_credit_paise').notNull(),
    status: text('status').notNull().default('POSTED'),
    postedAt: timestamp('posted_at', { withTimezone: true }).notNull().defaultNow(),
    reversedAt: timestamp('reversed_at', { withTimezone: true }),
    reversedBy: uuid('reversed_by').references(() => users.id, { onDelete: 'set null' }),
    reversalReason: text('reversal_reason'),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_ledger_transactions_number').on(table.transactionNumber),
    index('idx_ledger_transactions_ref').on(table.referenceType, table.referenceId),
    index('idx_ledger_transactions_date').on(table.postedAt),
    check('chk_ledger_total_debit_nonnegative', sql`${table.totalDebitPaise} >= 0`),
    check('chk_ledger_total_credit_nonnegative', sql`${table.totalCreditPaise} >= 0`),
  ],
);

export const ledgerEntries = pgTable(
  'ledger_entries',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    transactionId: uuid('transaction_id')
      .notNull()
      .references(() => ledgerTransactions.id, { onDelete: 'restrict' }),
    accountId: uuid('account_id')
      .notNull()
      .references(() => ledgerAccountsRef, { onDelete: 'restrict' }),
    debitPaise: integer('debit_paise').notNull(),
    creditPaise: integer('credit_paise').notNull(),
    description: text('description'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_ledger_entries_transaction_account').on(table.transactionId, table.accountId),
    index('idx_ledger_entries_account').on(table.accountId, table.createdAt),
    index('idx_ledger_entries_transaction').on(table.transactionId),
    check('chk_ledger_entries_debit_nonnegative', sql`${table.debitPaise} >= 0`),
    check('chk_ledger_entries_credit_nonnegative', sql`${table.creditPaise} >= 0`),
  ],
);

export const commissionRules = pgTable(
  'commission_rules',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: text('name').notNull(),
    description: text('description'),
    rateBps: integer('rate_bps').notNull(),
    minPaise: integer('min_paise'),
    maxPaise: integer('max_paise'),
    applicableVendorTypes: jsonb('applicable_vendor_types').$type<string[]>(),
    applicableCategoryIds: jsonb('applicable_category_ids').$type<string[]>(),
    applicableVendorIds: jsonb('applicable_vendor_ids').$type<string[]>(),
    validFrom: timestamp('valid_from', { withTimezone: true }).notNull().defaultNow(),
    validUntil: timestamp('valid_until', { withTimezone: true }),
    isActive: boolean('is_active').notNull().default(true),
    priority: integer('priority').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_commission_rules_active').on(table.isActive, table.validFrom, table.validUntil),
    check('chk_commission_rules_rate_bps', sql`${table.rateBps} >= 0 AND ${table.rateBps} <= 10000`),
  ],
);

export const taxRules = pgTable(
  'tax_rules',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: text('name').notNull(),
    description: text('description'),
    rateBps: integer('rate_bps').notNull(),
    applicableCategoryIds: jsonb('applicable_category_ids').$type<string[]>(),
    applicableStateCodes: jsonb('applicable_state_codes').$type<string[]>(),
    isCgst: boolean('is_cgst').notNull().default(false),
    isSgst: boolean('is_sgst').notNull().default(false),
    isIgst: boolean('is_igst').notNull().default(false),
    validFrom: timestamp('valid_from', { withTimezone: true }).notNull().defaultNow(),
    validUntil: timestamp('valid_until', { withTimezone: true }),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_tax_rules_active').on(table.isActive, table.validFrom, table.validUntil),
    check('chk_tax_rules_rate_bps', sql`${table.rateBps} >= 0`),
  ],
);

export const settlementBatches = pgTable(
  'settlement_batches',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    batchNumber: text('batch_number').notNull().unique(),
    vendorId: uuid('vendor_id')
      .notNull()
      .references(() => vendors.id, { onDelete: 'restrict' }),
    periodStart: timestamp('period_start', { withTimezone: true }).notNull(),
    periodEnd: timestamp('period_end', { withTimezone: true }).notNull(),
    status: settlementStatusEnum('status').notNull().default('PENDING'),
    grossPaise: integer('gross_paise').notNull(),
    commissionPaise: integer('commission_paise').notNull().default(0),
    taxPaise: integer('tax_paise').notNull().default(0),
    shippingPaise: integer('shipping_paise').notNull().default(0),
    refundPaise: integer('refund_paise').notNull().default(0),
    adjustmentPaise: integer('adjustment_paise').notNull().default(0),
    netPayablePaise: integer('net_payable_paise').notNull(),
    currency: text('currency').notNull().default('INR'),
    processedBy: uuid('processed_by').references(() => users.id, { onDelete: 'set null' }),
    processedAt: timestamp('processed_at', { withTimezone: true }),
    paidAt: timestamp('paid_at', { withTimezone: true }),
    paymentReference: text('payment_reference'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_settlement_batches_number').on(table.batchNumber),
    index('idx_settlement_batches_vendor').on(table.vendorId, table.status),
    index('idx_settlement_batches_period').on(table.periodStart, table.periodEnd),
    check('chk_settlement_batches_gross_nonnegative', sql`${table.grossPaise} >= 0`),
    check('chk_settlement_batches_net_nonnegative', sql`${table.netPayablePaise} >= 0`),
  ],
);

export const settlementLines = pgTable(
  'settlement_lines',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    batchId: uuid('batch_id')
      .notNull()
      .references(() => settlementBatches.id, { onDelete: 'cascade' }),
    vendorOrderId: uuid('vendor_order_id')
      .notNull()
      .references(() => vendorOrders.id, { onDelete: 'restrict' }),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'restrict' }),
    orderItemId: uuid('order_item_id')
      .notNull()
      .references(() => orderItems.id, { onDelete: 'restrict' }),
    grossPaise: integer('gross_paise').notNull(),
    commissionPaise: integer('commission_paise').notNull().default(0),
    taxPaise: integer('tax_paise').notNull().default(0),
    shippingPaise: integer('shipping_paise').notNull().default(0),
    refundPaise: integer('refund_paise').notNull().default(0),
    netPayablePaise: integer('net_payable_paise').notNull(),
    status: text('status').notNull().default('INCLUDED'),
    holdReason: text('hold_reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_settlement_lines_batch').on(table.batchId),
    index('idx_settlement_lines_vendor_order').on(table.vendorOrderId),
    check('chk_settlement_lines_gross_nonnegative', sql`${table.grossPaise} >= 0`),
    check('chk_settlement_lines_net_nonnegative', sql`${table.netPayablePaise} >= 0`),
  ],
);

export const reconciliationJobs = pgTable(
  'reconciliation_jobs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    jobType: text('job_type').notNull(),
    referenceType: text('reference_type'),
    referenceId: uuid('reference_id'),
    status: text('status').notNull().default('PENDING'),
    discrepancies: jsonb('discrepancies').$type<Record<string, unknown>>(),
    resolvedCount: integer('resolved_count').notNull().default(0),
    startedAt: timestamp('started_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    errorMessage: text('error_message'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_reconciliation_jobs_status').on(table.status, table.createdAt),
  ],
);

// Phase 8 — Reviews, Questions, Answers & Q&A

export const reviewStatusEnum = pgEnum('review_status', [
  'PENDING',
  'APPROVED',
  'REJECTED',
  'HIDDEN',
]);

export const questionStatusEnum = pgEnum('question_status', [
  'PENDING',
  'APPROVED',
  'REJECTED',
]);

export const answerStatusEnum = pgEnum('answer_status', [
  'PENDING',
  'APPROVED',
  'REJECTED',
]);

export const reviews = pgTable(
  'reviews',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orderItemId: uuid('order_item_id')
      .notNull()
      .references(() => orderItems.id, { onDelete: 'restrict' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    rating: integer('rating').notNull(),
    title: text('title'),
    content: text('content').notNull(),
    images: jsonb('images').$type<string[]>(),
    videoUrl: text('video_url'),
    status: reviewStatusEnum('status').notNull().default('PENDING'),
    helpfulCount: integer('helpful_count').notNull().default(0),
    notHelpfulCount: integer('not_helpful_count').notNull().default(0),
    moderatedBy: uuid('moderated_by').references(() => users.id, { onDelete: 'set null' }),
    moderatedAt: timestamp('moderated_at', { withTimezone: true }),
    moderationReason: text('moderation_reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_reviews_order_item_user').on(table.orderItemId, table.userId),
    index('idx_reviews_product').on(table.orderItemId), // will join via orderItems
    index('idx_reviews_user').on(table.userId, table.createdAt),
    index('idx_reviews_status').on(table.status, table.createdAt),
    index('idx_reviews_rating').on(table.rating, table.createdAt),
  ],
);

export const reviewVotes = pgTable(
  'review_votes',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    reviewId: uuid('review_id')
      .notNull()
      .references(() => reviews.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    helpful: boolean('helpful').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_review_votes_review_user').on(table.reviewId, table.userId),
    index('idx_review_votes_review').on(table.reviewId),
    index('idx_review_votes_user').on(table.userId),
  ],
);

export const questions = pgTable(
  'questions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'restrict' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    question: text('question').notNull(),
    status: questionStatusEnum('status').notNull().default('PENDING'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_questions_product').on(table.productId, table.status, table.createdAt),
    index('idx_questions_user').on(table.userId, table.status),
  ],
);

export const answers = pgTable(
  'answers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    questionId: uuid('question_id')
      .notNull()
      .references(() => questions.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    answer: text('answer').notNull(),
    status: answerStatusEnum('status').notNull().default('PENDING'),
    helpfulCount: integer('helpful_count').notNull().default(0),
    notHelpfulCount: integer('not_helpful_count').notNull().default(0),
    moderatedBy: uuid('moderated_by').references(() => users.id, { onDelete: 'set null' }),
    moderatedAt: timestamp('moderated_at', { withTimezone: true }),
    moderationReason: text('moderation_reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_answers_question').on(table.questionId, table.status, table.createdAt),
    index('idx_answers_user').on(table.userId, table.status),
  ],
);

export const answerVotes = pgTable(
  'answer_votes',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    answerId: uuid('answer_id')
      .notNull()
      .references(() => answers.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    helpful: boolean('helpful').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_answer_votes_answer_user').on(table.answerId, table.userId),
    index('idx_answer_votes_answer').on(table.answerId),
    index('idx_answer_votes_user').on(table.userId),
  ],
);

export const reviewModerationRecords = pgTable(
  'review_moderation_records',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    reviewId: uuid('review_id')
      .notNull()
      .references(() => reviews.id, { onDelete: 'cascade' }),
    moderatorUserId: uuid('moderator_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    fromStatus: reviewStatusEnum('from_status').notNull(),
    toStatus: reviewStatusEnum('to_status').notNull(),
    decision: text('decision').notNull(),
    reason: text('reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_review_moderation_review').on(table.reviewId, table.createdAt),
  ],
);

export const questionModerationRecords = pgTable(
  'question_moderation_records',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    questionId: uuid('question_id')
      .notNull()
      .references(() => questions.id, { onDelete: 'cascade' }),
    moderatorUserId: uuid('moderator_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    fromStatus: questionStatusEnum('from_status').notNull(),
    toStatus: questionStatusEnum('to_status').notNull(),
    decision: text('decision').notNull(),
    reason: text('reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_question_moderation_question').on(table.questionId, table.createdAt),
  ],
);

export const answerModerationRecords = pgTable(
  'answer_moderation_records',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    answerId: uuid('answer_id')
      .notNull()
      .references(() => answers.id, { onDelete: 'cascade' }),
    moderatorUserId: uuid('moderator_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    fromStatus: answerStatusEnum('from_status').notNull(),
    toStatus: answerStatusEnum('to_status').notNull(),
    decision: text('decision').notNull(),
    reason: text('reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_answer_moderation_answer').on(table.answerId, table.createdAt),
  ],
);

// Phase 9 — Standard Shipping: Couriers, Accounts, Rules, Shipments, Events, NDR, Labels, Rate Cards

export const courierTypeEnum = pgEnum('courier_type', [
  'DELHIVERY',
  'BLUEDART',
  'EKART',
  'XPRESSBEES',
  'SHADOWFAX',
  'DTDC',
  'FEDEX',
  'OTHER',
]);

export const courierAccountStatusEnum = pgEnum('courier_account_status', [
  'ACTIVE',
  'INACTIVE',
  'SUSPENDED',
]);

export const shipmentStatusEnum = pgEnum('shipment_status', [
  'CREATED',
  'AWB_ASSIGNED',
  'PICKUP_SCHEDULED',
  'PICKED_UP',
  'IN_TRANSIT',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'RTO_INITIATED',
  'RTO_DELIVERED',
  'NDR',
  'CANCELLED',
  'EXCEPTION',
]);

export const shippingRuleTypeEnum = pgEnum('shipping_rule_type', [
  'ZONE_BASED',
  'WEIGHT_BASED',
  'VALUE_BASED',
  'CATEGORY_BASED',
  'COURIER_PRIORITY',
]);

export const ndrActionEnum = pgEnum('ndr_action', [
  'REATTEMPT',
  'RTO',
  'CUSTOMER_PICKUP',
  'ADDRESS_CORRECTION',
]);

export const labelTypeEnum = pgEnum('label_type', [
  'SHIPPING',
  'RETURN',
  'MANIFEST',
]);

export const labelFormatEnum = pgEnum('label_format', [
  'PDF',
  'ZPL',
  'PNG',
]);

export const couriers = pgTable(
  'couriers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    type: courierTypeEnum('type').notNull().unique(),
    name: text('name').notNull(),
    displayName: text('display_name').notNull(),
    logoUrl: text('logo_url'),
    websiteUrl: text('website_url'),
    apiBaseUrl: text('api_base_url'),
    supportedServices: jsonb('supported_services').$type<string[]>().notNull().default([]),
    supportedFeatures: jsonb('supported_features').$type<Record<string, unknown>>().notNull().default({}),
    configSchema: jsonb('config_schema').$type<Record<string, unknown>>().notNull().default({}),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_couriers_active').on(table.isActive),
  ],
);

export const courierAccounts = pgTable(
  'courier_accounts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    courierId: uuid('courier_id')
      .notNull()
      .references(() => couriers.id, { onDelete: 'restrict' }),
    vendorId: uuid('vendor_id').references(() => vendors.id, { onDelete: 'set null' }),
    accountName: text('account_name').notNull(),
    credentials: jsonb('credentials').$type<Record<string, unknown>>().notNull().default({}),
    settings: jsonb('settings').$type<Record<string, unknown>>().notNull().default({}),
    pickupLocation: jsonb('pickup_location').$type<Record<string, unknown>>(),
    isDefault: boolean('is_default').notNull().default(false),
    status: courierAccountStatusEnum('status').notNull().default('ACTIVE'),
    dailyPickupCutoff: time('daily_pickup_cutoff', { withTimezone: true }),
    rateCardId: uuid('rate_card_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_courier_accounts_courier_vendor_name').on(table.courierId, table.vendorId, table.accountName),
    index('idx_courier_accounts_courier').on(table.courierId, table.status),
    index('idx_courier_accounts_vendor').on(table.vendorId, table.status),
    index('idx_courier_accounts_default').on(table.vendorId, table.isDefault),
  ],
);

export const shippingRules = pgTable(
  'shipping_rules',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    vendorId: uuid('vendor_id').references(() => vendors.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    description: text('description'),
    ruleType: shippingRuleTypeEnum('rule_type').notNull(),
    priority: integer('priority').notNull().default(0),
    conditions: jsonb('conditions').$type<Record<string, unknown>>().notNull().default({}),
    action: jsonb('action').$type<Record<string, unknown>>().notNull().default({}),
    isActive: boolean('is_active').notNull().default(true),
    validFrom: timestamp('valid_from', { withTimezone: true }).notNull().defaultNow(),
    validUntil: timestamp('valid_until', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_shipping_rules_vendor').on(table.vendorId, table.isActive, table.priority),
    index('idx_shipping_rules_type').on(table.ruleType, table.isActive),
  ],
);

export const shipments = pgTable(
  'shipments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    shipmentNumber: text('shipment_number').notNull().unique(),
    vendorOrderId: uuid('vendor_order_id')
      .notNull()
      .references(() => vendorOrders.id, { onDelete: 'restrict' }),
    fulfilmentOrderId: uuid('fulfilment_order_id').references(() => fulfilmentOrders.id, { onDelete: 'set null' }),
    courierAccountId: uuid('courier_account_id')
      .notNull()
      .references(() => courierAccounts.id, { onDelete: 'restrict' }),
    serviceType: text('service_type').notNull(),
    status: shipmentStatusEnum('status').notNull().default('CREATED'),
    awbNumber: text('awb_number'),
    awbAssignedAt: timestamp('awb_assigned_at', { withTimezone: true }),
    pickupScheduledAt: timestamp('pickup_scheduled_at', { withTimezone: true }),
    pickupCode: text('pickup_code'),
    pickupAttempts: integer('pickup_attempts').notNull().default(0),
    pickedUpAt: timestamp('picked_up_at', { withTimezone: true }),
    firstScanAt: timestamp('first_scan_at', { withTimezone: true }),
    outForDeliveryAt: timestamp('out_for_delivery_at', { withTimezone: true }),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
    deliveryAttempts: integer('delivery_attempts').notNull().default(0),
    rtoInitiatedAt: timestamp('rto_initiated_at', { withTimezone: true }),
    rtoDeliveredAt: timestamp('rto_delivered_at', { withTimezone: true }),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    cancellationReason: text('cancellation_reason'),
    exceptionReason: text('exception_reason'),
    codAmountPaise: integer('cod_amount_paise').notNull().default(0),
    codCollectedPaise: integer('cod_collected_paise').notNull().default(0),
    insurancePaise: integer('insurance_paise').notNull().default(0),
    weightGrams: integer('weight_grams'),
    dimensions: jsonb('dimensions').$type<Record<string, unknown>>(),
    pickupLocation: jsonb('pickup_location').$type<Record<string, unknown>>().notNull(),
    deliveryLocation: jsonb('delivery_location').$type<Record<string, unknown>>().notNull(),
    trackingUrl: text('tracking_url'),
    estimatedDeliveryDate: date('estimated_delivery_date'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_shipments_number').on(table.shipmentNumber),
    uniqueIndex('uq_shipments_awb').on(table.awbNumber).where(sql`${table.awbNumber} IS NOT NULL`),
    index('idx_shipments_vendor_order').on(table.vendorOrderId),
    index('idx_shipments_fulfilment_order').on(table.fulfilmentOrderId),
    index('idx_shipments_courier_account').on(table.courierAccountId, table.status),
    index('idx_shipments_status').on(table.status, table.createdAt),
    index('idx_shipments_pickup').on(table.pickupScheduledAt).where(sql`${table.pickupScheduledAt} IS NOT NULL`),
  ],
);

export const shipmentEvents = pgTable(
  'shipment_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    shipmentId: uuid('shipment_id')
      .notNull()
      .references(() => shipments.id, { onDelete: 'cascade' }),
    eventType: text('event_type').notNull(),
    eventTime: timestamp('event_time', { withTimezone: true }).notNull(),
    location: text('location'),
    status: shipmentStatusEnum('status').notNull(),
    description: text('description'),
    rawPayload: jsonb('raw_payload').$type<Record<string, unknown>>(),
    isMilestone: boolean('is_milestone').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_shipment_events_shipment').on(table.shipmentId, table.eventTime),
    index('idx_shipment_events_type').on(table.eventType, table.eventTime),
  ],
);

export const ndrCases = pgTable(
  'ndr_cases',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    shipmentId: uuid('shipment_id')
      .notNull()
      .references(() => shipments.id, { onDelete: 'cascade' }),
    courierNdrId: text('courier_ndr_id'),
    ndrReason: text('ndr_reason').notNull(),
    ndrReasonDescription: text('ndr_reason_description'),
    actionTaken: ndrActionEnum('action_taken'),
    actionReason: text('action_reason'),
    reattemptScheduledAt: timestamp('reattempt_scheduled_at', { withTimezone: true }),
    reattemptCount: integer('reattempt_count').notNull().default(0),
    maxReattempts: integer('max_reattempts').notNull().default(3),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    resolution: text('resolution'),
    assignedTo: uuid('assigned_to').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_ndr_cases_shipment').on(table.shipmentId),
    index('idx_ndr_cases_status').on(table.actionTaken, table.resolvedAt),
    index('idx_ndr_cases_assigned').on(table.assignedTo, table.resolvedAt),
  ],
);

export const shippingLabels = pgTable(
  'shipping_labels',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    shipmentId: uuid('shipment_id')
      .notNull()
      .references(() => shipments.id, { onDelete: 'cascade' }),
    labelType: labelTypeEnum('label_type').notNull().default('SHIPPING'),
    format: labelFormatEnum('format').notNull().default('PDF'),
    fileUrl: text('file_url').notNull(),
    fileSizeBytes: integer('file_size_bytes'),
    generatedAt: timestamp('generated_at', { withTimezone: true }).notNull().defaultNow(),
    generatedBy: uuid('generated_by').references(() => users.id, { onDelete: 'set null' }),
    printCount: integer('print_count').notNull().default(0),
    lastPrintedAt: timestamp('last_printed_at', { withTimezone: true }),
    isVoid: boolean('is_void').notNull().default(false),
    voidedAt: timestamp('voided_at', { withTimezone: true }),
    voidedReason: text('voided_reason'),
  },
  (table) => [
    index('idx_shipping_labels_shipment').on(table.shipmentId, table.labelType),
    index('idx_shipping_labels_generated').on(table.generatedAt),
  ],
);

export const rateCards = pgTable(
  'rate_cards',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    courierAccountId: uuid('courier_account_id')
      .notNull()
      .references(() => courierAccounts.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    description: text('description'),
    zones: jsonb('zones').$type<Record<string, unknown>>().notNull().default({}),
    weightSlabs: jsonb('weight_slabs').$type<Array<Record<string, unknown>>>().notNull().default([]),
    codCharges: jsonb('cod_charges').$type<Record<string, unknown>>().notNull().default({}),
    insuranceCharges: jsonb('insurance_charges').$type<Record<string, unknown>>().notNull().default({}),
    fuelSurchargeBps: integer('fuel_surcharge_bps').notNull().default(0),
    gstRateBps: integer('gst_rate_bps').notNull().default(1800),
    validFrom: timestamp('valid_from', { withTimezone: true }).notNull().defaultNow(),
    validUntil: timestamp('valid_until', { withTimezone: true }),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_rate_cards_account').on(table.courierAccountId, table.isActive),
  ],
);
