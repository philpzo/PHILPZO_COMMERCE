import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { CreateShipmentEventDto, GetShipmentEventsDto, ShipmentEventDto } from '@philpzo/contracts';
import { schema, type PhilpzoDatabase } from '@philpzo/database';
import { and, desc, eq } from 'drizzle-orm';
import { DRIZZLE_DB } from '../../infra/database.module';
import { AuditService } from '../audit/audit.service';
import type { ShippingPrincipal } from './shipping.types';
import type { ShippingRequestMeta } from './shipping.types';

@Injectable()
export class ShipmentEventService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: any,
    @Inject(AuditService) private readonly auditService: any,
  ) {}

  async getShipmentEvents(query: GetShipmentEventsDto): Promise<{ items: ShipmentEventDto[]; pagination: any }> {
    const conditions = [eq(schema.shipmentEvents.shipmentId, query.shipmentId)];
    if (query.eventType) conditions.push(eq(schema.shipmentEvents.eventType, query.eventType));

    const offset = (query.page - 1) * query.limit;
    const rows = await this.db
      .select()
      .from(schema.shipmentEvents)
      .where(conditions.length ? 1 : 0)
      .orderBy(desc(schema.shipmentEvents.eventTime))
      .limit(query.limit)
      .offset(offset);

    const items = rows.map((row) => ({
      id: row.id,
      shipmentId: row.shipmentId,
      eventType: row.eventType,
      eventTime: row.eventTime.toISOString(),
      location: row.location,
      status: row.status,
      description: row.description,
      rawPayload: row.rawPayload,
      isMilestone: row.isMilestone,
      createdAt: row.createdAt.toISOString(),
    }));

    return { items, pagination: { page: query.page, limit: query.limit, total: 0, totalPages: 0 } };
  }

  async createShipmentEvent(
    principal: ShippingPrincipal,
    dto: CreateShipmentEventDto,
    meta: ShippingRequestMeta,
  ): Promise<ShipmentEventDto> {
    // Verify shipment exists
    const [shipment] = await this.db
      .select()
      .from(schema.shipments)
      .where(eq(schema.shipments.id, dto.shipmentId))
      .limit(1);

    if (!shipment) {
      throw new NotFoundException({ code: 'SHIPMENT_NOT_FOUND', message: 'Shipment not found' });
    }

    const now = new Date();
    const [created] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .insert(schema.shipmentEvents)
        .values({
          shipmentId: dto.shipmentId,
          eventType: dto.eventType,
          eventTime: new Date(dto.eventTime),
          location: dto.location ?? null,
          status: dto.status,
          description: dto.description ?? null,
          rawPayload: dto.rawPayload ?? null,
          isMilestone: dto.isMilestone,
          createdAt: now,
        })
        .returning();

      // Update shipment status if this is a milestone event
      if (dto.isMilestone) {
        await tx
          .update(schema.shipments)
          .set({
            status: dto.status,
            ...(dto.status === 'PICKED_UP' ? { pickedUpAt: new Date(dto.eventTime) } : {}),
            ...(dto.status === 'IN_TRANSIT' ? { firstScanAt: new Date(dto.eventTime) } : {}),
            ...(dto.status === 'OUT_FOR_DELIVERY' ? { outForDeliveryAt: new Date(dto.eventTime) } : {}),
            ...(dto.status === 'DELIVERED' ? { deliveredAt: new Date(dto.eventTime) } : {}),
            ...(dto.status === 'RTO_INITIATED' ? { rtoInitiatedAt: new Date(dto.eventTime) } : {}),
            ...(dto.status === 'RTO_DELIVERED' ? { rtoDeliveredAt: new Date(dto.eventTime) } : {}),
            updatedAt: now,
          })
          .where(eq(schema.shipments.id, dto.shipmentId));
      }

      await this.auditService.record(
        {
          actorUserId: principal.userId,
          actorRealm: principal.realm,
          action: 'SHIPMENT_EVENT_CREATED',
          targetType: 'shipment_event',
          targetId: rows[0]?.id ?? null,
          realm: principal.realm,
          correlationId: meta.correlationId,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          metadata: { shipmentId: dto.shipmentId, eventType: dto.eventType },
        },
        tx,
      );

      return rows;
    });

    return {
      id: created.id,
      shipmentId: created.shipmentId,
      eventType: created.eventType,
      eventTime: created.eventTime.toISOString(),
      location: created.location,
      status: created.status,
      description: created.description,
      rawPayload: created.rawPayload,
      isMilestone: created.isMilestone,
      createdAt: created.createdAt.toISOString(),
    };
  }
}