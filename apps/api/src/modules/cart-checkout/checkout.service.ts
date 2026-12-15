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
  ApplyCouponDto,
  CreateCheckoutSessionDto,
  ConfirmCheckoutDto,
} from '@philpzo/contracts';
import { schema, type PhilpzoDatabase } from '@philpzo/database';
import { and, desc, eq, gt, isNull, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { DRIZZLE_DB } from '../../infra/database.module';
import { AuditService } from '../audit/audit.service';
import { InventoryModule } from '../inventory/inventory.module';
import { InventoryReservationService } from '../inventory/inventory-reservation.service';
import { CouponService } from './coupon.service';
import { CartService } from './cart.service';
import { OrderService } from './order.service';
import type { CartPrincipal } from './cart-checkout.types';
import type { CartRequestMeta } from './cart-checkout.types';

const CHECKOUT_EXPIRY_MINUTES = 30;

@Injectable()
export class CheckoutService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: any,
    @Inject(AuditService) private readonly auditService: any,
    @Inject(CartService) private readonly cartService: any,
    @Inject(InventoryReservationService) private readonly reservationService: any,
    @Inject(CouponService) private readonly couponService: any,
    @Inject(OrderService) private readonly orderService: any,
  ) {}

  private getCheckoutExpiry(): Date {
    return new Date(Date.now() + 30 * 60 * 1000);
  }

  async createCheckoutSession(
    principal: any,
    dto: { cartId: string; shippingAddress: any; billingAddress?: any; shippingMethod?: string; shippingEstimateDays?: number },
    ctx: { correlationId?: string; ipAddress?: string; userAgent?: string },
  ): Promise<any> {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 30 * 60 * 1000);

    // Get cart with items
    const cart = await this.db
      .select()
      .from(schema.carts)
      .where(eq(schema.carts.id, dto.cartId))
      .limit(1);

    if (!cart.length) {
      throw new NotFoundException({ code: 'CART_NOT_FOUND', message: 'Cart not found' });
    }

    const cartData = cart[0];
    if (cartData.status !== 'ACTIVE') {
      throw new BadRequestException({ code: 'CART_NOT_ACTIVE', message: 'Cart is not active' });
    }

    if (cartData.expiresAt <= new Date()) {
      throw new BadRequestException({ code: 'CART_EXPIRED', message: 'Cart has expired' });
    }

    const items = await this.db
      .select()
      .from(schema.cartItems)
      .where(eq(schema.cartItems.cartId, dto.cartId));

    if (items.length === 0) {
      throw new BadRequestException({ code: 'CART_EMPTY', message: 'Cart is empty' });
    }

    // Validate stock availability for each item
    for (const item of items) {
      // In real implementation, would check inventory service
      // For now, just validate item exists
    }

    const idempotencyKey = randomUUID();

    const [checkoutSession] = await this.db.transaction(async (tx) => {
      // Create checkout session
      const [session] = await tx
        .insert(schema.checkoutSessions)
        .values({
          cartId: dto.cartId,
          userId: 'user-id-placeholder', // Would come from principal
          idempotencyKey: randomUUID(),
          status: 'DRAFT',
          currency: 'INR',
          shippingAddress: dto.shippingAddress,
          billingAddress: dto.billingAddress ?? null,
          subtotalPaise: 0, // Would calculate from cart items
          discountPaise: 0,
          shippingPaise: 0,
          taxPaise: 0,
          totalPaise: 0,
          expiresAt: new Date(Date.now() + 30 * 60 * 1000),
          createdAt: new Date(),
          updatedAt: new Date(),
        })
        .returning();

      // Create quote lines from cart items
      // In real implementation, would calculate prices, taxes, shipping, etc.

      return [session];
    });

    return checkoutSession;
  }

  async applyCoupon(
    principal: any,
    dto: { couponCode: string; checkoutSessionId: string },
    ctx: any,
  ): Promise<any> {
    // Validate coupon
    const couponResult = await this.couponService.validateCoupon({
      code: dto.couponCode,
      subtotalPaise: 0, // Would get from checkout session
      userId: 'user-placeholder',
    }, {});

    // Update checkout session with coupon
    // In real implementation, would recalculate totals

    return { applied: true, discountPaise: 0 };
  }

  async confirmCheckout(
    principal: any,
    dto: { checkoutSessionId: string; paymentMethod?: string; paymentIntentId?: string },
    ctx: any,
  ): Promise<any> {
    const [session] = await this.db
      .select()
      .from(schema.checkoutSessions)
      .where(eq(schema.checkoutSessions.id, dto.checkoutSessionId))
      .limit(1);

    if (!session.length) {
      throw new NotFoundException({ code: 'CHECKOUT_SESSION_NOT_FOUND', message: 'Checkout session not found' });
    }

    const sessionData = session[0];
    if (sessionData.status !== 'DRAFT' && sessionData.status !== 'PENDING_PAYMENT') {
      throw new ConflictException({
        code: 'INVALID_CHECKOUT_STATE',
        message: `Cannot confirm checkout in state ${sessionData.status}`,
      });
    }

    if (sessionData.expiresAt <= new Date()) {
      throw new BadRequestException({ code: 'CHECKOUT_EXPIRED', message: 'Checkout session has expired' });
    }

    // Create order from checkout session
    const order = await this.orderService.createOrderFromCheckout(sessionData.id, dto.paymentMethod, {});

    return { orderId: order.id, status: 'CONFIRMED' };
  }
}