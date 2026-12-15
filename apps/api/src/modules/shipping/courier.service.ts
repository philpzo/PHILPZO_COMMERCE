import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { CreateCourierDto, UpdateCourierDto, CourierDto } from '@philpzo/contracts';
import { schema, type PhilpzoDatabase } from '@philpzo/database';
import { eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { DRIZZLE_DB } from '../../infra/database.module';
import { AuditService } from '../audit/audit.service';
import type { ShippingPrincipal } from './shipping.types';
import type { ShippingRequestMeta } from './shipping.types';

@Injectable()
export class CourierService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: any,
    @Inject(AuditService) private readonly auditService: any,
  ) {}

  async getCouriers(): Promise<CourierDto[]> {
    const rows = await this.db
      .select()
      .from(schema.couriers)
      .where(eq(schema.couriers.isActive, true))
      .orderBy(schema.couriers.name);

    return rows.map((row) => ({
      id: row.id,
      type: row.type,
      name: row.name,
      displayName: row.displayName,
      logoUrl: row.logoUrl,
      websiteUrl: row.websiteUrl,
      apiBaseUrl: row.apiBaseUrl,
      supportedServices: row.supportedServices,
      supportedFeatures: row.supportedFeatures,
      configSchema: row.configSchema,
      isActive: row.isActive,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }));
  }

  async getCourier(id: string): Promise<CourierDto> {
    const [row] = await this.db
      .select()
      .from(schema.couriers)
      .where(eq(schema.couriers.id, id))
      .limit(1);

    if (!row) {
      throw new NotFoundException({ code: 'COURIER_NOT_FOUND', message: 'Courier not found' });
    }

    return {
      id: row.id,
      type: row.type,
      name: row.name,
      displayName: row.displayName,
      logoUrl: row.logoUrl,
      websiteUrl: row.websiteUrl,
      apiBaseUrl: row.apiBaseUrl,
      supportedServices: row.supportedServices,
      supportedFeatures: row.supportedFeatures,
      configSchema: row.configSchema,
      isActive: row.isActive,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async createCourier(
    principal: ShippingPrincipal,
    dto: CreateCourierDto,
    meta: ShippingRequestMeta,
  ): Promise<CourierDto> {
    if (principal.realm !== 'admin') {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Courier creation requires admin privileges' });
    }

    // Check if type already exists
    const [existing] = await this.db
      .select()
      .from(schema.couriers)
      .where(eq(schema.couriers.type, dto.type))
      .limit(1);

    if (existing) {
      throw new ConflictException({ code: 'COURIER_TYPE_EXISTS', message: `Courier type ${dto.type} already exists` });
    }

    const now = new Date();
    const [created] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .insert(schema.couriers)
        .values({
          type: dto.type,
          name: dto.name,
          displayName: dto.displayName,
          logoUrl: dto.logoUrl ?? null,
          websiteUrl: dto.websiteUrl ?? null,
          apiBaseUrl: dto.apiBaseUrl ?? null,
          supportedServices: dto.supportedServices,
          supportedFeatures: dto.supportedFeatures,
          configSchema: dto.configSchema,
          isActive: dto.isActive,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      await this.auditService.record(
        {
          actorUserId: principal.userId,
          actorRealm: principal.realm,
          action: 'COURIER_CREATED',
          targetType: 'courier',
          targetId: rows[0]?.id ?? null,
          realm: principal.realm,
          correlationId: meta.correlationId,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          metadata: { type: dto.type, name: dto.name },
        },
        tx,
      );

      return rows;
    });

    return {
      id: created.id,
      type: created.type,
      name: created.name,
      displayName: created.displayName,
      logoUrl: created.logoUrl,
      websiteUrl: created.websiteUrl,
      apiBaseUrl: created.apiBaseUrl,
      supportedServices: created.supportedServices,
      supportedFeatures: created.supportedFeatures,
      configSchema: created.configSchema,
      isActive: created.isActive,
      createdAt: created.createdAt.toISOString(),
      updatedAt: created.updatedAt.toISOString(),
    };
  }

  async updateCourier(
    principal: ShippingPrincipal,
    id: string,
    dto: UpdateCourierDto,
    meta: ShippingRequestMeta,
  ): Promise<CourierDto> {
    if (principal.realm !== 'admin') {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Courier update requires admin privileges' });
    }

    const [existing] = await this.db
      .select()
      .from(schema.couriers)
      .where(eq(schema.couriers.id, id))
      .limit(1);

    if (!existing) {
      throw new NotFoundException({ code: 'COURIER_NOT_FOUND', message: 'Courier not found' });
    }

    const now = new Date();
    const [updated] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .update(schema.couriers)
        .set({
          ...(dto.name !== undefined ? { name: dto.name } : {}),
          ...(dto.displayName !== undefined ? { displayName: dto.displayName } : {}),
          ...(dto.logoUrl !== undefined ? { logoUrl: dto.logoUrl } : {}),
          ...(dto.websiteUrl !== undefined ? { websiteUrl: dto.websiteUrl } : {}),
          ...(dto.apiBaseUrl !== undefined ? { apiBaseUrl: dto.apiBaseUrl } : {}),
          ...(dto.supportedServices !== undefined ? { supportedServices: dto.supportedServices } : {}),
          ...(dto.supportedFeatures !== undefined ? { supportedFeatures: dto.supportedFeatures } : {}),
          ...(dto.configSchema !== undefined ? { configSchema: dto.configSchema } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
          updatedAt: now,
        })
        .where(eq(schema.couriers.id, id))
        .returning();

      await this.auditService.record(
        {
          actorUserId: principal.userId,
          actorRealm: principal.realm,
          action: 'COURIER_UPDATED',
          targetType: 'courier',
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

    return {
      id: updated.id,
      type: updated.type,
      name: updated.name,
      displayName: updated.displayName,
      logoUrl: updated.logoUrl,
      websiteUrl: updated.websiteUrl,
      apiBaseUrl: updated.apiBaseUrl,
      supportedServices: updated.supportedServices,
      supportedFeatures: updated.supportedFeatures,
      configSchema: updated.configSchema,
      isActive: updated.isActive,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    };
  }
}