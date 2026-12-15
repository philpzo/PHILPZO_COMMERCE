import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { CreateReturnDto, ApproveReturnDto } from '@philpzo/contracts';
import { schema, type PhilpzoDatabase } from '@philpzo/database';
import { and, desc, eq, sql } from 'drizzle-orm';
import { DRIZZLE_DB } from '../../infra/database.module';
import { AuditService } from '../audit/audit.service';
import { InventoryMovementService } from '../inventory/inventory-movement.service';
import { RefundService } from '../payments-ledger/refund.service';
import type { OrdersFulfilmentPrincipal } from './orders-fulfilment.types';
import type { OrdersFulfilmentRequestMeta } from './orders-fulfilment.types';

@Injectable()
export class ReturnService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: any,
    @Inject(AuditService) private readonly auditService: any,
    @Inject(InventoryMovementService) private readonly movementService: any,
    @Inject(RefundService) private readonly refundService: any,
  ) {}

  async getReturns(
    principal: any,
    query: { status?: string; userId?: string; vendorId?: string; page: number; limit: number },
  ): Promise<any> {
    const conditions = [];
    if (query.status) {
      // Filter by status
    }
    if (query.userId) {
      // Filter by user
    }
    if (query.vendorId) {
      // Filter by vendor
    }

    const offset = (query.page - 1) * query.limit;
    const rows = await this.db
      .select()
      .from(schema.returns)
      .where(conditions.length ? 1 : 0) // Simplified
      .orderBy(desc(schema.returns.createdAt))
      .limit(query.limit)
      .offset(offset);

    return { items: rows, pagination: { page: query.page, limit: query.limit, total: 0, totalPages: 0 } };
  }

  async getReturn(id: string): Promise<any> {
    const [returnRecord] = await this.db
      .select()
      .from(schema.returns)
      .where(eq(schema.returns.id, id))
      .limit(1);

    if (!returnRecord.length) {
      throw new NotFoundException({ code: 'RETURN_NOT_FOUND', message: 'Return not found' });
    }

    const returnData = returnRecord[0];

    // Get order item details
    const [orderItem] = await this.db
      .select()
      .from(schema.orderItems)
      .where(eq(schema.orderItems.id, returnData.orderItemId))
      .limit(1);

    // Get order details
    const [order] = await this.db
      .select()
      .from(schema.orders)
      .where(eq(schema.orders.id, returnData.orderId))
      .limit(1);

    return {
      ...returnData,
      orderItem,
      order,
    };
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

  async rejectReturn(
    principal: any,
    dto: { returnId: string; reason: string },
    ctx: any,
  ): Promise<any> {
    if (principal.realm !== 'admin' && principal.realm !== 'operations') {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Return rejection requires admin or operations privileges' });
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
    if (returnData.status !== 'REQUESTED' && returnData.status !== 'NEEDS_CHANGES') {
      throw new ConflictException({ code: 'INVALID_RETURN_STATE', message: `Cannot reject return in state ${returnData.status}` });
    }

    const now = new Date();
    const [updated] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .update(schema.returns)
        .set({
          status: 'REJECTED',
          rejectedBy: 'user-id-placeholder',
          rejectedAt: now,
          rejectReason: dto.reason,
          updatedAt: now,
        })
        .where(eq(schema.returns.id, dto.returnId))
        .returning();

      await this.auditService.record(
        {
          actorUserId: principal.userId,
          actorRealm: principal.realm,
          action: 'RETURN_REJECTED',
          targetType: 'return',
          targetId: dto.returnId,
          realm: principal.realm,
          correlationId: ctx.correlationId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: { reason: dto.reason },
        },
        tx,
      );

      return rows;
    });

    return updated;
  }

  async receiveReturn(
    principal: any,
    returnId: string,
    ctx: any,
  ): Promise<any> {
    if (principal.realm !== 'admin' && principal.realm !== 'operations') {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Return receiving requires admin or operations privileges' });
    }

    const [returnRecord] = await this.db
      .select()
      .from(schema.returns)
      .where(eq(schema.returns.id, returnId))
      .limit(1);

    if (!returnRecord.length) {
      throw new NotFoundException({ code: 'RETURN_NOT_FOUND', message: 'Return not found' });
    }

    const returnData = returnRecord[0];
    if (returnData.status !== 'APPROVED') {
      throw new ConflictException({ code: 'INVALID_RETURN_STATE', message: `Can only receive returns in APPROVED state (current: ${returnData.status})` });
    }

    const now = new Date();
    const [updated] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .update(schema.returns)
        .set({
          status: 'RECEIVED',
          receivedAt: now,
          updatedAt: now,
        })
        .where(eq(schema.returns.id, returnId))
        .returning();

      // Update order item returned quantity (already done on approve)
      // Add to inventory if needed
      const [orderItem] = await tx
        .select()
        .from(schema.orderItems)
        .where(eq(schema.orderItems.id, returnData.orderItemId))
        .limit(1);

      if (orderItem.length) {
        // Add back to inventory
        // This would require knowing the location - simplified for now
      }

      await this.auditService.record(
        {
          actorUserId: principal.userId,
          actorRealm: principal.realm,
          action: 'RETURN_RECEIVED',
          targetType: 'return',
          targetId: returnId,
          realm: principal.realm,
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

  async inspectReturn(
    principal: any,
    returnId: string,
    dto: { pass: boolean; notes?: string },
    ctx: any,
  ): Promise<any> {
    if (principal.realm !== 'admin' && principal.realm !== 'operations') {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Return inspection requires admin or operations privileges' });
    }

    const [returnRecord] = await this.db
      .select()
      .from(schema.returns)
      .where(eq(schema.returns.id, returnId))
      .limit(1);

    if (!returnRecord.length) {
      throw new NotFoundException({ code: 'RETURN_NOT_FOUND', message: 'Return not found' });
    }

    const returnData = returnRecord[0];
    if (returnData.status !== 'RECEIVED') {
      throw new ConflictException({ code: 'INVALID_RETURN_STATE', message: `Can only inspect returns in RECEIVED state (current: ${returnData.status})` });
    }

    const now = new Date();
    const newStatus = dto.pass ? 'REFUNDED' : 'REJECTED';

    const [updated] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .update(schema.returns)
        .set({
          status: newStatus,
          inspectedAt: now,
          inspectedBy: 'user-id-placeholder',
          updatedAt: now,
        })
        .where(eq(schema.returns.id, returnId))
        .returning();

      if (dto.pass) {
        // Trigger refund
        // In real implementation, would call refund service
      }

      await this.auditService.record(
        {
          actorUserId: principal.userId,
          actorRealm: principal.realm,
          action: 'RETURN_INSPECTED',
          targetType: 'return',
          targetId: returnId,
          realm: principal.realm,
          correlationId: ctx.correlationId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: { pass: dto.pass, notes: dto.notes },
        },
        tx,
      );

      return rows;
    });

    return updated;
  }
}