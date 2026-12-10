import { z } from 'zod';

export const CATALOG_STATUSES = ['ACTIVE', 'INACTIVE'] as const;
export const CatalogStatusSchema = z.enum(CATALOG_STATUSES);

export const MODERATION_STATUSES = [
  'DRAFT',
  'PENDING_REVIEW',
  'APPROVED',
  'REJECTED',
  'ARCHIVED',
] as const;
export const ModerationStatusSchema = z.enum(MODERATION_STATUSES);

export const PUBLICATION_STATUSES = ['UNPUBLISHED', 'PUBLISHED'] as const;
export const PublicationStatusSchema = z.enum(PUBLICATION_STATUSES);

export const MEDIA_PROVENANCE_SOURCES = [
  'VENDOR_ORIGINAL',
  'COMMISSIONED',
  'LICENSED_STOCK',
  'DEMO_SYNTHETIC',
] as const;
export const MediaProvenanceSourceSchema = z.enum(MEDIA_PROVENANCE_SOURCES);

export const ALLOWED_MEDIA_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const AllowedMediaMimeTypeSchema = z.enum(ALLOWED_MEDIA_MIME_TYPES);

export const CategoryAttributeDefinitionSchema = z.object({
  key: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[a-zA-Z][a-zA-Z0-9_]*$/),
  label: z.string().trim().min(1).max(80),
  type: z.enum(['string', 'number', 'enum', 'boolean']),
  required: z.boolean(),
  level: z.enum(['product', 'variant']),
  enumValues: z.array(z.string().trim().min(1)).optional(),
  unit: z.string().trim().max(24).optional(),
});
export type CategoryAttributeDefinitionDto = z.infer<typeof CategoryAttributeDefinitionSchema>;

export const CreateCategorySchema = z.object({
  parentId: z.string().uuid().nullable().optional(),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(120)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(1000).optional(),
  status: CatalogStatusSchema.default('ACTIVE'),
  isRegulated: z.boolean().default(false),
  isDemo: z.boolean().default(false),
  displayOrder: z.number().int().min(0).default(0),
  seoTitle: z.string().trim().max(160).optional(),
  seoDescription: z.string().trim().max(320).optional(),
  attributeSchema: z.array(CategoryAttributeDefinitionSchema).default([]),
});
export type CreateCategoryDto = z.infer<typeof CreateCategorySchema>;

export const CreateBrandSchema = z.object({
  slug: z
    .string()
    .trim()
    .min(2)
    .max(120)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(1000).optional(),
  status: CatalogStatusSchema.default('ACTIVE'),
  isDemo: z.boolean().default(false),
  demoDisclaimer: z.string().trim().max(300).optional(),
});
export type CreateBrandDto = z.infer<typeof CreateBrandSchema>;

export const CreateProductVariantInputSchema = z.object({
  sku: z
    .string()
    .trim()
    .min(3)
    .max(64)
    .regex(/^[A-Za-z0-9_-]+$/),
  title: z.string().trim().min(1).max(160),
  attributes: z.record(z.unknown()).default({}),
  barcode: z.string().trim().max(64).optional(),
  weightGrams: z.number().int().positive().optional(),
  displayOrder: z.number().int().min(0).default(0),
  status: CatalogStatusSchema.default('ACTIVE'),
});
export type CreateProductVariantInput = z.infer<typeof CreateProductVariantInputSchema>;

export const CreateProductSchema = z.object({
  slug: z
    .string()
    .trim()
    .min(2)
    .max(140)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  name: z.string().trim().min(2).max(200),
  description: z.string().trim().min(10).max(5000),
  categoryId: z.string().uuid(),
  brandId: z.string().uuid(),
  attributes: z.record(z.unknown()).default({}),
  searchKeywords: z.string().trim().max(500).optional(),
  variants: z.array(CreateProductVariantInputSchema).min(1, 'At least one variant is required'),
});
export type CreateProductDto = z.infer<typeof CreateProductSchema>;

export const UpdateProductSchema = z.object({
  name: z.string().trim().min(2).max(200).optional(),
  description: z.string().trim().min(10).max(5000).optional(),
  categoryId: z.string().uuid().optional(),
  brandId: z.string().uuid().optional(),
  attributes: z.record(z.unknown()).optional(),
  searchKeywords: z.string().trim().max(500).optional(),
});
export type UpdateProductDto = z.infer<typeof UpdateProductSchema>;

export const PresignMediaUploadSchema = z.object({
  productId: z.string().uuid(),
  mimeType: AllowedMediaMimeTypeSchema,
  sizeBytes: z
    .number()
    .int()
    .positive()
    .max(5 * 1024 * 1024, 'Max media size is 5 MB'),
  altText: z.string().trim().min(3).max(200),
  provenanceSource: MediaProvenanceSourceSchema,
  rightsLicenseBasis: z.string().trim().min(3).max(200),
  displayOrder: z.number().int().min(0).default(0),
});
export type PresignMediaUploadDto = z.infer<typeof PresignMediaUploadSchema>;

export const ModerationDecisionRequestSchema = z
  .object({
    decision: z.enum(['APPROVED', 'REJECTED', 'REQUEST_CHANGES', 'ARCHIVED']),
    reason: z.string().trim().max(500).optional(),
    approvePendingMedia: z.boolean().default(true),
  })
  .refine(
    (val) =>
      val.decision === 'APPROVED' ||
      (typeof val.reason === 'string' && val.reason.trim().length >= 5),
    {
      message: 'Rejection, change request, or archival requires a reason of at least 5 characters',
      path: ['reason'],
    },
  );
export type ModerationDecisionRequestDto = z.infer<typeof ModerationDecisionRequestSchema>;

export const PublicCatalogQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  category: z.string().trim().max(120).optional(),
  brand: z.string().trim().max(120).optional(),
  sort: z.enum(['newest', 'name_asc', 'name_desc']).default('newest'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(48).default(12),
});
export type PublicCatalogQueryDto = z.infer<typeof PublicCatalogQuerySchema>;
