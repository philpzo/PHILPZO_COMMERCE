import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  CreateShipmentDto,
  UpdateShipmentDto,
  AssignAwbDto,
  SchedulePickupDto,
  CancelShipmentDto,
  GetShipmentsDto,
  ShipmentDto,
} from '@philpzo/contracts';
import { schema, type PhilpzoDatabase } from '@philpzo/database';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { DRIZZLE_DB } from '../../infra/database.module';
import { AuditService } from '../audit/audit.service';
import type { ShippingPrincipal } from './shipping.types';
import type { ShippingRequestMeta } from './shipping.types';

@Injectable()
export class ShipmentService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: any,
    @Inject(AuditService) private readonly auditService: any,
  ) {}

  async getShipments(
    principal: ShippingPrincipal,
    query: GetShipmentsDto,
  ): Promise<{ items: ShipmentDto[]; pagination: any }> {
    const conditions = [];
    if (query.vendorOrderId) conditions.push(eq(schema.shipments.vendorOrderId, query.vendorOrderId));
    if (query.fulfilmentOrderId) conditions.push(eq(schema.shipments.fulfilmentOrderId, query.fulfilmentOrderId));
    if (query.courierAccountId) conditions.push(eq(schema.shipments.courierAccountId, query.courierAccountId));
    if (query.status) conditions.push(eq(schema.shipments.status, query.status));
    if (query.awbNumber) conditions.push(eq(schema.shipments.awbNumber, query.awbNumber));

    // Vendors can only see their own shipments
    if (principal.realm === 'vendor' || principal.realm === 'vendor_staff') {
      // Join with vendor_orders to filter by vendor
      // For now, simplified
    }

    const offset = (query.page - 1) * query.limit;
    const orderExpr =
      query.sort === 'newest'
        ? desc(schema.shipments.createdAt)
        : query.sort === 'oldest'
        ? schema.shipments.createdAt
        : query.sort === 'status'
        ? schema.shipments.status
        : schema.shipments.pickupScheduledAt;

    const rows = await this.db
      .select()
      .from(schema.shipments)
      .where(conditions.length ? 1 : 0)
      .orderBy(orderExpr)
      .limit(query.limit)
      .offset(offset);

    // Get courier account details
    const accountIds = [...new Set(rows.map((r) => r.courierAccountId))];
    const accounts = await this.db
      .select()
      .from(schema.courierAccounts)
      .where(inArray(schema.courierAccounts.id, accountIds));

    const accountMap = new Map(accounts.map((a) => [a.id, a]));

    const items = rows.map((row) => this.mapShipment(row, accountMap.get(row.courierAccountId)));

    return { items, pagination: { page: query.page, limit: query.limit, total: 0, totalPages: 0 } };
  }

  async getShipment(id: string): Promise<ShipmentDto> {
    const [row] = await this.db
      .select()
      .from(schema.shipments)
      .where(eq(schema.shipments.id, id))
      .limit(1);

    if (!row) {
      throw new NotFoundException({ code: 'SHIPMENT_NOT_FOUND', message: 'Shipment not found' });
    }

    const [account] = await this.db
      .select()
      .from(schema.courierAccounts)
      .where(eq(schema.courierAccounts.id, row.courierAccountId))
      .limit(1);

    return this.mapShipment(row, account);
  }

  async createShipment(
    principal: ShippingPrincipal,
    dto: CreateShipmentDto,
    meta: ShippingRequestMeta,
  ): Promise<ShipmentDto> {
    // Verify vendor order exists
    const [vendorOrder] = await this.db
      .select()
      .from(schema.vendorOrders)
      .where(eq(schema.vendorOrders.id, dto.vendorOrderId))
      .limit(1);

    if (!vendorOrder) {
      throw new NotFoundException({ code: 'VENDOR_ORDER_NOT_FOUND', message: 'Vendor order not found' });
    }

    // Permission check
    if (principal.realm === 'vendor' || principal.realm === 'vendor_staff') {
      if (vendorOrder.vendorId !== principal.vendorId) {
        throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Cannot create shipment for another vendor\'s order' });
      }
    } else if (principal.realm !== 'admin' && principal.realm !== 'operations') {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Insufficient privileges' });
    }

    // Verify courier account
    const [account] = await this.db
      .select()
      .from(schema.courierAccounts)
      .where(eq(schema.courierAccounts.id, dto.courierAccountId))
      .limit(1);

    if (!account) {
      throw new NotFoundException({ code: 'COURIER_ACCOUNT_NOT_FOUND', message: 'Courier account not found' });
    }

    if (account.status !== 'ACTIVE') {
      throw new BadRequestException({ code: 'COURIER_ACCOUNT_INACTIVE', message: 'Courier account is not active' });
    }

    // Generate shipment number
    const shipmentNumber = `SHP-${Date.now().toString(36).toUpperCase()}-${randomUUID().substring(0, 6).toUpperCase()}`;

    const now = new Date();
    const [created] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .insert(schema.shipments)
        .values({
          shipmentNumber,
          vendorOrderId: dto.vendorOrderId,
          fulfilmentOrderId: dto.fulfilmentOrderId ?? null,
          courierAccountId: dto.courierAccountId,
          serviceType: dto.serviceType,
          status: 'CREATED',
          codAmountPaise: dto.codAmountPaise,
          insurancePaise: dto.insurancePaise,
          weightGrams: dto.weightGrams ?? null,
          dimensions: dto.dimensions ?? null,
          pickupLocation: dto.pickupLocation,
          deliveryLocation: dto.deliveryLocation,
          estimatedDeliveryDate: dto.estimatedDeliveryDate ? new Date(dto.estimatedDeliveryDate) : null,
          metadata: dto.metadata,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      await this.auditService.record(
        {
          actorUserId: principal.userId,
          actorRealm: principal.realm,
          action: 'SHIPMENT_CREATED',
          targetType: 'shipment',
          targetId: rows[0]?.id ?? null,
          realm: principal.realm,
          correlationId: meta.correlationId,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          metadata: { shipmentNumber, vendorOrderId: dto.vendorOrderId },
        },
        tx,
      );

      return rows;
    });

    return this.getShipment(created.id);
  }

  async updateShipment(
    principal: ShippingPrincipal,
    id: string,
    dto: UpdateShipmentDto,
    meta: ShippingRequestMeta,
  ): Promise<ShipmentDto> {
    const [existing] = await this.db
      .select()
      .from(schema.shipments)
      .where(eq(schema.shipments.id, id))
      .limit(1);

    if (!existing) {
      throw new NotFoundException({ code: 'SHIPMENT_NOT_FOUND', message: 'Shipment not found' });
    }

    // Can only update in CREATED state
    if (existing.status !== 'CREATED') {
      throw new ConflictException({
        code: 'INVALID_SHIPMENT_STATE',
        message: `Cannot update shipment in state ${existing.status}`,
      });
    }

    // Permission check
    if (principal.realm === 'vendor' || principal.realm === 'vendor_staff') {
      // Verify vendor order ownership
      const [vendorOrder] = await this.db
        .select()
        .from(schema.vendorOrders)
        .where(eq(schema.vendorOrders.id, existing.vendorOrderId))
        .limit(1);

      if (vendorOrder?.vendorId !== principal.vendorId) {
        throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Cannot update another vendor\'s shipment' });
      }
    }

    const now = new Date();
    const [updated] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .update(schema.shipments)
        .set({
          ...(dto.serviceType !== undefined ? { serviceType: dto.serviceType } : {}),
          ...(dto.codAmountPaise !== undefined ? { codAmountPaise: dto.codAmountPaise } : {}),
          ...(dto.insurancePaise !== undefined ? { insurancePaise: dto.insurancePaise } : {}),
          ...(dto.weightGrams !== undefined ? { weightGrams: dto.weightGrams } : {}),
          ...(dto.dimensions !== undefined ? { dimensions: dto.dimensions } : {}),
          ...(dto.pickupLocation !== undefined ? { pickupLocation: dto.pickupLocation } : {}),
          ...(dto.deliveryLocation !== undefined ? { deliveryLocation: dto.deliveryLocation } : {}),
          ...(dto.estimatedDeliveryDate !== undefined ? { estimatedDeliveryDate: dto.estimatedDeliveryDate ? new Date(dto.estimatedDeliveryDate) : null } : {}),
          ...(dto.metadata !== undefined ? { metadata: dto.metadata } : {}),
          updatedAt: now,
        })
        .where(eq(schema.shipments.id, id))
        .returning();

      await this.auditService.record(
        {
          actorUserId: principal.userId,
          actorRealm: principal.realm,
          action: 'SHIPMENT_UPDATED',
          targetType: 'shipment',
          targetId: id,
          realm: principal.realm,
          correlationId: meta.correlationId,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          metadata: { fieldsUpdated: Object.keys(dto) },
        },
        tx,
      );

      return rows;
    });

    return this.getShipment(id);
  }

  async assignAwb(
    principal: ShippingPrincipal,
    id: string,
    dto: AssignAwbDto,
    meta: ShippingRequestMeta,
  ): Promise<ShipmentDto> {
    const [existing] = await this.db
      .select()
      .from(schema.shipments)
      .where(eq(schema.shipments.id, id))
      .limit(1);

    if (!existing) {
      throw new NotFoundException({ code: 'SHIPMENT_NOT_FOUND', message: 'Shipment not found' });
    }

    if (existing.status !== 'CREATED') {
      throw new ConflictException({
        code: 'INVALID_SHIPMENT_STATE',
        message: `Cannot assign AWB in state ${existing.status}`,
      });
    }

    // Check AWB uniqueness
    const [awbExists] = await this.db
      .select()
      .from(schema.shipments)
      .where(eq(schema.shipments.awbNumber, dto.awbNumber))
      .limit(1);

    if (awbExists) {
      throw new ConflictException({ code: 'AWB_ALREADY_EXISTS', message: 'AWB number already assigned' });
    }

    const now = new Date();
    const [updated] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .update(schema.shipments)
        .set({
          awbNumber: dto.awbNumber,
          awbAssignedAt: now,
          status: 'AWB_ASSIGNED',
          trackingUrl: dto.trackingUrl ?? null,
          updatedAt: now,
        })
        .where(eq(schema.shipments.id, id))
        .returning();

      // Create shipment event
      await tx.insert(schema.shipmentEvents).values({
        shipmentId: id,
        eventType: 'AWB_ASSIGNED',
        eventTime: now,
        status: 'AWB_ASSIGNED',
        description: `AWB ${dto.awbNumber} assigned`,
        isMilestone: true,
        createdAt: now,
      });

      await this.auditService.record(
        {
          actorUserId: principal.userId,
          actorRealm: principal.realm,
          action: 'SHIPMENT_AWB_ASSIGNED',
          targetType: 'shipment',
          targetId: id,
          realm: principal.realm,
          correlationId: meta.correlationId,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          metadata: { awbNumber: dto.awbNumber },
        },
        tx,
      );

      return rows;
    });

    return this.getShipment(id);
  }

  async schedulePickup(
    principal: ShippingPrincipal,
    id: string,
    dto: SchedulePickupDto,
    meta: ShippingRequestMeta,
  ): Promise<ShipmentDto> {
    const [existing] = await this.db
      .select()
      .from(schema.shipments)
      .where(eq(schema.shipments.id, id))
      .limit(1);

    if (!existing) {
      throw new NotFoundException({ code: 'SHIPMENT_NOT_FOUND', message: 'Shipment not found' });
    }

    if (existing.status !== 'CREATED' && existing.status !== 'AWB_ASSIGNED') {
      throw new ConflictException({
        code: 'INVALID_SHIPMENT_STATE',
        message: `Cannot schedule pickup in state ${existing.status}`,
      });
    }

    const pickupDateTime = new Date(`${dto.pickupDate}T${dto.pickupTimeSlot.start}`);

    const now = new Date();
    const [updated] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .update(schema.shipments)
        .set({
          pickupScheduledAt: pickupDateTime,
          pickupCode: dto.pickupCode ?? null,
          status: 'PICKUP_SCHEDULED',
          updatedAt: now,
        })
        .where(eq(schema.shipments.id, id))
        .returning();

      // Create shipment event
      await tx.insert(schema.shipmentEvents).values({
        shipmentId: id,
        eventType: 'PICKUP_SCHEDULED',
        eventTime: pickupDateTime,
        status: 'PICKUP_SCHEDULED',
        description: `Pickup scheduled for ${dto.pickupDate} ${dto.pickupTimeSlot.start}-${dto.pickupTimeSlot.end}`,
        isMilestone: true,
        createdAt: now,
      });

      await this.auditService.record(
        {
          actorUserId: principal.userId,
          actorRealm: principal.realm,
          action: 'SHIPMENT_PICKUP_SCHEDULED',
          targetType: 'shipment',
          targetId: id,
          realm: principal.realm,
          correlationId: meta.correlationId,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          metadata: { pickupDate: dto.pickupDate, timeSlot: dto.pickupTimeSlot },
        },
        tx,
      );

      return rows;
    });

    return this.getShipment(id);
  }

  async cancelShipment(
    principal: ShippingPrincipal,
    id: string,
    dto: CancelShipmentDto,
    meta: ShippingRequestMeta,
  ): Promise<ShipmentDto> {
    const [existing] = await this.db
      .select()
      .from(schema.shipments)
      .where(eq(schema.shipments.id, id))
      .limit(1);

    if (!existing) {
      throw new NotFoundException({ code: 'SHIPMENT_NOT_FOUND', message: 'Shipment not found' });
    }

    if (existing.status === 'DELIVERED' || existing.status === 'RTO_DELIVERED') {
      throw new ConflictException({
        code: 'INVALID_SHIPMENT_STATE',
        message: `Cannot cancel shipment in state ${existing.status}`,
      });
    }

    const now = new Date();
    const [updated] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .update(schema.shipments)
        .set({
          status: 'CANCELLED',
          cancelledAt: now,
          cancellationReason: dto.reason,
          updatedAt: now,
        })
        .where(eq(schema.shipments.id, id))
        .returning();

      // Create shipment event
      await tx.insert(schema.shipmentEvents).values({
        shipmentId: id,
        eventType: 'CANCELLED',
        eventTime: now,
        status: 'CANCELLED',
        description: dto.reason,
        isMilestone: true,
        createdAt: now,
      });

      await this.auditService.record(
        {
          actorUserId: principal.userId,
          actorRealm: principal.realm,
          action: 'SHIPMENT_CANCELLED',
          targetType: 'shipment',
          targetId: id,
          realm: principal.realm,
          correlationId: meta.correlationId,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          metadata: { reason: dto.reason },
        },
        tx,
      );

      return rows;
    });

    return this.getShipment(id);
  }

  private mapShipment(row: any, account: any): ShipmentDto {
    return {
      id: row.id,
      shipmentNumber: row.shipmentNumber,
      vendorOrderId: row.vendorOrderId,
      fulfilmentOrderId: row.fulfilmentOrderId,
      courierAccountId: row.courierAccountId,
      courierAccount: account
        ? {
            id: account.id,
            courierId: account.courierId,
            courier: null, // Would need to fetch
            vendorId: account.vendorId,
            accountName: account.accountName,
            settings: account.settings,
            pickupLocation: account.pickupLocation,
            isDefault: account.isDefault,
            status: account.status,
            dailyPickupCutoff: account.dailyPickupCutoff?.toString() ?? null,
            rateCardId: account.rateCardId,
            createdAt: account.createdAt.toISOString(),
            updatedAt: account.updatedAt.toISOString(),
          }
        : null,
      serviceType: row.serviceType,
      status: row.status,
      awbNumber: row.awbNumber,
      awbAssignedAt: row.awbAssignedAt?.toISOString() ?? null,
      pickupScheduledAt: row.pickupScheduledAt?.toISOString() ?? null,
      pickupCode: row.pickupCode,
      pickupAttempts: row.pickupAttempts,
      pickedUpAt: row.pickedUpAt?.toISOString() ?? null,
      firstScanAt: row.firstScanAt?.toISOString() ?? null,
      outForDeliveryAt: row.outForDeliveryAt?.toISOString() ?? null,
      deliveredAt: row.deliveredAt?.toISOString() ?? null,
      deliveryAttempts: row.deliveryAttempts,
      rtoInitiatedAt: row.rtoInitiatedAt?.toISOString() ?? null,
      rtoDeliveredAt: row.rtoDeliveredAt?.toISOString() ?? null,
      cancelledAt: row.cancelledAt?.toISOString() ?? null,
      cancellationReason: row.cancellationReason,
      exceptionReason: row.exceptionReason,
      codAmountPaise: row.codAmountPaise,
      codCollectedPaise: row.codCollectedPaise,
      insurancePaise: row.insurancePaise,
      weightGrams: row.weightGrams,
      dimensions: row.dimensions,
      pickupLocation: row.pickupLocation,
      deliveryLocation: row.deliveryLocation,
      trackingUrl: row.trackingUrl,
      estimatedDeliveryDate: row.estimatedDeliveryDate?.toISOString() ?? null,
      metadata: row.metadata,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}