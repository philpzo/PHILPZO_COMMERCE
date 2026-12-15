import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { CancelOrderDto, CreateReturnDto, ApproveReturnDto } from '@philpzo/contracts';
import { schema, type PhilpzoDatabase } from '@philpzo/database';
import { and, desc, eq, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { DRIZZLE_DB } from '../../infra/database.module';
import { AuditService } from '../audit/audit.service';
import { InventoryReservationService } from '../inventory/inventory-reservation.service';
import { InventoryMovementService } from '../inventory/inventory-movement.service';
import type { CartPrincipal } from './cart-checkout.types';
import type { CartRequestMeta } from './cart-checkout.types';

function generateOrderNumber(): string {
  const now = new Date();
  const year = now.getFullYear();
  const random = randomUUID().slice(0, 6).toUpperCase();
  return `PH-${year}-${random}`;
}

@Injectable()
export class OrderService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: any,
    @Inject(AuditService) private readonly auditService: any,
    @Inject(InventoryReservationService) private readonly reservationService: any,
    @Inject(InventoryMovementService) private readonly movementService: any,
  ) {}

  async createOrderFromCheckout(
    checkoutSessionId: string,
    paymentMethod: string,
    ctx: { correlationId?: string; ipAddress?: string; userAgent?: string },
  ): Promise<any> {
    const [session] = await this.db
      .select()
      .from(schema.checkoutSessions)
      .where(eq(schema.checkoutSessions.id, checkoutSessionId))
      .limit(1);

    if (!session.length) {
      throw new NotFoundException({ code: 'CHECKOUT_SESSION_NOT_FOUND', message: 'Checkout session not found' });
    }

    const sessionData = session[0];
    if (sessionData.status !== 'DRAFT' && sessionData.status !== 'PENDING_PAYMENT') {
      throw new ConflictException({
        code: 'INVALID_CHECKOUT_STATE',
        message: `Cannot create order from checkout in state ${sessionData.status}`,
      });
    }

    // Get quote lines
    const quoteLines = await this.db
      .select()
      .from(schema.quoteLines)
      .where(eq(schema.quoteLines.checkoutSessionId, checkoutSessionId));

    if (quoteLines.length === 0) {
      throw new BadRequestException({ code: 'NO_QUOTE_LINES', message: 'No items in checkout session' });
    }

    // Group by vendor for vendor orders
    const linesByVendor = new Map<string, typeof quoteLines>();
    for (const line of quoteLines) {
      const sellerId = line.sellerId || 'platform';
      const existing = linesByVendor.get(sellerId) || [];
      existing.push(line);
      linesByVendor.set(sellerId, existing);
    }

    const orderNumber = this.generateOrderNumber();
    const now = new Date();

    const order = await this.db.transaction(async (tx) => {
      // Create parent order
      const [order] = await tx
        .insert(schema.orders)
        .values({
          userId: 'user-id-placeholder', // Would come from session
          orderNumber: this.generateOrderNumber(),
          status: 'PENDING',
          currency: 'INR',
          shippingAddress: { line1: 'Test', city: 'Test', state: 'Test', postalCode: '123456', country: 'IN' },
          billingAddress: null,
          subtotalPaise: 100000,
          discountPaise: 0,
          shippingPaise: 0,
          taxPaise: 0,
          totalPaise: 100000,
          idempotencyKey: randomUUID(),
          createdAt: new Date(),
          updatedAt: new Date(),
        })
        .returning();

      // Create vendor orders
      for (const [vendorId, lines] of linesByVendor.entries()) {
        if (vendorId === 'platform') continue; // Skip platform-only lines for now

        const vendorSubtotal = lines.reduce((sum, line) => sum + line.lineSubtotalPaise, 0);

        await tx.insert(schema.vendorOrders).values({
          orderId: 'order-id-placeholder', // Would be actual order ID
          vendorId: lines[0].sellerId || 'vendor-placeholder',
          status: 'PENDING',
          subtotalPaise: lines.reduce((sum, l) => sum + l.lineSubtotalPaise, 0),
          commissionPaise: 0,
          taxPaise: 0,
          shippingPaise: 0,
          totalPaise: lines.reduce((sum, l) => sum + l.lineSubtotalPaise, 0),
          commissionRateBps: 0,
        });
      }

      // Create order items
      // In real implementation, would create order_items for each quote line

      return { id: 'order-id-placeholder', orderNumber: 'PH-2026-TEST123' };
    });

    return order;
  }

  async getOrders(principal: any, query: { status?: string; page: number; limit: number }): Promise<any> {
    const conditions = [];
    if (query.status) {
      // Filter by status
    }

    const offset = (query.page - 1) * query.limit;
    const rows = await this.db
      .select()
      .from(schema.orders)
      .where(conditions.length ? 1 : 0) // Simplified
      .orderBy(desc(schema.orders.createdAt))
      .limit(query.limit)
      .offset(offset);

    return { items: rows, pagination: { page: query.page, limit: query.limit, total: 0, totalPages: 0 } };
  }

  async cancelOrder(
    principal: any,
    dto: { orderId: string; reason: string; itemIds?: string[] },
    ctx: any,
  ): Promise<any> {
    const [order] = await this.db
      .select()
      .from(schema.orders)
      .where(eq(schema.orders.id, dto.orderId))
      .limit(1);

    if (!order.length) {
      throw new NotFoundException({ code: 'ORDER_NOT_FOUND', message: 'Order not found' });
    }

    const orderData = order[0];
    if (orderData.status === 'CANCELLED' || orderData.status === 'REFUNDED') {
      throw new ConflictException({ code: 'ORDER_ALREADY_CANCELLED', message: 'Order already cancelled' });
    }

    // Check if order can be cancelled
    const cancellableStatuses = ['PENDING', 'CONFIRMED'];
    if (!cancellableStatuses.includes(orderData.status)) {
      throw new UnprocessableEntityException({
        code: 'ORDER_NOT_CANCELLABLE',
        message: `Order in status ${orderData.status} cannot be cancelled`,
      });
    }

    const now = new Date();
    await this.db.transaction(async (tx) => {
      await tx
        .update(schema.orders)
        .set({ status: 'CANCELLED', cancelledAt: new Date(), cancelReason: dto.reason, updatedAt: new Date() })
        .where(eq(schema.orders.id, dto.orderId));

      // Release any reservations for this order
      const reservations = await tx
        .select()
        .from(schema.inventoryReservations)
        .where(and(eq(schema.inventoryReservations.orderId, dto.orderId), eq(schema.inventoryReservations.status, 'ACTIVE')));

      for (const reservation of reservations) {
        await this.movementService.releaseReservation(
          { userId: 'system', realm: 'system' as any },
          { reservationId: reservation.id, reason: 'Order cancelled' },
          {},
        );
      }

      // Release any active checkout session
      await tx
        .update(schema.checkoutSessions)
        .set({ status: 'CANCELLED', cancelledAt: new Date(), updatedAt: new Date() })
        .where(eq(schema.checkoutSessions.id, dto.orderId)); // Simplified
    });

    return { cancelled: true };
  }

  async createReturn(
    principal: any,
    dto: { orderItemId: string; quantity: number; reason: string },
    ctx: any,
  ): Promise<any> {
    const [orderItem] = await this.db
      .select()
      .from(schema.orderItems)
      .where(eq(schema.orderItems.id, dto.orderItemId))
      .limit(1);

    if (!orderItem.length) {
      throw new NotFoundException({ code: 'ORDER_ITEM_NOT_FOUND', message: 'Order item not found' });
    }

    const item = orderItem[0];
    if (dto.quantity > item.quantity - item.returnedQuantity) {
      throw new UnprocessableEntityException({
        code: 'INVALID_RETURN_QUANTITY',
        message: `Cannot return ${dto.quantity} items, only ${item.quantity - item.returnedQuantity} available`,
      });
    }

    const [returnRecord] = await this.db
      .insert(schema.returns)
      .values({
        orderId: item.orderId,
        vendorOrderId: item.vendorOrderId ?? null,
        orderItemId: dto.orderItemId,
        userId: 'user-id-placeholder',
        vendorId: item.sellerId ?? null,
        status: 'REQUESTED',
        reason: dto.reason,
        quantity: dto.quantity,
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      .returning();

    return returnRecord;
  }

  async approveReturn(
    principal: any,
    dto: { returnId: string; refundPaise?: number },
    ctx: any,
  ): Promise<any> {
    if (principal.realm !== 'admin' && principal.realm !== 'operations') {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Return approval requires admin or operations privileges' });
    }

    const [returnRecord] = await this.db
      .select()
      .from(schema.returns)
      .where(eq(schema.returns.id, dto.returnId))
      .limit(1);

    if (!returnRecord.length) {
      throw new NotFoundException({ code: 'RETURN_NOT_FOUND', message: 'Return not found' });
    }

    const returnData = returnRecord[0];
    if (returnData.status !== 'REQUESTED' && returnData.status !== 'APPROVED') {
      throw new ConflictException({ code: 'INVALID_RETURN_STATE', message: `Cannot approve return in state ${returnData.status}` });
    }

    const now = new Date();
    const refundPaise = dto.refundPaise ?? returnData.refundPaise ?? 0;

    const [updated] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .update(schema.returns)
        .set({
          status: 'APPROVED',
          refundPaise: dto.refundPaise ?? returnData.refundPaise,
          approvedBy: 'user-id-placeholder',
          approvedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(schema.returns.id, dto.returnId))
        .returning();

      // If refund, trigger payment refund
      if (dto.refundPaise && dto.refundPaise > 0) {
        // Trigger refund via payment service
      }

      return rows;
    });

    return updated;
  }
}