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
  CreateCouponDto,
  ValidateCouponDto,
} from '@philpzo/contracts';
import { schema, type PhilpzoDatabase } from '@philpzo/database';
import { and, desc, eq, gt, isNull, lte, sql } from 'drizzle-orm';
import { DRIZZLE_DB } from '../../infra/database.module';
import { AuditService } from '../audit/audit.service';
import type { CartPrincipal } from './cart-checkout.types';

@Injectable()
export class CouponService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: any,
    @Inject(AuditService) private readonly auditService: any,
  ) {}

  async createCoupon(
    actor: any,
    dto: any,
    ctx: any,
  ): Promise<any> {
    if (actor.realm !== 'admin' && actor.realm !== 'operations') {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'Coupon creation requires admin or operations privileges',
      });
    }

    if (dto.type === 'PERCENTAGE_OFF' && (!dto.valuePercent || dto.valuePercent < 1 || dto.valuePercent > 100)) {
      throw new BadRequestException({
        code: 'INVALID_PERCENTAGE',
        message: 'Percentage off must be between 1 and 100',
      });
    }

    if (dto.type === 'FLAT_AMOUNT_OFF' && (!dto.valuePaise || dto.valuePaise <= 0)) {
      throw new BadRequestException({
        code: 'INVALID_FLAT_AMOUNT',
        message: 'Flat amount off must be positive',
      });
    }

    if (dto.type === 'FREE_SHIPPING') {
      // No additional validation needed
    }

    if (dto.type === 'BUY_X_GET_Y') {
      // Additional validation for BOGO
    }

    const now = new Date();
    const validFrom = dto.validFrom ? new Date(dto.validFrom) : now;
    const validUntil = dto.validUntil ? new Date(dto.validUntil) : null;

    if (validUntil && validUntil <= validFrom) {
      throw new BadRequestException({
        code: 'INVALID_DATE_RANGE',
        message: 'Valid until must be after valid from',
      });
    }

    try {
      const [created] = await this.db.transaction(async (tx) => {
        const rows = await tx
          .insert(schema.coupons)
          .values({
            code: dto.code.toUpperCase(),
            name: dto.name,
            description: dto.description ?? null,
            type: dto.type,
            valuePaise: dto.valuePaise ?? null,
            valuePercent: dto.valuePercent ?? null,
            maxDiscountPaise: dto.maxDiscountPaise ?? null,
            minOrderPaise: dto.minOrderPaise ?? 0,
            maxUsesTotal: dto.maxUsesTotal ?? null,
            maxUsesPerUser: dto.maxUsesPerUser ?? 1,
            usedCount: 0,
            validFrom,
            validUntil,
            status: 'ACTIVE',
            applicableVendorIds: dto.applicableVendorIds ?? null,
            applicableCategoryIds: dto.applicableCategoryIds ?? null,
            applicableVariantIds: dto.applicableVariantIds ?? null,
            stackable: dto.stackable ?? false,
            createdAt: new Date(),
            updatedAt: new Date(),
          })
          .returning();

        return rows;
      });

      return created;
    } catch (err) {
      if (this.isUniqueViolation(err)) {
        throw new ConflictException({
          code: 'COUPON_CODE_EXISTS',
          message: 'Coupon code already exists',
        });
      }
      throw err;
    }
  }

  async validateCoupon(
    dto: { code: string; subtotalPaise: number; userId: string; vendorIds?: string[]; categoryIds?: string[]; variantIds?: string[] },
    ctx: any,
  ): Promise<any> {
    const code = dto.code.toUpperCase();
    const now = new Date();

    const [coupon] = await this.db
      .select()
      .from(schema.coupons)
      .where(eq(schema.coupons.code, code))
      .limit(1);

    if (!coupon) {
      throw new NotFoundException({ code: 'COUPON_NOT_FOUND', message: 'Coupon not found' });
    }

    if (coupon.status !== 'ACTIVE') {
      throw new BadRequestException({ code: 'COUPON_INACTIVE', message: 'Coupon is not active' });
    }

    if (coupon.validFrom > new Date()) {
      throw new BadRequestException({ code: 'COUPON_NOT_YET_VALID', message: 'Coupon is not yet valid' });
    }

    if (coupon.validUntil && coupon.validUntil <= new Date()) {
      throw new BadRequestException({ code: 'COUPON_EXPIRED', message: 'Coupon has expired' });
    }

    if (coupon.maxUsesTotal && coupon.usedCount >= coupon.maxUsesTotal) {
      throw new BadRequestException({ code: 'COUPON_EXHAUSTED', message: 'Coupon usage limit reached' });
    }

    if (coupon.validFrom > now) {
      throw new BadRequestException({ code: 'COUPON_NOT_YET_VALID', message: 'Coupon is not yet valid' });
    }

    // Check minimum order
    if (coupon.minOrderPaise > 0 && dto.subtotalPaise < coupon.minOrderPaise) {
      throw new BadRequestException({
        code: 'MIN_ORDER_NOT_MET',
        message: `Minimum order of ${coupon.minOrderPaise} paise required`,
      });
    }

    // Check user usage limit
    const userRedemptions = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(schema.couponRedemptions)
      .where(and(eq(schema.couponRedemptions.couponId, coupon.id), eq(schema.couponRedemptions.userId, dto.userId)));

    if (userRedemptions[0]?.count >= coupon.maxUsesPerUser) {
      throw new BadRequestException({ code: 'COUPON_USER_LIMIT', message: 'User has reached max uses for this coupon' });
    }

    // Check total usage limit
    if (coupon.maxUsesTotal && coupon.usedCount >= coupon.maxUsesTotal) {
      throw new BadRequestException({ code: 'COUPON_EXHAUSTED', message: 'Coupon usage limit reached' });
    }

    // Check applicability
    // TODO: Check vendorIds, categoryIds, variantIds if specified

    // Calculate discount
    let discountPaise = 0;
    if (coupon.type === 'PERCENTAGE_OFF') {
      discountPaise = Math.floor(dto.subtotalPaise * (coupon.valuePercent || 0) / 100);
    } else if (coupon.type === 'FLAT_AMOUNT_OFF') {
      discountPaise = coupon.valuePaise || 0;
    } else if (coupon.type === 'FREE_SHIPPING') {
      // Shipping discount handled separately
      discountPaise = 0; // Shipping discount handled in checkout
    }

    // Apply max discount cap
    if (coupon.maxDiscountPaise && discountPaise > coupon.maxDiscountPaise) {
      discountPaise = coupon.maxDiscountPaise;
    }

    // Ensure discount doesn't exceed subtotal
    if (discountPaise > dto.subtotalPaise) {
      discountPaise = dto.subtotalPaise;
    }

    return {
      couponId: coupon.id,
      couponCode: coupon.code,
      discountPaise,
      type: coupon.type,
      freeShipping: coupon.type === 'FREE_SHIPPING',
    };
  }

  async applyCoupon(
    principal: any,
    dto: { couponCode: string; checkoutSessionId: string },
    ctx: any,
  ): Promise<any> {
    // Validate coupon
    const validation = await this.validateCoupon({
      code: dto.couponCode,
      subtotalPaise: 0, // Would get from checkout session
      userId: 'user-placeholder',
    }, {});

    // Update checkout session with coupon
    // In real implementation, would recalculate totals

    return { applied: true, discountPaise: 0 };
  }

  private isUniqueViolation(err: unknown): boolean {
    return (
      typeof err === 'object' &&
      err !== null &&
      'code' in err &&
      (err as { code?: string }).code === '23505'
    );
  }
}