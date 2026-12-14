import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type {
  AdminOfferModerationDecisionDto,
  CreateVendorOfferDto,
  UpdateVendorOfferDto,
  VendorOfferModerationStatus,
} from '@philpzo/contracts';
import { schema, type PhilpzoDatabase } from '@philpzo/database';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { DRIZZLE_DB } from '../../infra/database.module';
import { AuditService } from '../audit/audit.service';
import type { AuthenticatedPrincipal } from '../identity/identity.types';
import { rankVendorOffersDeterministically, type RankedVendorOffer } from '@philpzo/contracts';
import {
  assertVendorOwnership,
  canTransitionOfferModeration,
  isPgUniqueViolation,
  resolveScopedVendorId,
  type VendorRequestMeta,
} from './vendor-state';

@Injectable()
export class VendorOffersService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: PhilpzoDatabase,
    @Inject(AuditService) private readonly auditService: AuditService,
  ) {}

  async listMyOffers(actor: AuthenticatedPrincipal, statusFilter?: string) {
    const vendorId = resolveScopedVendorId(actor);
    const validStatuses: VendorOfferModerationStatus[] = [
      'DRAFT',
      'PENDING_REVIEW',
      'APPROVED',
      'REJECTED',
      'NEEDS_CHANGES',
    ];
    const targetModeration =
      statusFilter && validStatuses.includes(statusFilter as VendorOfferModerationStatus)
        ? (statusFilter as VendorOfferModerationStatus)
        : undefined;

    const conditions = [eq(schema.vendorOffers.vendorId, vendorId)];
    if (targetModeration) {
      conditions.push(eq(schema.vendorOffers.moderationStatus, targetModeration));
    }

    const rows = await this.db
      .select({
        offer: schema.vendorOffers,
        product: {
          id: schema.products.id,
          slug: schema.products.slug,
          name: schema.products.name,
          isDemo: schema.products.isDemo,
        },
        variant: {
          id: schema.productVariants.id,
          sku: schema.productVariants.sku,
          title: schema.productVariants.title,
        },
      })
      .from(schema.vendorOffers)
      .innerJoin(schema.products, eq(schema.vendorOffers.productId, schema.products.id))
      .innerJoin(
        schema.productVariants,
        eq(schema.vendorOffers.productVariantId, schema.productVariants.id),
      )
      .where(and(...conditions))
      .orderBy(desc(schema.vendorOffers.updatedAt));

    return {
      vendorId,
      items: rows.map((r) => ({
        ...r.offer,
        product: r.product,
        variant: r.variant,
      })),
    };
  }

  async getMyOffer(actor: AuthenticatedPrincipal, offerId: string) {
    const [row] = await this.db
      .select({
        offer: schema.vendorOffers,
        product: schema.products,
        variant: schema.productVariants,
      })
      .from(schema.vendorOffers)
      .innerJoin(schema.products, eq(schema.vendorOffers.productId, schema.products.id))
      .innerJoin(
        schema.productVariants,
        eq(schema.vendorOffers.productVariantId, schema.productVariants.id),
      )
      .where(eq(schema.vendorOffers.id, offerId))
      .limit(1);

    if (!row) {
      throw new NotFoundException({ code: 'OFFER_NOT_FOUND', message: 'Vendor offer not found' });
    }
    assertVendorOwnership(actor, row.offer.vendorId);

    const history = await this.db
      .select()
      .from(schema.vendorOfferModerationRecords)
      .where(eq(schema.vendorOfferModerationRecords.offerId, row.offer.id))
      .orderBy(desc(schema.vendorOfferModerationRecords.createdAt));

    return {
      ...row.offer,
      product: {
        id: row.product.id,
        slug: row.product.slug,
        name: row.product.name,
      },
      variant: {
        id: row.variant.id,
        sku: row.variant.sku,
        title: row.variant.title,
      },
      moderationHistory: history,
    };
  }

  async createOffer(
    actor: AuthenticatedPrincipal,
    dto: CreateVendorOfferDto,
    ctx: VendorRequestMeta,
  ) {
    const vendorId = resolveScopedVendorId(actor);
    const [vendor] = await this.db
      .select()
      .from(schema.vendors)
      .where(eq(schema.vendors.id, vendorId))
      .limit(1);

    if (!vendor) {
      throw new NotFoundException({ code: 'VENDOR_NOT_FOUND', message: 'Vendor not found' });
    }

    if (vendor.status !== 'APPROVED' || vendor.kycStatus !== 'APPROVED') {
      throw new UnprocessableEntityException({
        code: 'VENDOR_NOT_APPROVED',
        message: `Vendor must be APPROVED with APPROVED KYC before creating offers (status: ${vendor.status}, kyc: ${vendor.kycStatus})`,
      });
    }

    const [variantRow] = await this.db
      .select({
        variant: schema.productVariants,
        product: schema.products,
        category: schema.categories,
      })
      .from(schema.productVariants)
      .innerJoin(schema.products, eq(schema.productVariants.productId, schema.products.id))
      .innerJoin(schema.categories, eq(schema.products.categoryId, schema.categories.id))
      .where(
        and(
          eq(schema.productVariants.id, dto.productVariantId),
          eq(schema.productVariants.productId, dto.productId),
        ),
      )
      .limit(1);

    if (!variantRow) {
      throw new NotFoundException({
        code: 'PRODUCT_VARIANT_NOT_FOUND',
        message: 'Master product or product variant does not exist',
      });
    }

    if (
      variantRow.variant.status !== 'ACTIVE' ||
      variantRow.product.moderationStatus !== 'APPROVED' ||
      variantRow.product.publicationStatus !== 'PUBLISHED' ||
      variantRow.category.status !== 'ACTIVE' ||
      variantRow.category.isRegulated
    ) {
      throw new UnprocessableEntityException({
        code: 'PRODUCT_VARIANT_NOT_ELIGIBLE_FOR_OFFERS',
        message:
          'Target master product/variant must be approved, active, published, and non-regulated',
      });
    }

    try {
      const [created] = await this.db.transaction(async (tx) => {
        const rows = await tx
          .insert(schema.vendorOffers)
          .values({
            vendorId,
            productId: dto.productId,
            productVariantId: dto.productVariantId,
            createdByUserId: actor.userId,
            sellerSku: dto.sellerSku,
            currency: 'INR',
            pricePaise: dto.pricePaise,
            compareAtPricePaise: dto.compareAtPricePaise ?? null,
            conditionNote: dto.conditionNote ?? null,
            dispatchHandlingDays: dto.dispatchHandlingDays ?? null,
            status: 'ACTIVE',
            moderationStatus: 'DRAFT',
            isDemo: false,
          })
          .returning();

        await this.auditService.record(
          {
            actorUserId: actor.userId,
            actorRealm: actor.realm,
            action: 'VENDOR_OFFER_CREATED',
            targetType: 'vendor_offer',
            targetId: rows[0]!.id,
            realm: actor.realm,
            vendorId,
            correlationId: ctx.correlationId,
            ipAddress: ctx.ipAddress,
            userAgent: ctx.userAgent,
            metadata: {
              productId: dto.productId,
              productVariantId: dto.productVariantId,
              pricePaise: dto.pricePaise,
            },
          },
          tx,
        );

        return rows;
      });

      return created;
    } catch (err) {
      if (isPgUniqueViolation(err)) {
        throw new ConflictException({
          code: 'OFFER_ALREADY_EXISTS_FOR_VARIANT',
          message: 'This vendor already has an offer for the selected master product variant',
        });
      }
      throw err;
    }
  }

  async updateOffer(
    actor: AuthenticatedPrincipal,
    offerId: string,
    dto: UpdateVendorOfferDto,
    ctx: VendorRequestMeta,
  ) {
    const [existing] = await this.db
      .select()
      .from(schema.vendorOffers)
      .where(eq(schema.vendorOffers.id, offerId))
      .for('update')
      .limit(1);

    if (!existing) {
      throw new NotFoundException({ code: 'OFFER_NOT_FOUND', message: 'Vendor offer not found' });
    }
    assertVendorOwnership(actor, existing.vendorId);

    // C3: Block modifications on PENDING_REVIEW offers
    if (existing.moderationStatus === 'PENDING_REVIEW') {
      throw new ConflictException({
        code: 'OFFER_PENDING_REVIEW_IMMUTABLE',
        message: 'Cannot modify an offer that is pending moderation review',
      });
    }

    const nextPricePaise = dto.pricePaise ?? existing.pricePaise;
    const nextCompareAt =
      dto.compareAtPricePaise !== undefined
        ? dto.compareAtPricePaise
        : existing.compareAtPricePaise;

    if (nextCompareAt !== null && nextCompareAt < nextPricePaise) {
      throw new BadRequestException({
        code: 'INVALID_COMPARE_AT_PRICE',
        message: 'compareAtPricePaise must be greater than or equal to pricePaise',
      });
    }

    const commercialFieldsChanged =
      (dto.pricePaise !== undefined && dto.pricePaise !== existing.pricePaise) ||
      (dto.compareAtPricePaise !== undefined &&
        dto.compareAtPricePaise !== existing.compareAtPricePaise) ||
      (dto.sellerSku !== undefined && dto.sellerSku !== existing.sellerSku) ||
      (dto.conditionNote !== undefined && dto.conditionNote !== existing.conditionNote) ||
      (dto.dispatchHandlingDays !== undefined &&
        dto.dispatchHandlingDays !== existing.dispatchHandlingDays);

    const requiresReReview = existing.moderationStatus === 'APPROVED' && commercialFieldsChanged;
    const nextModerationStatus: VendorOfferModerationStatus = requiresReReview
      ? 'PENDING_REVIEW'
      : existing.moderationStatus;

    const now = new Date();
    const [updated] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .update(schema.vendorOffers)
        .set({
          ...(dto.sellerSku !== undefined ? { sellerSku: dto.sellerSku } : {}),
          ...(dto.pricePaise !== undefined ? { pricePaise: dto.pricePaise } : {}),
          ...(dto.compareAtPricePaise !== undefined
            ? { compareAtPricePaise: dto.compareAtPricePaise }
            : {}),
          ...(dto.conditionNote !== undefined ? { conditionNote: dto.conditionNote } : {}),
          ...(dto.dispatchHandlingDays !== undefined
            ? { dispatchHandlingDays: dto.dispatchHandlingDays }
            : {}),
          ...(dto.status !== undefined ? { status: dto.status } : {}),
          moderationStatus: nextModerationStatus,
          ...(requiresReReview ? { submittedAt: now } : {}),
          updatedAt: now,
        })
        .where(eq(schema.vendorOffers.id, offerId))
        .returning();

      await this.auditService.record(
        {
          actorUserId: actor.userId,
          actorRealm: actor.realm,
          action: requiresReReview
            ? 'VENDOR_OFFER_EDITED_RE_REVIEW_REQUIRED'
            : 'VENDOR_OFFER_UPDATED',
          targetType: 'vendor_offer',
          targetId: offerId,
          realm: actor.realm,
          vendorId: existing.vendorId,
          correlationId: ctx.correlationId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: {
            requiresReReview,
            nextModerationStatus,
            pricePaise: nextPricePaise,
          },
        },
        tx,
      );

      return rows;
    });

    return updated;
  }

  async submitOfferForModeration(
    actor: AuthenticatedPrincipal,
    offerId: string,
    ctx: VendorRequestMeta,
  ) {
    const [row] = await this.db
      .select({
        offer: schema.vendorOffers,
        vendor: schema.vendors,
      })
      .from(schema.vendorOffers)
      .innerJoin(schema.vendors, eq(schema.vendorOffers.vendorId, schema.vendors.id))
      .where(eq(schema.vendorOffers.id, offerId))
      .limit(1);

    if (!row) {
      throw new NotFoundException({ code: 'OFFER_NOT_FOUND', message: 'Vendor offer not found' });
    }
    assertVendorOwnership(actor, row.offer.vendorId);

    if (row.vendor.status !== 'APPROVED' || row.vendor.kycStatus !== 'APPROVED') {
      throw new UnprocessableEntityException({
        code: 'VENDOR_NOT_APPROVED',
        message: 'Only APPROVED vendors with APPROVED KYC can submit offers for moderation',
      });
    }

    if (!canTransitionOfferModeration(row.offer.moderationStatus, 'PENDING_REVIEW')) {
      throw new ConflictException({
        code: 'INVALID_OFFER_MODERATION_TRANSITION',
        message: `Cannot submit offer in moderation state ${row.offer.moderationStatus}`,
      });
    }

    const now = new Date();
    const [updated] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .update(schema.vendorOffers)
        .set({
          moderationStatus: 'PENDING_REVIEW',
          submittedAt: now,
          rejectionReason: null,
          updatedAt: now,
        })
        .where(eq(schema.vendorOffers.id, offerId))
        .returning();

      await this.auditService.record(
        {
          actorUserId: actor.userId,
          actorRealm: actor.realm,
          action: 'VENDOR_OFFER_SUBMITTED',
          targetType: 'vendor_offer',
          targetId: offerId,
          realm: actor.realm,
          vendorId: row.offer.vendorId,
          correlationId: ctx.correlationId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: { pricePaise: row.offer.pricePaise },
        },
        tx,
      );

      return rows;
    });

    return updated;
  }

  // ==================== ADMIN OFFER MODERATION ====================

  async listAdminOfferQueue(statusFilter?: string) {
    const validStatuses: VendorOfferModerationStatus[] = [
      'PENDING_REVIEW',
      'DRAFT',
      'APPROVED',
      'REJECTED',
      'NEEDS_CHANGES',
    ];
    const targetStatus: VendorOfferModerationStatus =
      statusFilter && validStatuses.includes(statusFilter as VendorOfferModerationStatus)
        ? (statusFilter as VendorOfferModerationStatus)
        : 'PENDING_REVIEW';

    const rows = await this.db
      .select({
        offer: schema.vendorOffers,
        vendor: {
          id: schema.vendors.id,
          displayName: schema.vendors.displayName,
          status: schema.vendors.status,
          kycStatus: schema.vendors.kycStatus,
        },
        product: {
          id: schema.products.id,
          slug: schema.products.slug,
          name: schema.products.name,
        },
        variant: {
          id: schema.productVariants.id,
          sku: schema.productVariants.sku,
          title: schema.productVariants.title,
        },
      })
      .from(schema.vendorOffers)
      .innerJoin(schema.vendors, eq(schema.vendorOffers.vendorId, schema.vendors.id))
      .innerJoin(schema.products, eq(schema.vendorOffers.productId, schema.products.id))
      .innerJoin(
        schema.productVariants,
        eq(schema.vendorOffers.productVariantId, schema.productVariants.id),
      )
      .where(eq(schema.vendorOffers.moderationStatus, targetStatus))
      .orderBy(desc(schema.vendorOffers.updatedAt));

    return {
      status: targetStatus,
      items: rows.map((r) => ({
        ...r.offer,
        vendor: r.vendor,
        product: r.product,
        variant: r.variant,
      })),
    };
  }

  async getAdminOfferDetail(offerId: string) {
    const [row] = await this.db
      .select({
        offer: schema.vendorOffers,
        vendor: schema.vendors,
        product: schema.products,
        variant: schema.productVariants,
      })
      .from(schema.vendorOffers)
      .innerJoin(schema.vendors, eq(schema.vendorOffers.vendorId, schema.vendors.id))
      .innerJoin(schema.products, eq(schema.vendorOffers.productId, schema.products.id))
      .innerJoin(
        schema.productVariants,
        eq(schema.vendorOffers.productVariantId, schema.productVariants.id),
      )
      .where(eq(schema.vendorOffers.id, offerId))
      .limit(1);

    if (!row) {
      throw new NotFoundException({ code: 'OFFER_NOT_FOUND', message: 'Vendor offer not found' });
    }

    const history = await this.db
      .select()
      .from(schema.vendorOfferModerationRecords)
      .where(eq(schema.vendorOfferModerationRecords.offerId, row.offer.id))
      .orderBy(desc(schema.vendorOfferModerationRecords.createdAt));

    return {
      offer: row.offer,
      vendor: row.vendor,
      product: { id: row.product.id, slug: row.product.slug, name: row.product.name },
      variant: { id: row.variant.id, sku: row.variant.sku, title: row.variant.title },
      history,
    };
  }

  async moderateOffer(
    actor: AuthenticatedPrincipal,
    offerId: string,
    dto: AdminOfferModerationDecisionDto,
    ctx: VendorRequestMeta,
  ) {
    const [row] = await this.db
      .select({
        offer: schema.vendorOffers,
        vendor: schema.vendors,
        product: schema.products,
        variant: schema.productVariants,
      })
      .from(schema.vendorOffers)
      .innerJoin(schema.vendors, eq(schema.vendorOffers.vendorId, schema.vendors.id))
      .innerJoin(schema.products, eq(schema.vendorOffers.productId, schema.products.id))
      .innerJoin(
        schema.productVariants,
        eq(schema.vendorOffers.productVariantId, schema.productVariants.id),
      )
      .where(eq(schema.vendorOffers.id, offerId))
      .limit(1);

    if (!row) {
      throw new NotFoundException({ code: 'OFFER_NOT_FOUND', message: 'Vendor offer not found' });
    }

    const toStatus: VendorOfferModerationStatus = dto.decision;
    if (row.offer.moderationStatus !== 'PENDING_REVIEW') {
      throw new ConflictException({
        code: 'INVALID_OFFER_MODERATION_STATE',
        message: `Offer must be PENDING_REVIEW to apply decision ${dto.decision} (current: ${row.offer.moderationStatus})`,
      });
    }

    if (toStatus === 'APPROVED') {
      if (row.vendor.status !== 'APPROVED' || row.vendor.kycStatus !== 'APPROVED') {
        throw new UnprocessableEntityException({
          code: 'VENDOR_NOT_APPROVED',
          message: 'Cannot approve an offer belonging to a non-approved or unverified vendor',
        });
      }
      if (
        row.product.moderationStatus !== 'APPROVED' ||
        row.product.publicationStatus !== 'PUBLISHED' ||
        row.variant.status !== 'ACTIVE'
      ) {
        throw new UnprocessableEntityException({
          code: 'MASTER_VARIANT_NOT_ACTIVE',
          message: 'Cannot approve an offer for an unapproved or inactive master variant',
        });
      }
    }

    const now = new Date();
    const [updated] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .update(schema.vendorOffers)
        .set({
          moderationStatus: toStatus,
          lastModeratedBy: actor.userId,
          lastModeratedAt: now,
          rejectionReason: toStatus === 'APPROVED' ? null : (dto.reason ?? null),
          ...(toStatus === 'APPROVED' ? { approvedAt: row.offer.approvedAt ?? now } : {}),
          updatedAt: now,
        })
        .where(eq(schema.vendorOffers.id, offerId))
        .returning();

      await tx.insert(schema.vendorOfferModerationRecords).values({
        offerId: row.offer.id,
        vendorId: row.offer.vendorId,
        moderatorUserId: actor.userId,
        fromStatus: row.offer.moderationStatus,
        toStatus,
        decision: dto.decision,
        reason: dto.reason ?? null,
        pricePaiseSnapshot: row.offer.pricePaise,
      });

      await tx.insert(schema.outboxEvents).values({
        aggregateType: 'vendor_offer',
        aggregateId: row.offer.id,
        eventType: `VENDOR_OFFER_${dto.decision}`,
        correlationId: ctx.correlationId ?? null,
        payload: {
          offerId: row.offer.id,
          vendorId: row.offer.vendorId,
          productVariantId: row.offer.productVariantId,
          toStatus,
        },
      });

      await this.auditService.record(
        {
          actorUserId: actor.userId,
          actorRealm: actor.realm,
          action: `ADMIN_VENDOR_OFFER_${dto.decision}`,
          targetType: 'vendor_offer',
          targetId: row.offer.id,
          realm: actor.realm,
          vendorId: row.offer.vendorId,
          correlationId: ctx.correlationId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: {
            fromStatus: row.offer.moderationStatus,
            toStatus,
            reason: dto.reason ?? null,
          },
        },
        tx,
      );

      return rows;
    });

    return updated;
  }

  // ==================== PUBLIC CUSTOMER COMPARISON & RANKING ====================

  async listPublicVariantOffers(variantId: string) {
    const [variantRow] = await this.db
      .select({
        variant: schema.productVariants,
        product: schema.products,
        category: schema.categories,
      })
      .from(schema.productVariants)
      .innerJoin(schema.products, eq(schema.productVariants.productId, schema.products.id))
      .innerJoin(schema.categories, eq(schema.products.categoryId, schema.categories.id))
      .where(
        and(
          eq(schema.productVariants.id, variantId),
          eq(schema.productVariants.status, 'ACTIVE'),
          eq(schema.products.moderationStatus, 'APPROVED'),
          eq(schema.products.publicationStatus, 'PUBLISHED'),
          eq(schema.categories.status, 'ACTIVE'),
          eq(schema.categories.isRegulated, false),
        ),
      )
      .limit(1);

    if (!variantRow) {
      throw new NotFoundException({
        code: 'VARIANT_NOT_FOUND',
        message: 'Master product variant not found or not published',
      });
    }

    const byVariant = await this.getRankedOffersByVariantIds([variantId]);
    const offers = byVariant[variantId] ?? [];

    return {
      variant: {
        id: variantRow.variant.id,
        productId: variantRow.product.id,
        sku: variantRow.variant.sku,
        title: variantRow.variant.title,
      },
      rankingMode: 'DETERMINISTIC_PRICE_BASELINE',
      offers,
    };
  }

  async getRankedOffersByVariantIds(
    variantIds: string[],
  ): Promise<Record<string, RankedVendorOffer[]>> {
    if (variantIds.length === 0) {
      return {};
    }

    const rows = await this.db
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
        product: {
          id: schema.products.id,
          brandId: schema.products.brandId,
        },
        brand: {
          id: schema.brands.id,
          status: schema.brands.status,
        },
      })
      .from(schema.vendorOffers)
      .innerJoin(schema.vendors, eq(schema.vendorOffers.vendorId, schema.vendors.id))
      .innerJoin(schema.products, eq(schema.vendorOffers.productId, schema.products.id))
      .innerJoin(schema.brands, eq(schema.products.brandId, schema.brands.id))
      .where(
        and(
          inArray(schema.vendorOffers.productVariantId, variantIds),
          eq(schema.vendorOffers.moderationStatus, 'APPROVED'),
          eq(schema.vendorOffers.status, 'ACTIVE'),
          eq(schema.vendors.status, 'APPROVED'),
          eq(schema.vendors.kycStatus, 'APPROVED'),
          eq(schema.brands.status, 'ACTIVE'),
        ),
      );

    const grouped = new Map<string, Parameters<typeof rankVendorOffersDeterministically>[0]>();
    for (const r of rows) {
      const list = grouped.get(r.offer.productVariantId) ?? [];
      list.push({
        offerId: r.offer.id,
        vendorId: r.vendor.id,
        vendorSlug: r.vendor.slug,
        vendorDisplayName: r.vendor.publicStoreName ?? r.vendor.displayName,
        vendorIsDemo: r.vendor.isDemo,
        vendorDemoDisclaimer: r.vendor.demoDisclaimer,
        productId: r.offer.productId,
        productVariantId: r.offer.productVariantId,
        sellerSku: r.offer.sellerSku,
        currency: r.offer.currency,
        pricePaise: r.offer.pricePaise,
        compareAtPricePaise: r.offer.compareAtPricePaise,
        conditionNote: r.offer.conditionNote,
        dispatchHandlingDays: r.offer.dispatchHandlingDays,
        isDemo: r.offer.isDemo,
        approvedAt: r.offer.approvedAt,
      });
      grouped.set(r.offer.productVariantId, list);
    }

    const out: Record<string, RankedVendorOffer[]> = {};
    for (const vid of variantIds) {
      out[vid] = rankVendorOffersDeterministically(grouped.get(vid) ?? []);
    }
    return out;
  }
}
