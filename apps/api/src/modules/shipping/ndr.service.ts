import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  CreateNdrCaseDto,
  ResolveNdrCaseDto,
  GetNdrCasesDto,
  NdrCaseDto,
  NdrAction,
} from '@philpzo/contracts';
import { schema, type PhilpzoDatabase } from '@philpzo/database';
import { and, desc, eq } from 'drizzle-orm';
import { DRIZZLE_DB } from '../../infra/database.module';
import { AuditService } from '../audit/audit.service';
import type { ShippingPrincipal } from './shipping.types';
import type { ShippingRequestMeta } from './shipping.types';

@Injectable()
export class NdrService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: any,
    @Inject(AuditService) private readonly auditService: any,
  ) {}

  async getNdrCases(
    principal: ShippingPrincipal,
    query: GetNdrCasesDto,
  ): Promise<{ items: NdrCaseDto[]; pagination: any }> {
    const conditions = [];
    if (query.shipmentId) conditions.push(eq(schema.ndrCases.shipmentId, query.shipmentId));
    if (query.actionTaken) conditions.push(eq(schema.ndrCases.actionTaken, query.actionTaken));
    if (query.assignedTo) conditions.push(eq(schema.ndrCases.assignedTo, query.assignedTo));
    if (query.resolved !== undefined) {
      if (query.resolved) {
        conditions.push(sql`${schema.ndrCases.resolvedAt} IS NOT NULL`);
      } else {
        conditions.push(sql`${schema.ndrCases.resolvedAt} IS NULL`);
      }
    }

    // Vendors can only see their own NDR cases
    if (principal.realm === 'vendor' || principal.realm === 'vendor_staff') {
      // Would need to join with shipments -> vendor_orders
    }

    const offset = (query.page - 1) * query.limit;
    const rows = await this.db
      .select()
      .from(schema.ndrCases)
      .where(conditions.length ? 1 : 0)
      .orderBy(desc(schema.ndrCases.createdAt))
      .limit(query.limit)
      .offset(offset);

    // Get shipment details
    const shipmentIds = [...new Set(rows.map((r) => r.shipmentId))];
    const shipments = await this.db
      .select()
      .from(schema.shipments)
      .where(inArray(schema.shipments.id, shipmentIds));

    const shipmentMap = new Map(shipments.map((s) => [s.id, s]));

    const items = rows.map((row) => ({
      id: row.id,
      shipmentId: row.shipmentId,
      shipment: shipmentMap.get(row.shipmentId)
        ? {
            id: shipmentMap.get(row.shipmentId)!.id,
            shipmentNumber: shipmentMap.get(row.shipmentId)!.shipmentNumber,
            vendorOrderId: shipmentMap.get(row.shipmentId)!.vendorOrderId,
            // ... map other fields
          }
        : null,
      courierNdrId: row.courierNdrId,
      ndrReason: row.ndrReason,
      ndrReasonDescription: row.ndrReasonDescription,
      actionTaken: row.actionTaken,
      actionReason: row.actionReason,
      reattemptScheduledAt: row.reattemptScheduledAt?.toISOString() ?? null,
      reattemptCount: row.reattemptCount,
      maxReattempts: row.maxReattempts,
      resolvedAt: row.resolvedAt?.toISOString() ?? null,
      resolution: row.resolution,
      assignedTo: row.assignedTo,
      assignedUserName: null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }));

    return { items, pagination: { page: query.page, limit: query.limit, total: 0, totalPages: 0 } };
  }

  async getNdrCase(id: string): Promise<NdrCaseDto> {
    const [row] = await this.db
      .select()
      .from(schema.ndrCases)
      .where(eq(schema.ndrCases.id, id))
      .limit(1);

    if (!row) {
      throw new NotFoundException({ code: 'NDR_CASE_NOT_FOUND', message: 'NDR case not found' });
    }

    const [shipment] = await this.db
      .select()
      .from(schema.shipments)
      .where(eq(schema.shipments.id, row.shipmentId))
      .limit(1);

    return {
      id: row.id,
      shipmentId: row.shipmentId,
      shipment: shipment
        ? {
            id: shipment.id,
            shipmentNumber: shipment.shipmentNumber,
            vendorOrderId: shipment.vendorOrderId,
          }
        : null,
      courierNdrId: row.courierNdrId,
      ndrReason: row.ndrReason,
      ndrReasonDescription: row.ndrReasonDescription,
      actionTaken: row.actionTaken,
      actionReason: row.actionReason,
      reattemptScheduledAt: row.reattemptScheduledAt?.toISOString() ?? null,
      reattemptCount: row.reattemptCount,
      maxReattempts: row.maxReattempts,
      resolvedAt: row.resolvedAt?.toISOString() ?? null,
      resolution: row.resolution,
      assignedTo: row.assignedTo,
      assignedUserName: null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async createNdrCase(
    principal: ShippingPrincipal,
    dto: CreateNdrCaseDto,
    meta: ShippingRequestMeta,
  ): Promise<NdrCaseDto> {
    const [shipment] = await this.db
      .select()
      .from(schema.shipments)
      .where(eq(schema.shipments.id, dto.shipmentId))
      .limit(1);

    if (!shipment) {
      throw new NotFoundException({ code: 'SHIPMENT_NOT_FOUND', message: 'Shipment not found' });
    }

    if (shipment.status !== 'NDR' && shipment.status !== 'OUT_FOR_DELIVERY') {
      throw new BadRequestException({
        code: 'INVALID_SHIPMENT_STATE',
        message: `Cannot create NDR case for shipment in state ${shipment.status}`,
      });
    }

    const now = new Date();
    const [created] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .insert(schema.ndrCases)
        .values({
          shipmentId: dto.shipmentId,
          courierNdrId: dto.courierNdrId ?? null,
          ndrReason: dto.ndrReason,
          ndrReasonDescription: dto.ndrReasonDescription ?? null,
          actionTaken: null,
          actionReason: null,
          reattemptScheduledAt: null,
          reattemptCount: 0,
          maxReattempts: 3,
          resolvedAt: null,
          resolution: null,
          assignedTo: dto.assignedTo ?? null,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      // Update shipment status to NDR
      await tx
        .update(schema.shipments)
        .set({
          status: 'NDR',
          updatedAt: now,
        })
        .where(eq(schema.shipments.id, dto.shipmentId));

      // Create shipment event
      await tx.insert(schema.shipmentEvents).values({
        shipmentId: dto.shipmentId,
        eventType: 'NDR',
        eventTime: now,
        status: 'NDR',
        description: `NDR: ${dto.ndrReason}${dto.ndrReasonDescription ? ` - ${dto.ndrReasonDescription}` : ''}`,
        isMilestone: true,
        createdAt: now,
      });

      await this.auditService.record(
        {
          actorUserId: principal.userId,
          actorRealm: principal.realm,
          action: 'NDR_CASE_CREATED',
          targetType: 'ndr_case',
          targetId: rows[0]?.id ?? null,
          realm: principal.realm,
          correlationId: meta.correlationId,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          metadata: { shipmentId: dto.shipmentId, ndrReason: dto.ndrReason },
        },
        tx,
      );

      return rows;
    });

    return this.getNdrCase(created.id);
  }

  async resolveNdrCase(
    principal: ShippingPrincipal,
    id: string,
    dto: ResolveNdrCaseDto,
    meta: ShippingRequestMeta,
  ): Promise<NdrCaseDto> {
    const [existing] = await this.db
      .select()
      .from(schema.ndrCases)
      .where(eq(schema.ndrCases.id, id))
      .limit(1);

    if (!existing) {
      throw new NotFoundException({ code: 'NDR_CASE_NOT_FOUND', message: 'NDR case not found' });
    }

    if (existing.resolvedAt) {
      throw new ConflictException({
        code: 'NDR_ALREADY_RESOLVED',
        message: 'NDR case already resolved',
      });
    }

    const [shipment] = await this.db
      .select()
      .from(schema.shipments)
      .where(eq(schema.shipments.id, existing.shipmentId))
      .limit(1);

    const now = new Date();
    const newStatus = this.getNewShipmentStatus(dto.action);

    const [updated] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .update(schema.ndrCases)
        .set({
          actionTaken: dto.action,
          actionReason: dto.actionReason,
          reattemptScheduledAt: dto.reattemptScheduledAt ? new Date(dto.reattemptScheduledAt) : null,
          reattemptCount: existing.reattemptCount + (dto.action === 'REATTEMPT' ? 1 : 0),
          resolvedAt: now,
          resolution: dto.actionReason,
          updatedAt: now,
        })
        .where(eq(schema.ndrCases.id, id))
        .returning();

      // Update shipment
      await tx
        .update(schema.shipments)
        .set({
          status: newStatus,
          ...(dto.action === 'REATTEMPT' ? { outForDeliveryAt: now } : {}),
          ...(dto.action === 'RTO' ? { rtoInitiatedAt: now } : {}),
          updatedAt: now,
        })
        .where(eq(schema.shipments.id, existing.shipmentId));

      // Create shipment event
      await tx.insert(schema.shipmentEvents).values({
        shipmentId: existing.shipmentId,
        eventType: 'NDR_RESOLVED',
        eventTime: now,
        status: newStatus,
        description: `NDR resolved: ${dto.action} - ${dto.actionReason}`,
        isMilestone: true,
        createdAt: now,
      });

      await this.auditService.record(
        {
          actorUserId: principal.userId,
          actorRealm: principal.realm,
          action: 'NDR_CASE_RESOLVED',
          targetType: 'ndr_case',
          targetId: id,
          realm: principal.realm,
          correlationId: meta.correlationId,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          metadata: { action: dto.action, reason: dto.actionReason },
        },
        tx,
      );

      return rows;
    });

    return this.getNdrCase(id);
  }

  private getNewShipmentStatus(action: NdrAction): any {
    switch (action) {
      case 'REATTEMPT':
        return 'OUT_FOR_DELIVERY';
      case 'RTO':
        return 'RTO_INITIATED';
      case 'CUSTOMER_PICKUP':
        return 'OUT_FOR_DELIVERY';
      case 'ADDRESS_CORRECTION':
        return 'OUT_FOR_DELIVERY';
      default:
        return 'EXCEPTION';
    }
  }
}

// Need to import sql
import { sql } from 'drizzle-orm';