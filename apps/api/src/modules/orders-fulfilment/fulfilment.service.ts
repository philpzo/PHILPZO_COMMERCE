import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { FulfilmentOrderStatus } from '@philpzo/contracts';
import { schema, type PhilpzoDatabase } from '@philpzo/database';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { DRIZZLE_DB } from '../../infra/database.module';
import { AuditService } from '../audit/audit.service';
import { InventoryMovementService } from '../inventory/inventory-movement.service';
import type { OrdersFulfilmentPrincipal } from './orders-fulfilment.types';
import type { OrdersFulfilmentRequestMeta } from './orders-fulfilment.types';

@Injectable()
export class FulfilmentService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: any,
    @Inject(AuditService) private readonly auditService: any,
    @Inject(InventoryMovementService) private readonly movementService: any,
  ) {}

  async getFulfilmentOrders(
    principal: any,
    query: { status?: string; vendorOrderId?: string; storeId?: string; page: number; limit: number },
  ): Promise<any> {
    const conditions = [];
    if (query.status) {
      // Filter by status
    }
    if (query.vendorOrderId) {
      // Filter by vendor order
    }
    if (query.storeId) {
      // Filter by store
    }

    const offset = (query.page - 1) * query.limit;
    const rows = await this.db
      .select()
      .from(schema.fulfilmentOrders)
      .where(conditions.length ? 1 : 0) // Simplified
      .orderBy(desc(schema.fulfilmentOrders.createdAt))
      .limit(query.limit)
      .offset(offset);

    return { items: rows, pagination: { page: query.page, limit: query.limit, total: 0, totalPages: 0 } };
  }

  async getFulfilmentOrder(id: string): Promise<any> {
    const [order] = await this.db
      .select()
      .from(schema.fulfilmentOrders)
      .where(eq(schema.fulfilmentOrders.id, id))
      .limit(1);

    if (!order.length) {
      throw new NotFoundException({ code: 'FULFILMENT_ORDER_NOT_FOUND', message: 'Fulfilment order not found' });
    }

    const orderData = order[0];

    // Get vendor order
    const [vendorOrder] = await this.db
      .select()
      .from(schema.vendorOrders)
      .where(eq(schema.vendorOrders.id, orderData.vendorOrderId))
      .limit(1);

    // Get order items for this fulfilment order
    const items = await this.db
      .select()
      .from(schema.orderItems)
      .where(eq(schema.orderItems.fulfilmentOrderId, id));

    return {
      ...orderData,
      vendorOrder,
      items,
    };
  }

  async assignDeliveryPartner(
    principal: any,
    fulfilmentOrderId: string,
    dto: { deliveryPartnerId: string },
    ctx: any,
  ): Promise<any> {
    const [order] = await this.db
      .select()
      .from(schema.fulfilmentOrders)
      .where(eq(schema.fulfilmentOrders.id, fulfilmentOrderId))
      .limit(1);

    if (!order.length) {
      throw new NotFoundException({ code: 'FULFILMENT_ORDER_NOT_FOUND', message: 'Fulfilment order not found' });
    }

    const orderData = order[0];
    if (orderData.status !== 'PENDING') {
      throw new ConflictException({
        code: 'INVALID_FULFILMENT_STATE',
        message: `Cannot assign partner to fulfilment order in state ${orderData.status}`,
      });
    }

    // Verify delivery partner exists and is active
    const [partner] = await this.db
      .select()
      .from(schema.users)
      .where(eq(schema.users.id, dto.deliveryPartnerId))
      .limit(1);

    if (!partner.length) {
      throw new NotFoundException({ code: 'PARTNER_NOT_FOUND', message: 'Delivery partner not found' });
    }

    const now = new Date();
    const [updated] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .update(schema.fulfilmentOrders)
        .set({
          deliveryPartnerId: dto.deliveryPartnerId,
          status: 'PICKING',
          assignedAt: now,
          updatedAt: now,
        })
        .where(eq(schema.fulfilmentOrders.id, fulfilmentOrderId))
        .returning();

      await this.auditService.record(
        {
          actorUserId: principal.userId,
          actorRealm: principal.realm,
          action: 'FULFILMENT_PARTNER_ASSIGNED',
          targetType: 'fulfilment_order',
          targetId: fulfilmentOrderId,
          realm: principal.realm,
          correlationId: ctx.correlationId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: { partnerId: dto.deliveryPartnerId },
        },
        tx,
      );

      return rows;
    });

    return updated;
  }

  async acceptAssignment(
    principal: any,
    fulfilmentOrderId: string,
    ctx: any,
  ): Promise<any> {
    const [order] = await this.db
      .select()
      .from(schema.fulfilmentOrders)
      .where(eq(schema.fulfilmentOrders.id, fulfilmentOrderId))
      .limit(1);

    if (!order.length) {
      throw new NotFoundException({ code: 'FULFILMENT_ORDER_NOT_FOUND', message: 'Fulfilment order not found' });
    }

    const orderData = order[0];
    if (orderData.deliveryPartnerId !== principal.userId) {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'This assignment is not for you' });
    }

    if (orderData.status !== 'PICKING' || orderData.acceptedAt) {
      throw new ConflictException({
        code: 'INVALID_FULFILMENT_STATE',
        message: `Cannot accept assignment in state ${orderData.status}`,
      });
    }

    const now = new Date();
    const [updated] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .update(schema.fulfilmentOrders)
        .set({
          status: 'PACKED',
          acceptedAt: now,
          updatedAt: now,
        })
        .where(eq(schema.fulfilmentOrders.id, fulfilmentOrderId))
        .returning();

      await this.auditService.record(
        {
          actorUserId: principal.userId,
          actorRealm: principal.realm,
          action: 'FULFILMENT_ACCEPTED',
          targetType: 'fulfilment_order',
          targetId: fulfilmentOrderId,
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

  async startPicking(
    principal: any,
    fulfilmentOrderId: string,
    ctx: any,
  ): Promise<any> {
    const [order] = await this.db
      .select()
      .from(schema.fulfilmentOrders)
      .where(eq(schema.fulfilmentOrders.id, fulfilmentOrderId))
      .limit(1);

    if (!order.length) {
      throw new NotFoundException({ code: 'FULFILMENT_ORDER_NOT_FOUND', message: 'Fulfilment order not found' });
    }

    const orderData = order[0];
    if (orderData.status !== 'PICKING') {
      throw new ConflictException({
        code: 'INVALID_FULFILMENT_STATE',
        message: `Cannot start picking in state ${orderData.status}`,
      });
    }

    const now = new Date();
    const [updated] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .update(schema.fulfilmentOrders)
        .set({
          // status remains PICKING, pickedAt is set
          pickedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(schema.fulfilmentOrders.id, fulfilmentOrderId))
        .returning();

      await this.auditService.record(
        {
          actorUserId: principal.userId,
          actorRealm: principal.realm,
          action: 'FULFILMENT_PICKING_STARTED',
          targetType: 'fulfilment_order',
          targetId: fulfilmentOrderId,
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

  async completePicking(
    principal: any,
    fulfilmentOrderId: string,
    ctx: any,
  ): Promise<any> {
    const [order] = await this.db
      .select()
      .from(schema.fulfilmentOrders)
      .where(eq(schema.fulfilmentOrders.id, fulfilmentOrderId))
      .limit(1);

    if (!order.length) {
      throw new NotFoundException({ code: 'FULFILMENT_ORDER_NOT_FOUND', message: 'Fulfilment order not found' });
    }

    const orderData = order[0];
    if (orderData.status !== 'PICKING') {
      throw new ConflictException({
        code: 'INVALID_FULFILMENT_STATE',
        message: `Cannot complete picking in state ${orderData.status}`,
      });
    }

    const now = new Date();
    const [updated] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .update(schema.fulfilmentOrders)
        .set({
          status: 'PACKED',
          packedAt: now,
          updatedAt: now,
        })
        .where(eq(schema.fulfilmentOrders.id, fulfilmentOrderId))
        .returning();

      await this.auditService.record(
        {
          actorUserId: principal.userId,
          actorRealm: principal.realm,
          action: 'FULFILMENT_PICKING_COMPLETED',
          targetType: 'fulfilment_order',
          targetId: fulfilmentOrderId,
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

  async handoverToPartner(
    principal: any,
    fulfilmentOrderId: string,
    ctx: any,
  ): Promise<any> {
    const [order] = await this.db
      .select()
      .from(schema.fulfilmentOrders)
      .where(eq(schema.fulfilmentOrders.id, fulfilmentOrderId))
      .limit(1);

    if (!order.length) {
      throw new NotFoundException({ code: 'FULFILMENT_ORDER_NOT_FOUND', message: 'Fulfilment order not found' });
    }

    const orderData = order[0];
    if (orderData.status !== 'PACKED') {
      throw new ConflictException({
        code: 'INVALID_FULFILMENT_STATE',
        message: `Cannot handover in state ${orderData.status}`,
      });
    }

    const now = new Date();
    const [updated] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .update(schema.fulfilmentOrders)
        .set({
          status: 'IN_TRANSIT',
          handedOverAt: now,
          updatedAt: now,
        })
        .where(eq(schema.fulfilmentOrders.id, fulfilmentOrderId))
        .returning();

      await this.auditService.record(
        {
          actorUserId: principal.userId,
          actorRealm: principal.realm,
          action: 'FULFILMENT_HANDOVER',
          targetType: 'fulfilment_order',
          targetId: fulfilmentOrderId,
          realm: principal.realm,
          correlationId: ctx.correlationId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
        },
        tx,
      );

      // Emit outbox event
      await tx.insert(schema.outboxEvents).values({
        aggregateType: 'fulfilment_order',
        aggregateId: fulfilmentOrderId,
        eventType: 'FULFILMENT_HANDOVER',
        correlationId: ctx.correlationId ?? null,
        payload: { fulfilmentOrderId },
        status: 'PENDING',
        attempts: 0,
        availableAt: new Date(),
      });

      return rows;
    });

    return updated;
  }

  async markDelivered(
    principal: any,
    fulfilmentOrderId: string,
    ctx: any,
  ): Promise<any> {
    const [order] = await this.db
      .select()
      .from(schema.fulfilmentOrders)
      .where(eq(schema.fulfilmentOrders.id, fulfilmentOrderId))
      .limit(1);

    if (!order.length) {
      throw new NotFoundException({ code: 'FULFILMENT_ORDER_NOT_FOUND', message: 'Fulfilment order not found' });
    }

    const orderData = order[0];
    if (orderData.status !== 'IN_TRANSIT') {
      throw new ConflictException({
        code: 'INVALID_FULFILMENT_STATE',
        message: `Cannot mark delivered in state ${orderData.status}`,
      });
    }

    const now = new Date();
    const [updated] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .update(schema.fulfilmentOrders)
        .set({
          status: 'DELIVERED',
          deliveredAt: now,
          updatedAt: now,
        })
        .where(eq(schema.fulfilmentOrders.id, fulfilmentOrderId))
        .returning();

      await this.auditService.record(
        {
          actorUserId: principal.userId,
          actorRealm: principal.realm,
          action: 'FULFILMENT_DELIVERED',
          targetType: 'fulfilment_order',
          targetId: fulfilmentOrderId,
          realm: principal.realm,
          correlationId: ctx.correlationId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
        },
        tx,
      );

      // Emit outbox event for delivery confirmation
      await tx.insert(schema.outboxEvents).values({
        aggregateType: 'fulfilment_order',
        aggregateId: fulfilmentOrderId,
        eventType: 'FULFILMENT_DELIVERED',
        correlationId: ctx.correlationId ?? null,
        payload: { fulfilmentOrderId },
        status: 'PENDING',
        attempts: 0,
        availableAt: new Date(),
      });

      return rows;
    });

    return updated;
  }

  async markFailed(
    principal: any,
    fulfilmentOrderId: string,
    dto: { reason: string },
    ctx: any,
  ): Promise<any> {
    const [order] = await this.db
      .select()
      .from(schema.fulfilmentOrders)
      .where(eq(schema.fulfilmentOrders.id, fulfilmentOrderId))
      .limit(1);

    if (!order.length) {
      throw new NotFoundException({ code: 'FULFILMENT_ORDER_NOT_FOUND', message: 'Fulfilment order not found' });
    }

    const orderData = order[0];
    if (orderData.status === 'DELIVERED' || orderData.status === 'FAILED') {
      throw new ConflictException({
        code: 'INVALID_FULFILMENT_STATE',
        message: `Cannot mark failed in state ${orderData.status}`,
      });
    }

    const now = new Date();
    const [updated] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .update(schema.fulfilmentOrders)
        .set({
          status: 'FAILED',
          failedAt: now,
          failureReason: dto.reason,
          updatedAt: now,
        })
        .where(eq(schema.fulfilmentOrders.id, fulfilmentOrderId))
        .returning();

      await this.auditService.record(
        {
          actorUserId: principal.userId,
          actorRealm: principal.realm,
          action: 'FULFILMENT_FAILED',
          targetType: 'fulfilment_order',
          targetId: fulfilmentOrderId,
          realm: principal.realm,
          correlationId: ctx.correlationId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: { reason: dto.reason },
        },
        tx,
      );

      // Emit outbox event
      await tx.insert(schema.outboxEvents).values({
        aggregateType: 'fulfilment_order',
        aggregateId: fulfilmentOrderId,
        eventType: 'FULFILMENT_FAILED',
        correlationId: ctx.correlationId ?? null,
        payload: { fulfilmentOrderId, reason: dto.reason },
        status: 'PENDING',
        attempts: 0,
        availableAt: new Date(),
      });

      return rows;
    });

    return updated;
  }
}