import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type {
  CreateBrandDto,
  CreateCategoryDto,
  CreateProductDto,
  ModerationDecisionRequestDto,
  PresignMediaUploadDto,
  PublicCatalogQueryDto,
  UpdateProductDto,
} from '@philpzo/contracts';
import { schema, type PhilpzoDatabase } from '@philpzo/database';
import { and, asc, desc, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import type { ApiEnv } from '../../common/env';
import { API_ENV, DRIZZLE_DB } from '../../infra/database.module';
import { AuditService } from '../audit/audit.service';
import type { AuthenticatedPrincipal } from '../identity/identity.types';
import {
  rankVendorOffersDeterministically,
  type RankedVendorOffer,
} from '../vendors/vendor-ranking';
import { validateAttributesAgainstSchema } from './attribute-validator';
import {
  ALLOWED_MIME_TO_EXT,
  MediaStorageAdapter,
  validateImageMagicBytes,
} from './media/media-storage.adapter';
import { CatalogSearchAdapter, type IndexedCatalogDocument } from './search/catalog-search.adapter';

export interface CatalogRequestMeta {
  correlationId?: string;
  ipAddress?: string;
  userAgent?: string;
}

@Injectable()
export class CatalogService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: PhilpzoDatabase,
    @Inject(API_ENV) private readonly env: ApiEnv,
    @Inject(MediaStorageAdapter) private readonly mediaStorage: MediaStorageAdapter,
    @Inject(CatalogSearchAdapter) private readonly searchAdapter: CatalogSearchAdapter,
    @Inject(AuditService) private readonly auditService: AuditService,
  ) {}

  async listPublicCategories() {
    const rows = await this.db
      .select()
      .from(schema.categories)
      .where(and(eq(schema.categories.status, 'ACTIVE'), eq(schema.categories.isRegulated, false)))
      .orderBy(asc(schema.categories.displayOrder), asc(schema.categories.name));

    const byId = new Map(rows.map((r) => [r.id, { ...r, children: [] as typeof rows }]));
    const roots: Array<(typeof rows)[number] & { children: typeof rows }> = [];

    for (const row of byId.values()) {
      if (row.parentId && byId.has(row.parentId)) {
        byId.get(row.parentId)!.children.push(row);
      } else if (!row.parentId) {
        roots.push(row);
      }
    }

    return { items: roots, flat: rows };
  }

  async getPublicCategoryBySlug(slug: string) {
    const [cat] = await this.db
      .select()
      .from(schema.categories)
      .where(
        and(
          eq(schema.categories.slug, slug),
          eq(schema.categories.status, 'ACTIVE'),
          eq(schema.categories.isRegulated, false),
        ),
      )
      .limit(1);

    if (!cat) {
      throw new NotFoundException({ code: 'CATEGORY_NOT_FOUND', message: 'Category not found' });
    }

    const children = await this.db
      .select()
      .from(schema.categories)
      .where(
        and(
          eq(schema.categories.parentId, cat.id),
          eq(schema.categories.status, 'ACTIVE'),
          eq(schema.categories.isRegulated, false),
        ),
      )
      .orderBy(asc(schema.categories.displayOrder), asc(schema.categories.name));

    return { ...cat, children };
  }

  async listPublicBrands() {
    const rows = await this.db
      .select()
      .from(schema.brands)
      .where(eq(schema.brands.status, 'ACTIVE'))
      .orderBy(asc(schema.brands.name));

    return { items: rows };
  }

  async listPublicProducts(query: PublicCatalogQueryDto) {
    let searchBackend: 'meilisearch' | 'postgres_fallback' = 'postgres_fallback';
    let meiliIds: string[] | null = null;

    if (query.q && query.q.length > 0) {
      const searchRes = await this.searchAdapter.searchPublicIds({
        q: query.q,
        categorySlug: query.category,
        brandSlug: query.brand,
        limit: query.limit * 3,
      });
      searchBackend = searchRes.backend;
      meiliIds = searchRes.hitIds;
      if (searchBackend === 'meilisearch' && meiliIds && meiliIds.length === 0) {
        return {
          items: [],
          pagination: { page: query.page, limit: query.limit, total: 0, totalPages: 0 },
          searchBackend,
        };
      }
    }

    const activeCats = await this.db
      .select()
      .from(schema.categories)
      .where(and(eq(schema.categories.status, 'ACTIVE'), eq(schema.categories.isRegulated, false)));

    let categoryIdsFilter: string[] | null = null;
    if (query.category) {
      const targetCat = activeCats.find((c) => c.slug === query.category);
      if (!targetCat) {
        return {
          items: [],
          pagination: { page: query.page, limit: query.limit, total: 0, totalPages: 0 },
          searchBackend,
        };
      }
      categoryIdsFilter = collectCategoryDescendantIds(targetCat.id, activeCats);
    }

    let brandIdFilter: string | null = null;
    if (query.brand) {
      const [brand] = await this.db
        .select({ id: schema.brands.id })
        .from(schema.brands)
        .where(and(eq(schema.brands.slug, query.brand), eq(schema.brands.status, 'ACTIVE')))
        .limit(1);
      if (!brand) {
        return {
          items: [],
          pagination: { page: query.page, limit: query.limit, total: 0, totalPages: 0 },
          searchBackend,
        };
      }
      brandIdFilter = brand.id;
    }

    const conditions = [
      eq(schema.products.moderationStatus, 'APPROVED'),
      eq(schema.products.publicationStatus, 'PUBLISHED'),
      eq(schema.categories.status, 'ACTIVE'),
      eq(schema.categories.isRegulated, false),
      eq(schema.brands.status, 'ACTIVE'),
    ];

    if (categoryIdsFilter && categoryIdsFilter.length > 0) {
      conditions.push(inArray(schema.products.categoryId, categoryIdsFilter));
    }
    if (brandIdFilter) {
      conditions.push(eq(schema.products.brandId, brandIdFilter));
    }
    if (meiliIds && meiliIds.length > 0) {
      conditions.push(inArray(schema.products.id, meiliIds));
    } else if (query.q && query.q.length > 0) {
      const pattern = `%${query.q}%`;
      conditions.push(
        or(
          ilike(schema.products.name, pattern),
          ilike(schema.products.description, pattern),
          ilike(schema.products.searchKeywords, pattern),
          ilike(schema.brands.name, pattern),
          ilike(schema.categories.name, pattern),
        )!,
      );
    }

    const orderExpr =
      query.sort === 'name_asc'
        ? asc(schema.products.name)
        : query.sort === 'name_desc'
          ? desc(schema.products.name)
          : desc(schema.products.createdAt);

    const offset = (query.page - 1) * query.limit;

    const [countRow] = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(schema.products)
      .innerJoin(schema.categories, eq(schema.products.categoryId, schema.categories.id))
      .innerJoin(schema.brands, eq(schema.products.brandId, schema.brands.id))
      .where(and(...conditions));

    const total = countRow?.count ?? 0;

    const rows = await this.db
      .select({
        product: schema.products,
        category: {
          id: schema.categories.id,
          slug: schema.categories.slug,
          name: schema.categories.name,
        },
        brand: {
          id: schema.brands.id,
          slug: schema.brands.slug,
          name: schema.brands.name,
          isDemo: schema.brands.isDemo,
        },
      })
      .from(schema.products)
      .innerJoin(schema.categories, eq(schema.products.categoryId, schema.categories.id))
      .innerJoin(schema.brands, eq(schema.products.brandId, schema.brands.id))
      .where(and(...conditions))
      .orderBy(orderExpr)
      .limit(query.limit)
      .offset(offset);

    const productIds = rows.map((r) => r.product.id);
    const approvedMedia =
      productIds.length > 0
        ? await this.db
            .select()
            .from(schema.mediaAssets)
            .where(
              and(
                inArray(schema.mediaAssets.productId, productIds),
                eq(schema.mediaAssets.uploadStatus, 'UPLOADED'),
                eq(schema.mediaAssets.moderationStatus, 'APPROVED'),
              ),
            )
            .orderBy(asc(schema.mediaAssets.displayOrder))
        : [];

    const variants =
      productIds.length > 0
        ? await this.db
            .select()
            .from(schema.productVariants)
            .where(
              and(
                inArray(schema.productVariants.productId, productIds),
                eq(schema.productVariants.status, 'ACTIVE'),
              ),
            )
            .orderBy(asc(schema.productVariants.displayOrder))
        : [];

    const variantIds = variants.map((v) => v.id);
    const offerRows =
      variantIds.length > 0
        ? await this.db
            .select({
              offer: schema.vendorOffers,
              vendor: {
                id: schema.vendors.id,
                slug: schema.vendors.slug,
                displayName: schema.vendors.displayName,
                publicStoreName: schema.vendors.publicStoreName,
                isDemo: schema.vendors.isDemo,
                demoDisclaimer: schema.vendors.demoDisclaimer,
              },
            })
            .from(schema.vendorOffers)
            .innerJoin(schema.vendors, eq(schema.vendorOffers.vendorId, schema.vendors.id))
            .where(
              and(
                inArray(schema.vendorOffers.productVariantId, variantIds),
                eq(schema.vendorOffers.moderationStatus, 'APPROVED'),
                eq(schema.vendorOffers.status, 'ACTIVE'),
                eq(schema.vendors.status, 'APPROVED'),
                eq(schema.vendors.kycStatus, 'APPROVED'),
              ),
            )
        : [];

    const mediaByProduct = new Map<string, typeof approvedMedia>();
    for (const m of approvedMedia) {
      if (!m.productId) continue;
      const list = mediaByProduct.get(m.productId) ?? [];
      list.push(m);
      mediaByProduct.set(m.productId, list);
    }

    const variantCountByProduct = new Map<string, number>();
    const defaultVariantByProduct = new Map<string, (typeof variants)[number]>();
    for (const v of variants) {
      variantCountByProduct.set(v.productId, (variantCountByProduct.get(v.productId) ?? 0) + 1);
      if (!defaultVariantByProduct.has(v.productId)) {
        defaultVariantByProduct.set(v.productId, v);
      }
    }

    const offersByProduct = new Map<string, typeof offerRows>();
    for (const row of offerRows) {
      const list = offersByProduct.get(row.offer.productId) ?? [];
      list.push(row);
      offersByProduct.set(row.offer.productId, list);
    }

    const items = rows.map((r) => {
      const media = (mediaByProduct.get(r.product.id) ?? []).map((m) => ({
        id: m.id,
        altText: m.altText,
        mimeType: m.mimeType,
        url: `/api/v1/catalog/media/${m.id}/content`,
        provenanceSource: m.provenanceSource,
      }));
      const defaultVar = defaultVariantByProduct.get(r.product.id) ?? null;
      const candidates = (offersByProduct.get(r.product.id) ?? []).map((o) => ({
        offerId: o.offer.id,
        vendorId: o.vendor.id,
        vendorSlug: o.vendor.slug,
        vendorDisplayName: o.vendor.publicStoreName ?? o.vendor.displayName,
        vendorIsDemo: o.vendor.isDemo,
        vendorDemoDisclaimer: o.vendor.demoDisclaimer,
        productId: o.offer.productId,
        productVariantId: o.offer.productVariantId,
        sellerSku: o.offer.sellerSku,
        currency: o.offer.currency,
        pricePaise: o.offer.pricePaise,
        compareAtPricePaise: o.offer.compareAtPricePaise,
        conditionNote: o.offer.conditionNote,
        dispatchHandlingDays: o.offer.dispatchHandlingDays,
        isDemo: o.offer.isDemo,
        approvedAt: o.offer.approvedAt,
      }));
      const rankedOffers = rankVendorOffersDeterministically(candidates);
      const bestOffer = rankedOffers[0] ?? null;
      const discountPercent =
        bestOffer &&
        bestOffer.compareAtPricePaise &&
        bestOffer.compareAtPricePaise > bestOffer.pricePaise
          ? Math.round(
              ((bestOffer.compareAtPricePaise - bestOffer.pricePaise) /
                bestOffer.compareAtPricePaise) *
                100,
            )
          : 0;

      return {
        id: r.product.id,
        slug: r.product.slug,
        name: r.product.name,
        description: r.product.description,
        attributes: r.product.attributes,
        isDemo: r.product.isDemo,
        demoLabel: r.product.demoLabel,
        category: r.category,
        brand: r.brand,
        variantCount: variantCountByProduct.get(r.product.id) ?? 0,
        defaultVariant: defaultVar
          ? {
              id: defaultVar.id,
              sku: defaultVar.sku,
              title: defaultVar.title,
              attributes: defaultVar.attributes,
            }
          : null,
        offerCount: rankedOffers.length,
        lowestOffer: bestOffer
          ? {
              offerId: bestOffer.offerId,
              variantId: bestOffer.productVariantId,
              pricePaise: bestOffer.pricePaise,
              formattedPriceInr: bestOffer.formattedPriceInr,
              compareAtPricePaise: bestOffer.compareAtPricePaise,
              formattedCompareAtInr: bestOffer.formattedCompareAtInr,
              savingsPaise: bestOffer.savingsPaise,
              discountPercent,
              vendorName: bestOffer.vendor.publicStoreName,
              dispatchHandlingDays: bestOffer.dispatchHandlingDays,
            }
          : null,
        primaryMedia: media[0] ?? null,
        createdAt: r.product.createdAt,
      };
    });

    return {
      items,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / query.limit),
      },
      searchBackend,
    };
  }

  async getPublicProductBySlug(slug: string) {
    const [row] = await this.db
      .select({
        product: schema.products,
        category: schema.categories,
        brand: schema.brands,
      })
      .from(schema.products)
      .innerJoin(schema.categories, eq(schema.products.categoryId, schema.categories.id))
      .innerJoin(schema.brands, eq(schema.products.brandId, schema.brands.id))
      .where(
        and(
          eq(schema.products.slug, slug),
          eq(schema.products.moderationStatus, 'APPROVED'),
          eq(schema.products.publicationStatus, 'PUBLISHED'),
          eq(schema.categories.status, 'ACTIVE'),
          eq(schema.categories.isRegulated, false),
          eq(schema.brands.status, 'ACTIVE'),
        ),
      )
      .limit(1);

    if (!row) {
      throw new NotFoundException({ code: 'PRODUCT_NOT_FOUND', message: 'Product not found' });
    }

    const variants = await this.db
      .select()
      .from(schema.productVariants)
      .where(
        and(
          eq(schema.productVariants.productId, row.product.id),
          eq(schema.productVariants.status, 'ACTIVE'),
        ),
      )
      .orderBy(asc(schema.productVariants.displayOrder));

    const media = await this.db
      .select()
      .from(schema.mediaAssets)
      .where(
        and(
          eq(schema.mediaAssets.productId, row.product.id),
          eq(schema.mediaAssets.uploadStatus, 'UPLOADED'),
          eq(schema.mediaAssets.moderationStatus, 'APPROVED'),
        ),
      )
      .orderBy(asc(schema.mediaAssets.displayOrder));

    const variantIds = variants.map((v) => v.id);
    const offerRows =
      variantIds.length > 0
        ? await this.db
            .select({
              offer: schema.vendorOffers,
              vendor: {
                id: schema.vendors.id,
                slug: schema.vendors.slug,
                displayName: schema.vendors.displayName,
                publicStoreName: schema.vendors.publicStoreName,
                isDemo: schema.vendors.isDemo,
                demoDisclaimer: schema.vendors.demoDisclaimer,
              },
            })
            .from(schema.vendorOffers)
            .innerJoin(schema.vendors, eq(schema.vendorOffers.vendorId, schema.vendors.id))
            .where(
              and(
                inArray(schema.vendorOffers.productVariantId, variantIds),
                eq(schema.vendorOffers.moderationStatus, 'APPROVED'),
                eq(schema.vendorOffers.status, 'ACTIVE'),
                eq(schema.vendors.status, 'APPROVED'),
                eq(schema.vendors.kycStatus, 'APPROVED'),
              ),
            )
        : [];

    const offersByVariantId: Record<string, RankedVendorOffer[]> = {};
    for (const v of variants) {
      const candidates = offerRows
        .filter((o) => o.offer.productVariantId === v.id)
        .map((o) => ({
          offerId: o.offer.id,
          vendorId: o.vendor.id,
          vendorSlug: o.vendor.slug,
          vendorDisplayName: o.vendor.publicStoreName ?? o.vendor.displayName,
          vendorIsDemo: o.vendor.isDemo,
          vendorDemoDisclaimer: o.vendor.demoDisclaimer,
          productId: o.offer.productId,
          productVariantId: o.offer.productVariantId,
          sellerSku: o.offer.sellerSku,
          currency: o.offer.currency,
          pricePaise: o.offer.pricePaise,
          compareAtPricePaise: o.offer.compareAtPricePaise,
          conditionNote: o.offer.conditionNote,
          dispatchHandlingDays: o.offer.dispatchHandlingDays,
          isDemo: o.offer.isDemo,
          approvedAt: o.offer.approvedAt,
        }));
      offersByVariantId[v.id] = rankVendorOffersDeterministically(candidates);
    }

    return {
      id: row.product.id,
      slug: row.product.slug,
      name: row.product.name,
      description: row.product.description,
      attributes: row.product.attributes,
      isDemo: row.product.isDemo,
      demoLabel: row.product.demoLabel,
      category: {
        id: row.category.id,
        slug: row.category.slug,
        name: row.category.name,
        attributeSchema: row.category.attributeSchema,
      },
      brand: {
        id: row.brand.id,
        slug: row.brand.slug,
        name: row.brand.name,
        description: row.brand.description,
        isDemo: row.brand.isDemo,
        demoDisclaimer: row.brand.demoDisclaimer,
      },
      variants,
      offersByVariantId,
      media: media.map((m) => ({
        id: m.id,
        altText: m.altText,
        mimeType: m.mimeType,
        sizeBytes: m.sizeBytes,
        checksumSha256: m.checksumSha256,
        provenanceSource: m.provenanceSource,
        rightsLicenseBasis: m.rightsLicenseBasis,
        displayOrder: m.displayOrder,
        url: `/api/v1/catalog/media/${m.id}/content`,
      })),
      createdAt: row.product.createdAt,
      updatedAt: row.product.updatedAt,
    };
  }

  async getPublicMediaContent(assetId: string) {
    const [asset] = await this.db
      .select()
      .from(schema.mediaAssets)
      .where(
        and(
          eq(schema.mediaAssets.id, assetId),
          eq(schema.mediaAssets.uploadStatus, 'UPLOADED'),
          eq(schema.mediaAssets.moderationStatus, 'APPROVED'),
        ),
      )
      .limit(1);

    if (!asset) {
      throw new NotFoundException({ code: 'MEDIA_NOT_FOUND', message: 'Media asset not found' });
    }

    if (asset.productId) {
      const [prod] = await this.db
        .select({
          moderationStatus: schema.products.moderationStatus,
          publicationStatus: schema.products.publicationStatus,
        })
        .from(schema.products)
        .where(eq(schema.products.id, asset.productId))
        .limit(1);

      if (!prod || prod.moderationStatus !== 'APPROVED' || prod.publicationStatus !== 'PUBLISHED') {
        throw new NotFoundException({ code: 'MEDIA_NOT_FOUND', message: 'Media asset not found' });
      }
    }

    const buffer = await this.mediaStorage.getObjectBuffer(asset.objectKey);
    return { mimeType: asset.mimeType, buffer };
  }

  async createCategory(
    actor: AuthenticatedPrincipal,
    dto: CreateCategoryDto,
    ctx: CatalogRequestMeta,
  ) {
    if (dto.parentId) {
      const [parent] = await this.db
        .select({ id: schema.categories.id })
        .from(schema.categories)
        .where(eq(schema.categories.id, dto.parentId))
        .limit(1);
      if (!parent) {
        throw new BadRequestException({
          code: 'INVALID_PARENT_CATEGORY',
          message: 'Parent category does not exist',
        });
      }
    }

    try {
      const [created] = await this.db.transaction(async (tx) => {
        const rows = await tx
          .insert(schema.categories)
          .values({
            parentId: dto.parentId ?? null,
            slug: dto.slug,
            name: dto.name,
            description: dto.description ?? null,
            status: dto.status,
            isRegulated: dto.isRegulated,
            isDemo: dto.isDemo,
            displayOrder: dto.displayOrder,
            seoTitle: dto.seoTitle ?? null,
            seoDescription: dto.seoDescription ?? null,
            attributeSchema: dto.attributeSchema,
          })
          .returning();

        await this.auditService.record(
          {
            actorUserId: actor.userId,
            actorRealm: actor.realm,
            action: 'CATALOG_CATEGORY_CREATED',
            targetType: 'category',
            targetId: rows[0]?.id ?? null,
            realm: actor.realm,
            correlationId: ctx.correlationId,
            ipAddress: ctx.ipAddress,
            userAgent: ctx.userAgent,
            metadata: { slug: dto.slug, isRegulated: dto.isRegulated },
          },
          tx,
        );

        return rows;
      });
      return created;
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new ConflictException({
          code: 'CATEGORY_SLUG_EXISTS',
          message: 'Category slug already exists',
        });
      }
      throw err;
    }
  }

  async createBrand(actor: AuthenticatedPrincipal, dto: CreateBrandDto, ctx: CatalogRequestMeta) {
    try {
      const [created] = await this.db.transaction(async (tx) => {
        const rows = await tx
          .insert(schema.brands)
          .values({
            slug: dto.slug,
            name: dto.name,
            description: dto.description ?? null,
            status: dto.status,
            isDemo: dto.isDemo,
            demoDisclaimer: dto.demoDisclaimer ?? null,
          })
          .returning();

        await this.auditService.record(
          {
            actorUserId: actor.userId,
            actorRealm: actor.realm,
            action: 'CATALOG_BRAND_CREATED',
            targetType: 'brand',
            targetId: rows[0]?.id ?? null,
            realm: actor.realm,
            correlationId: ctx.correlationId,
            ipAddress: ctx.ipAddress,
            userAgent: ctx.userAgent,
            metadata: { slug: dto.slug },
          },
          tx,
        );

        return rows;
      });
      return created;
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new ConflictException({
          code: 'BRAND_SLUG_EXISTS',
          message: 'Brand slug already exists',
        });
      }
      throw err;
    }
  }

  async createProduct(
    actor: AuthenticatedPrincipal,
    dto: CreateProductDto,
    ctx: CatalogRequestMeta,
  ) {
    const vendorId = resolveVendorScope(actor);

    const [category] = await this.db
      .select()
      .from(schema.categories)
      .where(eq(schema.categories.id, dto.categoryId))
      .limit(1);
    if (!category || category.status !== 'ACTIVE' || category.isRegulated) {
      throw new UnprocessableEntityException({
        code: 'INVALID_OR_REGULATED_CATEGORY',
        message: 'Category is inactive, missing, or disabled pending legal compliance review',
      });
    }

    const [brand] = await this.db
      .select()
      .from(schema.brands)
      .where(and(eq(schema.brands.id, dto.brandId), eq(schema.brands.status, 'ACTIVE')))
      .limit(1);
    if (!brand) {
      throw new UnprocessableEntityException({
        code: 'INVALID_BRAND',
        message: 'Brand is missing or inactive',
      });
    }

    const skuSet = new Set<string>();
    for (const v of dto.variants) {
      if (skuSet.has(v.sku)) {
        throw new ConflictException({
          code: 'DUPLICATE_SKU_IN_PAYLOAD',
          message: `Duplicate SKU "${v.sku}" in variants payload`,
        });
      }
      skuSet.add(v.sku);
    }

    const validation = validateAttributesAgainstSchema(
      category.attributeSchema,
      dto.attributes,
      dto.variants.map((v) => ({ sku: v.sku, attributes: v.attributes })),
    );
    if (!validation.valid) {
      throw new UnprocessableEntityException({
        code: 'ATTRIBUTE_VALIDATION_FAILED',
        message: 'Product or variant attributes do not satisfy category schema',
        details: validation.errors,
      });
    }

    try {
      const created = await this.db.transaction(async (tx) => {
        const [product] = await tx
          .insert(schema.products)
          .values({
            slug: dto.slug,
            name: dto.name,
            description: dto.description,
            categoryId: dto.categoryId,
            brandId: dto.brandId,
            submittedByUserId: actor.userId,
            submittedByVendorId: vendorId,
            moderationStatus: 'DRAFT',
            publicationStatus: 'UNPUBLISHED',
            isDemo: false,
            attributes: dto.attributes,
            searchKeywords: dto.searchKeywords ?? null,
          })
          .returning();

        if (!product) {
          throw new Error('Failed to create product');
        }

        const insertedVariants = await tx
          .insert(schema.productVariants)
          .values(
            dto.variants.map((v, idx) => ({
              productId: product.id,
              sku: v.sku,
              title: v.title,
              attributes: v.attributes,
              barcode: v.barcode ?? null,
              weightGrams: v.weightGrams ?? null,
              displayOrder: v.displayOrder ?? idx,
              status: v.status,
              isDemo: false,
            })),
          )
          .returning();

        await this.auditService.record(
          {
            actorUserId: actor.userId,
            actorRealm: actor.realm,
            action: 'CATALOG_PRODUCT_CREATED',
            targetType: 'product',
            targetId: product.id,
            realm: actor.realm,
            vendorId,
            correlationId: ctx.correlationId,
            ipAddress: ctx.ipAddress,
            userAgent: ctx.userAgent,
            metadata: { slug: product.slug, variantCount: insertedVariants.length },
          },
          tx,
        );

        return { ...product, variants: insertedVariants };
      });

      return created;
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new ConflictException({
          code: 'DUPLICATE_SLUG_OR_SKU',
          message: 'Product slug or variant SKU already exists',
        });
      }
      throw err;
    }
  }

  async updateProduct(
    actor: AuthenticatedPrincipal,
    productId: string,
    dto: UpdateProductDto,
    ctx: CatalogRequestMeta,
  ) {
    const [existing] = await this.db
      .select()
      .from(schema.products)
      .where(eq(schema.products.id, productId))
      .limit(1);

    if (!existing) {
      throw new NotFoundException({ code: 'PRODUCT_NOT_FOUND', message: 'Product not found' });
    }

    assertAuthoringAccess(actor, existing.submittedByVendorId);

    const targetCategoryId = dto.categoryId ?? existing.categoryId;
    const [category] = await this.db
      .select()
      .from(schema.categories)
      .where(eq(schema.categories.id, targetCategoryId))
      .limit(1);

    if (!category || category.status !== 'ACTIVE' || category.isRegulated) {
      throw new UnprocessableEntityException({
        code: 'INVALID_OR_REGULATED_CATEGORY',
        message: 'Target category is inactive, missing, or disabled pending legal review',
      });
    }

    if (dto.brandId) {
      const [brand] = await this.db
        .select({ id: schema.brands.id })
        .from(schema.brands)
        .where(and(eq(schema.brands.id, dto.brandId), eq(schema.brands.status, 'ACTIVE')))
        .limit(1);
      if (!brand) {
        throw new UnprocessableEntityException({
          code: 'INVALID_BRAND',
          message: 'Brand is missing or inactive',
        });
      }
    }

    const variants = await this.db
      .select()
      .from(schema.productVariants)
      .where(eq(schema.productVariants.productId, productId));

    const nextAttributes = dto.attributes ?? existing.attributes;
    const validation = validateAttributesAgainstSchema(
      category.attributeSchema,
      nextAttributes,
      variants.map((v) => ({ sku: v.sku, attributes: v.attributes })),
    );
    if (!validation.valid) {
      throw new UnprocessableEntityException({
        code: 'ATTRIBUTE_VALIDATION_FAILED',
        message: 'Updated product attributes do not satisfy category schema',
        details: validation.errors,
      });
    }

    const requiresReReview = existing.moderationStatus === 'APPROVED';
    const nextModerationStatus = requiresReReview ? 'PENDING_REVIEW' : existing.moderationStatus;
    const nextPublicationStatus = requiresReReview ? 'UNPUBLISHED' : existing.publicationStatus;

    const updated = await this.db.transaction(async (tx) => {
      const [row] = await tx
        .update(schema.products)
        .set({
          ...(dto.name !== undefined ? { name: dto.name } : {}),
          ...(dto.description !== undefined ? { description: dto.description } : {}),
          ...(dto.categoryId !== undefined ? { categoryId: dto.categoryId } : {}),
          ...(dto.brandId !== undefined ? { brandId: dto.brandId } : {}),
          ...(dto.attributes !== undefined ? { attributes: dto.attributes } : {}),
          ...(dto.searchKeywords !== undefined ? { searchKeywords: dto.searchKeywords } : {}),
          moderationStatus: nextModerationStatus,
          publicationStatus: nextPublicationStatus,
          updatedAt: new Date(),
        })
        .where(eq(schema.products.id, productId))
        .returning();

      await this.auditService.record(
        {
          actorUserId: actor.userId,
          actorRealm: actor.realm,
          action: requiresReReview
            ? 'CATALOG_PRODUCT_EDITED_RE_REVIEW_REQUIRED'
            : 'CATALOG_PRODUCT_UPDATED',
          targetType: 'product',
          targetId: productId,
          realm: actor.realm,
          vendorId: existing.submittedByVendorId,
          correlationId: ctx.correlationId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
        },
        tx,
      );

      return row;
    });

    if (requiresReReview) {
      await this.searchAdapter.removeProduct(productId);
    }

    return updated;
  }

  async submitProductForModeration(
    actor: AuthenticatedPrincipal,
    productId: string,
    ctx: CatalogRequestMeta,
  ) {
    const [existing] = await this.db
      .select()
      .from(schema.products)
      .where(eq(schema.products.id, productId))
      .limit(1);

    if (!existing) {
      throw new NotFoundException({ code: 'PRODUCT_NOT_FOUND', message: 'Product not found' });
    }

    assertAuthoringAccess(actor, existing.submittedByVendorId);

    if (existing.moderationStatus !== 'DRAFT' && existing.moderationStatus !== 'REJECTED') {
      throw new ConflictException({
        code: 'INVALID_MODERATION_TRANSITION',
        message: `Cannot submit product in state ${existing.moderationStatus}`,
      });
    }

    const [category] = await this.db
      .select()
      .from(schema.categories)
      .where(eq(schema.categories.id, existing.categoryId))
      .limit(1);
    const variants = await this.db
      .select()
      .from(schema.productVariants)
      .where(eq(schema.productVariants.productId, productId));

    if (variants.length === 0) {
      throw new UnprocessableEntityException({
        code: 'NO_VARIANTS',
        message: 'Product must have at least one variant before submission',
      });
    }

    const validation = validateAttributesAgainstSchema(
      category?.attributeSchema ?? [],
      existing.attributes,
      variants.map((v) => ({ sku: v.sku, attributes: v.attributes })),
    );
    if (!validation.valid) {
      throw new UnprocessableEntityException({
        code: 'ATTRIBUTE_VALIDATION_FAILED',
        message: 'Product attributes failed validation prior to submission',
        details: validation.errors,
      });
    }

    const resubmittedAt = new Date();
    const [updated] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .update(schema.products)
        .set({
          moderationStatus: 'PENDING_REVIEW',
          publicationStatus: 'UNPUBLISHED',
          updatedAt: resubmittedAt,
        })
        .where(eq(schema.products.id, productId))
        .returning();

      // Uploaded media rejected alongside an earlier product rejection re-enters review on resubmit
      await tx
        .update(schema.mediaAssets)
        .set({
          moderationStatus: 'PENDING_REVIEW',
          updatedAt: resubmittedAt,
        })
        .where(
          and(
            eq(schema.mediaAssets.productId, productId),
            eq(schema.mediaAssets.uploadStatus, 'UPLOADED'),
            eq(schema.mediaAssets.moderationStatus, 'REJECTED'),
          ),
        );

      await this.auditService.record(
        {
          actorUserId: actor.userId,
          actorRealm: actor.realm,
          action: 'CATALOG_PRODUCT_SUBMITTED',
          targetType: 'product',
          targetId: productId,
          realm: actor.realm,
          vendorId: existing.submittedByVendorId,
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

  async presignMediaUpload(
    actor: AuthenticatedPrincipal,
    dto: PresignMediaUploadDto,
    ctx: CatalogRequestMeta,
  ) {
    const ext = ALLOWED_MIME_TO_EXT[dto.mimeType];
    if (!ext) {
      throw new BadRequestException({
        code: 'UNSUPPORTED_MEDIA_TYPE',
        message: 'Only image/jpeg, image/png, and image/webp uploads are permitted',
      });
    }

    if (dto.sizeBytes > this.env.MEDIA_MAX_UPLOAD_BYTES) {
      throw new BadRequestException({
        code: 'MEDIA_TOO_LARGE',
        message: `Media exceeds maximum size of ${this.env.MEDIA_MAX_UPLOAD_BYTES} bytes`,
      });
    }

    const [product] = await this.db
      .select()
      .from(schema.products)
      .where(eq(schema.products.id, dto.productId))
      .limit(1);

    if (!product) {
      throw new NotFoundException({ code: 'PRODUCT_NOT_FOUND', message: 'Product not found' });
    }

    assertAuthoringAccess(actor, product.submittedByVendorId);

    const assetId = randomUUID();
    const objectKey = `catalog/pending/${product.id}/${assetId}.${ext}`;
    const presignedPutUrl = await this.mediaStorage.createPresignedPutUrl(
      objectKey,
      dto.mimeType,
      300,
    );

    const [asset] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .insert(schema.mediaAssets)
        .values({
          id: assetId,
          productId: product.id,
          uploadedByUserId: actor.userId,
          vendorId: product.submittedByVendorId,
          storageProvider: 's3_seaweedfs',
          bucket: this.env.S3_BUCKET_MEDIA,
          objectKey,
          mimeType: dto.mimeType,
          sizeBytes: dto.sizeBytes,
          altText: dto.altText,
          provenanceSource: dto.provenanceSource,
          rightsLicenseBasis: dto.rightsLicenseBasis,
          uploadStatus: 'PENDING_UPLOAD',
          moderationStatus: 'PENDING_REVIEW',
          displayOrder: dto.displayOrder,
          isDemo: false,
        })
        .returning();

      await this.auditService.record(
        {
          actorUserId: actor.userId,
          actorRealm: actor.realm,
          action: 'CATALOG_MEDIA_PRESIGNED',
          targetType: 'media_asset',
          targetId: assetId,
          realm: actor.realm,
          vendorId: product.submittedByVendorId,
          correlationId: ctx.correlationId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: { mimeType: dto.mimeType, provenanceSource: dto.provenanceSource },
        },
        tx,
      );

      return rows;
    });

    return {
      assetId: asset!.id,
      objectKey: asset!.objectKey,
      uploadMethod: 'PUT',
      presignedPutUrl,
      directProxyUploadPath: `/api/v1/catalog/media/${asset!.id}/upload`,
      expiresInSeconds: 300,
    };
  }

  async uploadMediaBinary(
    actor: AuthenticatedPrincipal,
    assetId: string,
    bodyBuffer: Buffer,
    ctx: CatalogRequestMeta,
  ) {
    const [asset] = await this.db
      .select()
      .from(schema.mediaAssets)
      .where(eq(schema.mediaAssets.id, assetId))
      .for('update')
      .limit(1);

    if (!asset) {
      throw new NotFoundException({ code: 'MEDIA_NOT_FOUND', message: 'Media asset not found' });
    }

    // A3: Protect approved media from overwrite
    if (asset.moderationStatus === 'APPROVED') {
      await this.auditService.record({
        actorUserId: actor.userId,
        actorRealm: actor.realm,
        action: 'CATALOG_MEDIA_OVERWRITE_BLOCKED',
        targetType: 'media_asset',
        targetId: assetId,
        realm: actor.realm,
        vendorId: asset.vendorId,
        correlationId: ctx.correlationId,
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
        metadata: { reason: 'approved_media_cannot_be_overwritten' },
      });
      throw new ConflictException({
        code: 'APPROVED_MEDIA_IMMUTABLE',
        message: 'Approved media cannot be overwritten. Create a new media asset instead.',
      });
    }

    assertAuthoringAccess(actor, asset.vendorId);

    if (
      bodyBuffer.length === 0 ||
      bodyBuffer.length > this.env.MEDIA_MAX_UPLOAD_BYTES ||
      !validateImageMagicBytes(bodyBuffer, asset.mimeType)
    ) {
      await this.db
        .update(schema.mediaAssets)
        .set({ uploadStatus: 'FAILED', updatedAt: new Date() })
        .where(eq(schema.mediaAssets.id, assetId));

      throw new UnprocessableEntityException({
        code: 'INVALID_IMAGE_BINARY',
        message: 'Uploaded file failed magic-byte or size validation for declared MIME type',
      });
    }

    const { sha256 } = await this.mediaStorage.putObject(
      asset.objectKey,
      bodyBuffer,
      asset.mimeType,
    );

    const [updated] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .update(schema.mediaAssets)
        .set({
          uploadStatus: 'UPLOADED',
          sizeBytes: bodyBuffer.length,
          checksumSha256: sha256,
          updatedAt: new Date(),
        })
        .where(eq(schema.mediaAssets.id, assetId))
        .returning();

      await this.auditService.record(
        {
          actorUserId: actor.userId,
          actorRealm: actor.realm,
          action: 'CATALOG_MEDIA_UPLOADED',
          targetType: 'media_asset',
          targetId: assetId,
          realm: actor.realm,
          vendorId: asset.vendorId,
          correlationId: ctx.correlationId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: { sizeBytes: bodyBuffer.length, checksumSha256: sha256 },
        },
        tx,
      );

      return rows;
    });

    return updated;
  }

  async completePresignedMediaUpload(
    actor: AuthenticatedPrincipal,
    assetId: string,
    ctx: CatalogRequestMeta,
  ) {
    const [asset] = await this.db
      .select()
      .from(schema.mediaAssets)
      .where(eq(schema.mediaAssets.id, assetId))
      .for('update')
      .limit(1);

    if (!asset) {
      throw new NotFoundException({ code: 'MEDIA_NOT_FOUND', message: 'Media asset not found' });
    }

    // A3: Protect approved media from overwrite
    if (asset.moderationStatus === 'APPROVED') {
      await this.auditService.record({
        actorUserId: actor.userId,
        actorRealm: actor.realm,
        action: 'CATALOG_MEDIA_OVERWRITE_BLOCKED',
        targetType: 'media_asset',
        targetId: assetId,
        realm: actor.realm,
        vendorId: asset.vendorId,
        correlationId: ctx.correlationId,
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
        metadata: { reason: 'approved_media_cannot_be_overwritten' },
      });
      throw new ConflictException({
        code: 'APPROVED_MEDIA_IMMUTABLE',
        message: 'Approved media cannot be overwritten. Create a new media asset instead.',
      });
    }

    assertAuthoringAccess(actor, asset.vendorId);

    const inspection = await this.mediaStorage.inspectUploadedObject(
      asset.objectKey,
      asset.mimeType,
      this.env.MEDIA_MAX_UPLOAD_BYTES,
    );

    if (!inspection.validMagic) {
      await this.db
        .update(schema.mediaAssets)
        .set({ uploadStatus: 'FAILED', updatedAt: new Date() })
        .where(eq(schema.mediaAssets.id, assetId));

      throw new UnprocessableEntityException({
        code: 'INVALID_IMAGE_BINARY',
        message: 'Uploaded object failed S3 magic-byte or size verification',
      });
    }

    const [updated] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .update(schema.mediaAssets)
        .set({
          uploadStatus: 'UPLOADED',
          sizeBytes: inspection.sizeBytes,
          checksumSha256: inspection.sha256,
          updatedAt: new Date(),
        })
        .where(eq(schema.mediaAssets.id, assetId))
        .returning();

      await this.auditService.record(
        {
          actorUserId: actor.userId,
          actorRealm: actor.realm,
          action: 'CATALOG_MEDIA_VERIFIED',
          targetType: 'media_asset',
          targetId: assetId,
          realm: actor.realm,
          vendorId: asset.vendorId,
          correlationId: ctx.correlationId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: { sizeBytes: inspection.sizeBytes, checksumSha256: inspection.sha256 },
        },
        tx,
      );

      return rows;
    });

    return updated;
  }

  async listModerationQueue(statusFilter?: string) {
    const targetStatus =
      statusFilter &&
      ['DRAFT', 'PENDING_REVIEW', 'APPROVED', 'REJECTED', 'ARCHIVED'].includes(statusFilter)
        ? (statusFilter as 'DRAFT' | 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED' | 'ARCHIVED')
        : 'PENDING_REVIEW';

    const rows = await this.db
      .select({
        product: schema.products,
        category: schema.categories,
        brand: schema.brands,
      })
      .from(schema.products)
      .innerJoin(schema.categories, eq(schema.products.categoryId, schema.categories.id))
      .innerJoin(schema.brands, eq(schema.products.brandId, schema.brands.id))
      .where(eq(schema.products.moderationStatus, targetStatus))
      .orderBy(asc(schema.products.updatedAt));

    const items = await Promise.all(
      rows.map(async (r) => {
        const variants = await this.db
          .select()
          .from(schema.productVariants)
          .where(eq(schema.productVariants.productId, r.product.id));
        const media = await this.db
          .select()
          .from(schema.mediaAssets)
          .where(eq(schema.mediaAssets.productId, r.product.id))
          .orderBy(asc(schema.mediaAssets.displayOrder));
        const validation = validateAttributesAgainstSchema(
          r.category.attributeSchema,
          r.product.attributes,
          variants.map((v) => ({ sku: v.sku, attributes: v.attributes })),
        );

        return {
          ...r.product,
          category: { id: r.category.id, name: r.category.name, slug: r.category.slug },
          brand: { id: r.brand.id, name: r.brand.name, slug: r.brand.slug },
          variants,
          media,
          attributeValidation: validation,
        };
      }),
    );

    return { items, status: targetStatus };
  }

  async getAdminProductReviewDetail(productId: string) {
    const [row] = await this.db
      .select({
        product: schema.products,
        category: schema.categories,
        brand: schema.brands,
      })
      .from(schema.products)
      .innerJoin(schema.categories, eq(schema.products.categoryId, schema.categories.id))
      .innerJoin(schema.brands, eq(schema.products.brandId, schema.brands.id))
      .where(eq(schema.products.id, productId))
      .limit(1);

    if (!row) {
      throw new NotFoundException({ code: 'PRODUCT_NOT_FOUND', message: 'Product not found' });
    }

    const variants = await this.db
      .select()
      .from(schema.productVariants)
      .where(eq(schema.productVariants.productId, productId))
      .orderBy(asc(schema.productVariants.displayOrder));

    const media = await this.db
      .select()
      .from(schema.mediaAssets)
      .where(eq(schema.mediaAssets.productId, productId))
      .orderBy(asc(schema.mediaAssets.displayOrder));

    const history = await this.db
      .select()
      .from(schema.catalogModerationRecords)
      .where(eq(schema.catalogModerationRecords.productId, productId))
      .orderBy(desc(schema.catalogModerationRecords.createdAt));

    const attributeValidation = validateAttributesAgainstSchema(
      row.category.attributeSchema,
      row.product.attributes,
      variants.map((v) => ({ sku: v.sku, attributes: v.attributes })),
    );

    return {
      ...row.product,
      category: row.category,
      brand: row.brand,
      variants,
      media,
      moderationHistory: history,
      attributeValidation,
    };
  }

  async moderateProduct(
    actor: AuthenticatedPrincipal,
    productId: string,
    dto: ModerationDecisionRequestDto,
    ctx: CatalogRequestMeta,
  ) {
    const [row] = await this.db
      .select({
        product: schema.products,
        category: schema.categories,
        brand: schema.brands,
      })
      .from(schema.products)
      .innerJoin(schema.categories, eq(schema.products.categoryId, schema.categories.id))
      .innerJoin(schema.brands, eq(schema.products.brandId, schema.brands.id))
      .where(eq(schema.products.id, productId))
      .limit(1);

    if (!row) {
      throw new NotFoundException({ code: 'PRODUCT_NOT_FOUND', message: 'Product not found' });
    }

    const fromStatus = row.product.moderationStatus;
    const toStatus =
      dto.decision === 'APPROVED'
        ? 'APPROVED'
        : dto.decision === 'REJECTED'
          ? 'REJECTED'
          : dto.decision === 'REQUEST_CHANGES'
            ? 'DRAFT'
            : 'ARCHIVED';

    if (dto.decision !== 'ARCHIVED' && fromStatus !== 'PENDING_REVIEW') {
      throw new ConflictException({
        code: 'INVALID_MODERATION_STATE',
        message: `Product must be in PENDING_REVIEW to apply decision ${dto.decision} (current: ${fromStatus})`,
      });
    }

    const variants = await this.db
      .select()
      .from(schema.productVariants)
      .where(eq(schema.productVariants.productId, productId));

    const validation = validateAttributesAgainstSchema(
      row.category.attributeSchema,
      row.product.attributes,
      variants.map((v) => ({ sku: v.sku, attributes: v.attributes })),
    );

    if (dto.decision === 'APPROVED') {
      if (row.category.isRegulated || row.category.status !== 'ACTIVE') {
        throw new UnprocessableEntityException({
          code: 'REGULATED_OR_INACTIVE_CATEGORY',
          message: 'Cannot approve a product in a regulated or inactive category',
        });
      }
      if (!validation.valid || variants.length === 0) {
        throw new UnprocessableEntityException({
          code: 'MODERATION_VALIDATION_FAILED',
          message: 'Product failed attribute or variant validation and cannot be approved',
          details: validation.errors,
        });
      }
    }

    const now = new Date();
    const publicationStatus = toStatus === 'APPROVED' ? 'PUBLISHED' : 'UNPUBLISHED';

    const updated = await this.db.transaction(async (tx) => {
      const [prod] = await tx
        .update(schema.products)
        .set({
          moderationStatus: toStatus,
          publicationStatus,
          lastModeratedBy: actor.userId,
          lastModeratedAt: now,
          rejectionReason: dto.decision === 'APPROVED' ? null : (dto.reason ?? null),
          updatedAt: now,
        })
        .where(eq(schema.products.id, productId))
        .returning();

      if (dto.decision === 'APPROVED' && dto.approvePendingMedia) {
        await tx
          .update(schema.mediaAssets)
          .set({ moderationStatus: 'APPROVED', updatedAt: now })
          .where(
            and(
              eq(schema.mediaAssets.productId, productId),
              eq(schema.mediaAssets.uploadStatus, 'UPLOADED'),
              eq(schema.mediaAssets.moderationStatus, 'PENDING_REVIEW'),
            ),
          );
      } else if (dto.decision === 'REJECTED') {
        await tx
          .update(schema.mediaAssets)
          .set({ moderationStatus: 'REJECTED', updatedAt: now })
          .where(
            and(
              eq(schema.mediaAssets.productId, productId),
              eq(schema.mediaAssets.uploadStatus, 'UPLOADED'),
              eq(schema.mediaAssets.moderationStatus, 'PENDING_REVIEW'),
            ),
          );
      }

      await tx.insert(schema.catalogModerationRecords).values({
        productId,
        moderatorUserId: actor.userId,
        fromStatus,
        toStatus,
        decision: dto.decision,
        reason: dto.reason ?? null,
        attributeValidationSnapshot: validation as unknown as Record<string, unknown>,
      });

      await tx.insert(schema.outboxEvents).values({
        aggregateType: 'product',
        aggregateId: productId,
        eventType: `CATALOG_PRODUCT_${dto.decision}`,
        correlationId: ctx.correlationId ?? null,
        payload: { productId, fromStatus, toStatus, publicationStatus },
      });

      await this.auditService.record(
        {
          actorUserId: actor.userId,
          actorRealm: actor.realm,
          action: `CATALOG_MODERATION_${dto.decision}`,
          targetType: 'product',
          targetId: productId,
          realm: actor.realm,
          vendorId: row.product.submittedByVendorId,
          correlationId: ctx.correlationId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: { fromStatus, toStatus, reason: dto.reason ?? null },
        },
        tx,
      );

      return prod;
    });

    if (toStatus === 'APPROVED') {
      const doc: IndexedCatalogDocument = {
        id: row.product.id,
        slug: row.product.slug,
        name: row.product.name,
        description: row.product.description,
        categorySlug: row.category.slug,
        categoryName: row.category.name,
        brandSlug: row.brand.slug,
        brandName: row.brand.name,
        searchKeywords: row.product.searchKeywords ?? '',
        isDemo: row.product.isDemo,
        demoLabel: row.product.demoLabel,
        createdAt: row.product.createdAt.toISOString(),
      };
      await this.searchAdapter.indexApprovedProduct(doc);
    } else {
      await this.searchAdapter.removeProduct(productId);
    }

    return updated;
  }

  async rebuildPublicSearchIndex(actor: AuthenticatedPrincipal, ctx: CatalogRequestMeta) {
    const rows = await this.db
      .select({
        product: schema.products,
        category: schema.categories,
        brand: schema.brands,
      })
      .from(schema.products)
      .innerJoin(schema.categories, eq(schema.products.categoryId, schema.categories.id))
      .innerJoin(schema.brands, eq(schema.products.brandId, schema.brands.id))
      .where(
        and(
          eq(schema.products.moderationStatus, 'APPROVED'),
          eq(schema.products.publicationStatus, 'PUBLISHED'),
          eq(schema.categories.status, 'ACTIVE'),
          eq(schema.categories.isRegulated, false),
          eq(schema.brands.status, 'ACTIVE'),
        ),
      );

    const docs: IndexedCatalogDocument[] = rows.map((r) => ({
      id: r.product.id,
      slug: r.product.slug,
      name: r.product.name,
      description: r.product.description,
      categorySlug: r.category.slug,
      categoryName: r.category.name,
      brandSlug: r.brand.slug,
      brandName: r.brand.name,
      searchKeywords: r.product.searchKeywords ?? '',
      isDemo: r.product.isDemo,
      demoLabel: r.product.demoLabel,
      createdAt: r.product.createdAt.toISOString(),
    }));

    const result = await this.searchAdapter.rebuildIndex(docs);

    await this.auditService.record({
      actorUserId: actor.userId,
      actorRealm: actor.realm,
      action: 'CATALOG_SEARCH_INDEX_REBUILT',
      targetType: 'search_index',
      realm: actor.realm,
      correlationId: ctx.correlationId,
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
      metadata: result,
    });

    return result;
  }

  /**
   * Used by admin moderators to preview uploaded (including unapproved) assets safely.
   */
  async getAdminMediaContent(assetId: string) {
    const [found] = await this.db
      .select()
      .from(schema.mediaAssets)
      .where(eq(schema.mediaAssets.id, assetId))
      .limit(1);
    if (!found || found.uploadStatus !== 'UPLOADED') {
      throw new NotFoundException({ code: 'MEDIA_NOT_FOUND', message: 'Media asset not found' });
    }
    const buffer = await this.mediaStorage.getObjectBuffer(found.objectKey);
    return { mimeType: found.mimeType, buffer };
  }
}

function collectCategoryDescendantIds(
  rootId: string,
  all: Array<{ id: string; parentId: string | null }>,
): string[] {
  const result = [rootId];
  const queue = [rootId];
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const item of all) {
      if (item.parentId === current && !result.includes(item.id)) {
        result.push(item.id);
        queue.push(item.id);
      }
    }
  }
  return result;
}

function resolveVendorScope(actor: AuthenticatedPrincipal): string | null {
  if (actor.realm === 'admin') {
    if (!actor.mfaVerified) {
      throw new ForbiddenException({
        code: 'MFA_REQUIRED',
        message: 'Verified admin MFA is required for catalog authoring',
      });
    }
    return null;
  }
  if (actor.realm === 'vendor') {
    const [firstVendor] = Array.from(actor.vendorIds);
    if (!firstVendor) {
      throw new ForbiddenException({
        code: 'VENDOR_SCOPE_FORBIDDEN',
        message: 'No active vendor tenancy associated with account',
      });
    }
    return firstVendor;
  }
  throw new ForbiddenException({
    code: 'REALM_FORBIDDEN',
    message: 'Realm not permitted to author catalog entries',
  });
}

function assertAuthoringAccess(actor: AuthenticatedPrincipal, ownerVendorId: string | null): void {
  if (actor.realm === 'admin') {
    if (!actor.mfaVerified) {
      throw new ForbiddenException({
        code: 'MFA_REQUIRED',
        message: 'Verified admin MFA is required for catalog authoring',
      });
    }
    return;
  }
  if (actor.realm === 'vendor') {
    if (!ownerVendorId || !actor.vendorIds.has(ownerVendorId)) {
      throw new ForbiddenException({
        code: 'VENDOR_SCOPE_FORBIDDEN',
        message: 'You do not have permission to modify another vendor’s catalog submission',
      });
    }
    return;
  }
  throw new ForbiddenException({
    code: 'REALM_FORBIDDEN',
    message: 'Realm not permitted to author catalog entries',
  });
}

function isUniqueViolation(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: string }).code === '23505'
  );
}
