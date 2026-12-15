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
  AddToCartDto,
  GetCartDto,
  RemoveFromCartDto,
  UpdateCartItemDto,
} from '@philpzo/contracts';
import { schema, type PhilpzoDatabase } from '@philpzo/database';
import { and, desc, eq, gt, isNull, lte, or } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { DRIZZLE_DB } from '../../infra/database.module';
import { AuditService } from '../audit/audit.service';
import { InventoryModule } from '../inventory/inventory.module';
import { InventoryBalanceService } from '../inventory/inventory-balance.service';
import { InventoryReservationService } from '../inventory/inventory-reservation.service';
import type { CartPrincipal } from './cart-checkout.types';
import type { CartRequestMeta } from './cart-checkout.types';

const CART_EXPIRY_DAYS = 7;
const CART_ITEM_MAX_QUANTITY = 100;

@Injectable()
export class CartService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: PhilpzoDatabase,
    @Inject(AuditService) private readonly auditService: AuditService,
  ) {}

  private getCartExpiry(): Date {
    return new Date(Date.now() + CART_EXPIRY_DAYS * 24 * 60 * 60 * 1000);
  }

  async getOrCreateCart(principal: CartPrincipal, ctx: { correlationId?: string; ipAddress?: string; userAgent?: string }): Promise<{ id: string }> {
    const userId = principal.userId;

    if (userId) {
      // Try to find existing active cart for user
      const [existing] = await this.db
        .select({ id: schema.carts.id })
        .from(schema.carts)
        .where(
          and(
            eq(schema.carts.userId, userId),
            eq(schema.carts.status, 'ACTIVE'),
            gt(schema.carts.expiresAt, new Date()),
          )
        )
        .limit(1);

      if (existing) {
        return existing;
      }
    }

    // Check for session-based cart
    // In a real implementation, we'd get sessionId from the request
    // For now, create a new cart
    const now = new Date();
    const expiresAt = this.getCartExpiry();

    const [created] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .insert(schema.carts)
        .values({
          userId: userId ?? null,
          sessionId: null, // Would come from session
          status: 'ACTIVE',
          currency: 'INR',
          expiresAt,
          createdAt: now,
          updatedAt: now,
        })
        .returning({ id: schema.carts.id });

      return rows;
    });

    return created;
  }

  async getCart(principal: CartPrincipal, ctx: { correlationId?: string; ipAddress?: string; userAgent?: string }): Promise<{
    id: string;
    status: string;
    currency: string;
    expiresAt: Date;
    items: Array<{
      id: string;
      productVariantId: string;
      quantity: number;
      unitPricePaise: number;
      compareAtPricePaise: number | null;
      sellerId: string | null;
      fulfilmentType: string;
      storeId: string | null;
      addedAt: Date;
      updatedAt: Date;
    }>;
    subtotalPaise: number;
    itemCount: number;
    expiresAt: Date;
  }> {
    const cartId = await this.getOrCreateCart(principal, {}).then((c) => c.id);

    const [cart] = await this.db
      .select()
      .from(schema.carts)
      .where(eq(schema.carts.id, cartId))
      .limit(1);

    if (!cart) {
      throw new NotFoundException({ code: 'CART_NOT_FOUND', message: 'Cart not found' });
    }

    if (cart.status !== 'ACTIVE') {
      throw new BadRequestException({
        code: 'CART_NOT_ACTIVE',
        message: `Cart is ${cart.status.toLowerCase()}`,
      });
    }

    if (cart.expiresAt <= new Date()) {
      // Mark as expired
      await this.db
        .update(schema.carts)
        .set({ status: 'EXPIRED', updatedAt: new Date() })
        .where(eq(schema.carts.id, cartId));
      throw new BadRequestException({
        code: 'CART_EXPIRED',
        message: 'Cart has expired',
      });
    }

    const items = await this.db
      .select({
        id: schema.cartItems.id,
        productVariantId: schema.cartItems.productVariantId,
        quantity: schema.cartItems.quantity,
        unitPricePaise: schema.cartItems.unitPricePaise,
        compareAtPricePaise: schema.cartItems.compareAtPricePaise,
        sellerId: schema.cartItems.sellerId,
        fulfilmentType: schema.cartItems.fulfilmentType,
        storeId: schema.cartItems.storeId,
        addedAt: schema.cartItems.addedAt,
        updatedAt: schema.cartItems.updatedAt,
      })
      .from(schema.cartItems)
      .where(eq(schema.cartItems.cartId, cartId))
      .orderBy(schema.cartItems.addedAt);

    // Calculate subtotal
    const subtotalPaise = items.reduce((sum, item) => sum + item.unitPricePaise * item.quantity, 0);
    const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);

    return {
      id: cart.id,
      status: cart.status,
      currency: cart.currency,
      expiresAt: cart.expiresAt,
      items: items.map((item) => ({
        ...item,
        productVariantId: item.productVariantId,
        quantity: item.quantity,
        unitPricePaise: item.unitPricePaise,
        compareAtPricePaise: item.compareAtPricePaise,
        sellerId: item.sellerId,
        fulfilmentType: item.fulfilmentType,
        storeId: item.storeId,
        addedAt: item.addedAt,
        updatedAt: item.updatedAt,
      })),
      subtotalPaise,
      itemCount,
      expiresAt: cart.expiresAt,
    };
  }

  async addToCart(
    principal: CartPrincipal,
    dto: { productVariantId: string; quantity: number; sellerId?: string; fulfilmentType?: string; storeId?: string },
    ctx: { correlationId?: string; ipAddress?: string; userAgent?: string },
  ): Promise<{ cartItemId: string }> {
    const cart = await this.getOrCreateCart(principal, {});
    const now = new Date();

    // Validate variant exists and get price
    const [variant] = await this.db
      .select({
        id: schema.productVariants.id,
        sku: schema.productVariants.sku,
        title: schema.productVariants.title,
        productId: schema.productVariants.productId,
      })
      .from(schema.productVariants)
      .where(eq(schema.productVariants.id, dto.productVariantId))
      .limit(1);

    if (!variant) {
      throw new NotFoundException({ code: 'VARIANT_NOT_FOUND', message: 'Product variant not found' });
    }

    // Check stock availability (simplified - in real implementation would check inventory service)
    // For now, just validate the variant exists

    const existingItem = await this.db
      .select()
      .from(schema.cartItems)
      .where(
        and(
          eq(schema.cartItems.cartId, dto.cartId ?? (await this.getOrCreateCart(principal, {})).id),
          eq(schema.cartItems.productVariantId, dto.productVariantId),
          eq(schema.cartItems.sellerId, dto.sellerId ?? null),
          eq(schema.cartItems.fulfilmentType, dto.fulfilmentType ?? 'STANDARD'),
          eq(schema.cartItems.storeId, dto.storeId ?? null),
        )
      )
      .limit(1);

    const cartId = (await this.getOrCreateCart(principal, {})).id;

    if (existingItem.length > 0) {
      // Update existing item
      const newQuantity = existingItem[0].quantity + dto.quantity;
      if (newQuantity > 100) {
        throw new BadRequestException({
          code: 'QUANTITY_EXCEEDED',
          message: 'Cannot exceed maximum quantity of 100 per item',
        });
      }

      const [updated] = await this.db
        .update(schema.cartItems)
        .set({
          quantity: newQuantity,
          updatedAt: new Date(),
        })
        .where(eq(schema.cartItems.id, existingItem[0].id))
        .returning({ id: schema.cartItems.id });

      return { cartItemId: updated.id };
    }

    // Create new cart item
    const unitPricePaise = 0; // In real implementation, would fetch from vendor offers

    const [created] = await this.db
      .insert(schema.cartItems)
      .values({
        cartId,
        productVariantId: dto.productVariantId,
        quantity: dto.quantity,
        unitPricePaise: dto.unitPricePaise ?? 0,
        compareAtPricePaise: dto.compareAtPricePaise ?? null,
        sellerId: dto.sellerId ?? null,
        fulfilmentType: dto.fulfilmentType ?? 'STANDARD',
        storeId: dto.storeId ?? null,
      })
      .returning({ id: schema.cartItems.id });

    return { cartItemId: created.id };
  }

  async updateCartItem(
    principal: CartPrincipal,
    cartItemId: string,
    dto: { quantity: number },
    ctx: { correlationId?: string; ipAddress?: string; userAgent?: string },
  ): Promise<void> {
    if (dto.quantity < 0 || dto.quantity > 100) {
      throw new BadRequestException({
        code: 'INVALID_QUANTITY',
        message: 'Quantity must be between 0 and 100',
      });
    }

    const [item] = await this.db
      .select()
      .from(schema.cartItems)
      .where(eq(schema.cartItems.id, cartItemId))
      .limit(1);

    if (!item) {
      throw new NotFoundException({ code: 'CART_ITEM_NOT_FOUND', message: 'Cart item not found' });
    }

    if (dto.quantity === 0) {
      await this.db.delete(schema.cartItems).where(eq(schema.cartItems.id, cartItemId));
    } else {
      await this.db
        .update(schema.cartItems)
        .set({ quantity: dto.quantity, updatedAt: new Date() })
        .where(eq(schema.cartItems.id, cartItemId));
    }
  }

  async removeFromCart(
    principal: CartPrincipal,
    cartItemId: string,
    ctx: { correlationId?: string; ipAddress?: string; userAgent?: string },
  ): Promise<void> {
    await this.db.delete(schema.cartItems).where(eq(schema.cartItems.id, cartItemId));
  }

  async clearCart(principal: CartPrincipal, ctx: { correlationId?: string; ipAddress?: string; userAgent?: string }): Promise<void> {
    const cartId = (await this.getOrCreateCart(principal, {})).id;
    await this.db.delete(schema.cartItems).where(eq(schema.cartItems.cartId, cartId));
  }
}