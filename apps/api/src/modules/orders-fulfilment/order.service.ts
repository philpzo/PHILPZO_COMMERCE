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
  CancelOrderDto,
  CreateReturnDto,
  ApproveReturnDto,
  GetOrdersDto,
} from '@philpzo/contracts';
import { schema, type PhilpzoDatabase } from '@philpzo/database';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { DRIZZLE_DB } from '../../infra/database.module';
import { AuditService } from '../audit/audit.service';
import { InventoryReservationService } from '../inventory/inventory-reservation.service';
import { InventoryMovementService } from '../inventory/inventory-movement.service';
import { PaymentIntentService } from '../payments-ledger/payment-intent.service';
import { SettlementService } from '../payments-ledger/settlement.service';
import type { OrdersFulfilmentPrincipal } from './orders-fulfilment.types';
import type { OrdersFulfilmentRequestMeta } from './orders-fulfilment.types';

function generateOrderNumber(): string {
  const now = new Date();
  const year = now.getFullYear();
  const random = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `PH-${year}-${random}`;
}

@Injectable()
export class OrderService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: any,
    @Inject(AuditService) private readonly auditService: any,
    @Inject(InventoryReservationService) private readonly reservationService: any,
    @Inject(InventoryMovementService) private readonly movementService: any,
    @Inject(SettlementService) private readonly settlementService: any,
  ) {}

  async getOrders(
    principal: any,
    query: { status?: string; page: number; limit: number },
  ): Promise<any> {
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

  async getOrder(id: string): Promise<any> {
    const [order] = await this.db
      .select()
      .from(schema.orders)
      .where(eq(schema.orders.id, id))
      .limit(1);

    if (!order.length) {
      throw new NotFoundException({ code: 'ORDER_NOT_FOUND', message: 'Order not found' });
    }

    const orderData = order[0];

    // Get vendor orders
    const vendorOrders = await this.db
      .select()
      .from(schema.vendorOrders)
      .where(eq(schema.vendorOrders.orderId, id));

    // Get order items
    const items = await this.db
      .select()
      .from(schema.orderItems)
      .where(eq(schema.orderItems.orderId, id));

    // Get fulfilment orders
    const vendorOrderIds = vendorOrders.map((vo) => vo.id);
    const fulfilmentOrders = vendorOrderIds.length > 0
      ? await this.db
          .select()
          .from(schema.fulfilmentOrders)
          .where(inArray(schema.fulfilmentOrders.vendorOrderId, vendorOrderIds))
      : [];

    return {
      ...orderData,
      vendorOrders,
      items,
      fulfilmentOrders,
    };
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

      // Cancel vendor orders
      await tx
        .update(schema.vendorOrders)
        .set({ status: 'CANCELLED', cancelledAt: new Date(), cancelReason: dto.reason, updatedAt: new Date() })
        .where(eq(schema.vendorOrders.orderId, dto.orderId));

      // Cancel fulfilment orders
      await tx
        .update(schema.fulfilmentOrders)
        .set({ status: 'CANCELLED', failedAt: new Date(), failureReason: dto.reason, updatedAt: new Date() })
        .where(eq(schema.fulfilmentOrders.vendorOrderId, dto.orderId)); // Simplified

      // Release any active checkout session
      await tx
        .update(schema.checkoutSessions)
        .set({ status: 'CANCELLED', cancelledAt: new Date(), updatedAt: new Date() })
        .where(eq(schema.checkoutSessions.id, dto.orderId)); // Simplified

      await this.auditService.record(
        {
          actorUserId: principal.userId,
          actorRealm: principal.realm,
          action: 'ORDER_CANCELLED',
          targetType: 'order',
          targetId: dto.orderId,
          realm: principal.realm,
          correlationId: ctx.correlationId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: { reason: dto.reason },
        },
        tx,
      );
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
          approvedAt: now,
          updatedAt: now,
        })
        .where(eq(schema.returns.id, dto.returnId))
        .returning();

      // If refund, trigger payment refund
      if (dto.refundPaise && dto.refundPaise > 0) {
        // Trigger refund via payment service
      }

      // Update order item returned quantity
      await tx
        .update(schema.orderItems)
        .set({
          returnedQuantity: sql`${schema.orderItems.returnedQuantity} + ${dto.quantity}`,
          updatedAt: now,
        })
        .where(eq(schema.orderItems.id, returnData.orderItemId));

      await this.auditService.record(
        {
          actorUserId: principal.userId,
          actorRealm: principal.realm,
          action: 'RETURN_APPROVED',
          targetType: 'return',
          targetId: dto.returnId,
          realm: principal.realm,
          correlationId: ctx.correlationId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: { refundPaise },
        },
        tx,
      );

      return rows;
    });

    return updated;
  }
}