import { z } from 'zod';
import { PaiseSchema } from './money.js';
import { VendorStaffAssignableRoleSchema } from './realms.js';

export const VENDOR_BUSINESS_TYPES = [
  'SOLE_PROPRIETORSHIP',
  'PARTNERSHIP',
  'LLP',
  'PRIVATE_LIMITED',
  'PUBLIC_LIMITED',
  'HUF',
  'OTHER',
] as const;
export const VendorBusinessTypeSchema = z.enum(VENDOR_BUSINESS_TYPES);
export type VendorBusinessType = z.infer<typeof VendorBusinessTypeSchema>;

export const VENDOR_APPLICATION_STATUSES = [
  'DRAFT',
  'SUBMITTED',
  'UNDER_REVIEW',
  'NEEDS_CHANGES',
  'APPROVED',
  'REJECTED',
] as const;
export const VendorApplicationStatusSchema = z.enum(VENDOR_APPLICATION_STATUSES);
export type VendorApplicationStatus = z.infer<typeof VendorApplicationStatusSchema>;

export const VENDOR_STATUSES = ['ONBOARDING_PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED'] as const;
export const VendorStatusSchema = z.enum(VENDOR_STATUSES);
export type VendorStatus = z.infer<typeof VendorStatusSchema>;

export const KYC_STATUSES = [
  'NOT_STARTED',
  'PENDING_REVIEW',
  'NEEDS_CHANGES',
  'APPROVED',
  'REJECTED',
] as const;
export const KycStatusSchema = z.enum(KYC_STATUSES);
export type KycStatus = z.infer<typeof KycStatusSchema>;

export const KYC_DOCUMENT_TYPES = [
  'BUSINESS_REGISTRATION',
  'TAX_CERTIFICATE_REF',
  'IDENTITY_PROOF_REF',
  'BANK_ACCOUNT_PROOF_REF',
  'ADDRESS_PROOF',
  'AUTHORIZED_SIGNATORY_LETTER',
] as const;
export const KycDocumentTypeSchema = z.enum(KYC_DOCUMENT_TYPES);
export type KycDocumentType = z.infer<typeof KycDocumentTypeSchema>;

export const KYC_ALLOWED_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
] as const;
export const KycAllowedMimeTypeSchema = z.enum(KYC_ALLOWED_MIME_TYPES);

export const KYC_DOCUMENT_VERIFICATION_STATUSES = [
  'PENDING_REVIEW',
  'VERIFIED_INTERNALLY',
  'NEEDS_CHANGES',
  'REJECTED',
] as const;
export const KycDocumentVerificationStatusSchema = z.enum(KYC_DOCUMENT_VERIFICATION_STATUSES);
export type KycDocumentVerificationStatus = z.infer<typeof KycDocumentVerificationStatusSchema>;

export const VENDOR_OFFER_MODERATION_STATUSES = [
  'DRAFT',
  'PENDING_REVIEW',
  'APPROVED',
  'REJECTED',
  'NEEDS_CHANGES',
] as const;
export const VendorOfferModerationStatusSchema = z.enum(VENDOR_OFFER_MODERATION_STATUSES);
export type VendorOfferModerationStatus = z.infer<typeof VendorOfferModerationStatusSchema>;

export const VendorAddressSchema = z.object({
  line1: z.string().trim().min(3).max(200),
  line2: z.string().trim().max(200).optional(),
  city: z.string().trim().min(2).max(100),
  state: z.string().trim().min(2).max(100),
  postalCode: z
    .string()
    .trim()
    .regex(/^[1-9][0-9]{5}$/, 'Must be a valid 6-digit Indian PIN code'),
  country: z.literal('IN').default('IN'),
});
export type VendorAddressDto = z.infer<typeof VendorAddressSchema>;

export const CreateVendorApplicationSchema = z.object({
  businessDisplayName: z.string().trim().min(2).max(150),
  legalBusinessName: z.string().trim().min(2).max(200),
  businessType: VendorBusinessTypeSchema,
  publicStoreSlug: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    .optional(),
  contactEmail: z.string().trim().email().max(200),
  contactPhone: z.string().trim().min(8).max(20),
  businessAddress: VendorAddressSchema,
  notes: z.string().trim().max(1500).optional(),
});
export type CreateVendorApplicationDto = z.infer<typeof CreateVendorApplicationSchema>;

export const UpdateVendorApplicationSchema = CreateVendorApplicationSchema.partial();
export type UpdateVendorApplicationDto = z.infer<typeof UpdateVendorApplicationSchema>;

export const UpdateVendorProfileSchema = z
  .object({
    displayName: z.string().trim().min(2).max(150).optional(),
    publicStoreName: z.string().trim().min(2).max(150).optional(),
    contactEmail: z.string().trim().email().max(200).optional(),
    contactPhone: z.string().trim().min(8).max(20).optional(),
    businessAddress: VendorAddressSchema.optional(),
  })
  .refine(
    (v) =>
      v.displayName !== undefined ||
      v.publicStoreName !== undefined ||
      v.contactEmail !== undefined ||
      v.contactPhone !== undefined ||
      v.businessAddress !== undefined,
    { message: 'At least one updatable vendor profile field is required' },
  );
export type UpdateVendorProfileDto = z.infer<typeof UpdateVendorProfileSchema>;

export const PresignKycDocumentSchema = z.object({
  documentType: KycDocumentTypeSchema,
  mimeType: KycAllowedMimeTypeSchema,
  sizeBytes: z
    .number()
    .int()
    .positive()
    .max(10 * 1024 * 1024),
  declarationAccepted: z.literal(true),
  notes: z.string().trim().max(500).optional(),
});
export type PresignKycDocumentDto = z.infer<typeof PresignKycDocumentSchema>;

export const AdminVendorApplicationDecisionSchema = z
  .object({
    decision: z.enum(['UNDER_REVIEW', 'APPROVED', 'REJECTED', 'NEEDS_CHANGES']),
    reason: z.string().trim().min(5).max(1000).optional(),
  })
  .refine((d) => d.decision === 'UNDER_REVIEW' || d.decision === 'APPROVED' || Boolean(d.reason), {
    message:
      'A moderation reason of at least 5 characters is required when rejecting or requesting changes',
  });
export type AdminVendorApplicationDecisionDto = z.infer<
  typeof AdminVendorApplicationDecisionSchema
>;

export const AdminKycDocumentDecisionSchema = z
  .object({
    decision: z.enum(['VERIFIED_INTERNALLY', 'REJECTED', 'NEEDS_CHANGES']),
    reason: z.string().trim().min(5).max(1000).optional(),
  })
  .refine((d) => d.decision === 'VERIFIED_INTERNALLY' || Boolean(d.reason), {
    message: 'A review reason is required when rejecting or requesting changes on a KYC document',
  });
export type AdminKycDocumentDecisionDto = z.infer<typeof AdminKycDocumentDecisionSchema>;

export const AdminVendorLifecycleActionSchema = z.object({
  reason: z.string().trim().min(5).max(1000),
});
export type AdminVendorLifecycleActionDto = z.infer<typeof AdminVendorLifecycleActionSchema>;

export const InviteVendorStaffSchema = z.object({
  email: z.string().trim().email().max(200),
  fullName: z.string().trim().min(2).max(120),
  roleKey: VendorStaffAssignableRoleSchema,
  temporaryPassword: z.string().min(12).max(128).optional(),
});
export type InviteVendorStaffDto = z.infer<typeof InviteVendorStaffSchema>;

export const UpdateVendorMembershipSchema = z
  .object({
    roleKey: VendorStaffAssignableRoleSchema.optional(),
    status: z.enum(['ACTIVE', 'SUSPENDED']).optional(),
  })
  .refine((v) => v.roleKey !== undefined || v.status !== undefined, {
    message: 'roleKey or status update is required',
  });
export type UpdateVendorMembershipDto = z.infer<typeof UpdateVendorMembershipSchema>;

export const CreateVendorOfferSchema = z
  .object({
    productId: z.string().uuid(),
    productVariantId: z.string().uuid(),
    sellerSku: z.string().trim().min(2).max(80),
    pricePaise: PaiseSchema.refine((n) => n > 0, 'Offer price must be positive integer paise'),
    compareAtPricePaise: PaiseSchema.refine(
      (n) => n > 0,
      'Compare-at price must be positive integer paise',
    )
      .nullable()
      .optional(),
    conditionNote: z.string().trim().max(250).optional(),
    dispatchHandlingDays: z.number().int().min(1).max(30).nullable().optional(),
  })
  .refine(
    (v) =>
      v.compareAtPricePaise === undefined ||
      v.compareAtPricePaise === null ||
      v.compareAtPricePaise >= v.pricePaise,
    { message: 'compareAtPricePaise must be greater than or equal to pricePaise' },
  );
export type CreateVendorOfferDto = z.infer<typeof CreateVendorOfferSchema>;

export const UpdateVendorOfferSchema = z
  .object({
    sellerSku: z.string().trim().min(2).max(80).optional(),
    pricePaise: PaiseSchema.refine(
      (n) => n > 0,
      'Offer price must be positive integer paise',
    ).optional(),
    compareAtPricePaise: PaiseSchema.refine(
      (n) => n > 0,
      'Compare-at price must be positive integer paise',
    )
      .nullable()
      .optional(),
    conditionNote: z.string().trim().max(250).nullable().optional(),
    dispatchHandlingDays: z.number().int().min(1).max(30).nullable().optional(),
    status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
  })
  .refine(
    (v) =>
      v.sellerSku !== undefined ||
      v.pricePaise !== undefined ||
      v.compareAtPricePaise !== undefined ||
      v.conditionNote !== undefined ||
      v.dispatchHandlingDays !== undefined ||
      v.status !== undefined,
    { message: 'At least one offer field update is required' },
  );
export type UpdateVendorOfferDto = z.infer<typeof UpdateVendorOfferSchema>;

export const AdminOfferModerationDecisionSchema = z
  .object({
    decision: z.enum(['APPROVED', 'REJECTED', 'NEEDS_CHANGES']),
    reason: z.string().trim().min(5).max(1000).optional(),
  })
  .refine((d) => d.decision === 'APPROVED' || Boolean(d.reason), {
    message: 'A moderation reason is required when rejecting or requesting changes on an offer',
  });
export type AdminOfferModerationDecisionDto = z.infer<typeof AdminOfferModerationDecisionSchema>;
