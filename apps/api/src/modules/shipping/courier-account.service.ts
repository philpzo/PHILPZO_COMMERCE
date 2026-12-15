import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  CreateCourierAccountDto,
  UpdateCourierAccountDto,
  TestCourierAccountDto,
  CourierAccountDto,
  LocationDto,
} from '@philpzo/contracts';
import { schema, type PhilpzoDatabase } from '@philpzo/database';
import { and, eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { DRIZZLE_DB } from '../../infra/database.module';
import { AuditService } from '../audit/audit.service';
import type { ShippingPrincipal } from './shipping.types';
import type { ShippingRequestMeta } from './shipping.types';

@Injectable()
export class CourierAccountService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: any,
    @Inject(AuditService) private readonly auditService: any,
  ) {}

  async getCourierAccounts(
    principal: ShippingPrincipal,
    query: { courierId?: string; vendorId?: string; status?: string; page: number; limit: number },
  ): Promise<{ items: CourierAccountDto[]; pagination: any }> {
    const conditions = [];
    if (query.courierId) conditions.push(eq(schema.courierAccounts.courierId, query.courierId));
    if (query.vendorId) conditions.push(eq(schema.courierAccounts.vendorId, query.vendorId));
    if (query.status) conditions.push(eq(schema.courierAccounts.status, query.status));

    const offset = (query.page - 1) * query.limit;
    const rows = await this.db
      .select()
      .from(schema.courierAccounts)
      .where(conditions.length ? 1 : 0)
      .orderBy(schema.courierAccounts.createdAt)
      .limit(query.limit)
      .offset(offset);

    // Get courier details for each
    const courierIds = [...new Set(rows.map((r) => r.courierId))];
    const couriers = await this.db
      .select()
      .from(schema.couriers)
      .where(inArray(schema.couriers.id, courierIds));

    const courierMap = new Map(couriers.map((c) => [c.id, c]));

    const items = rows.map((row) => {
      const courier = courierMap.get(row.courierId);
      return {
        id: row.id,
        courierId: row.courierId,
        courier: courier
          ? {
              id: courier.id,
              type: courier.type,
              name: courier.name,
              displayName: courier.displayName,
              logoUrl: courier.logoUrl,
              websiteUrl: courier.websiteUrl,
              apiBaseUrl: courier.apiBaseUrl,
              supportedServices: courier.supportedServices,
              supportedFeatures: courier.supportedFeatures,
              configSchema: courier.configSchema,
              isActive: courier.isActive,
              createdAt: courier.createdAt.toISOString(),
              updatedAt: courier.updatedAt.toISOString(),
            }
          : null,
        vendorId: row.vendorId,
        accountName: row.accountName,
        settings: row.settings,
        pickupLocation: row.pickupLocation as LocationDto | null,
        isDefault: row.isDefault,
        status: row.status,
        dailyPickupCutoff: row.dailyPickupCutoff?.toString() ?? null,
        rateCardId: row.rateCardId,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      };
    });

    return { items, pagination: { page: query.page, limit: query.limit, total: 0, totalPages: 0 } };
  }

  async getCourierAccount(id: string): Promise<CourierAccountDto> {
    const [row] = await this.db
      .select()
      .from(schema.courierAccounts)
      .where(eq(schema.courierAccounts.id, id))
      .limit(1);

    if (!row) {
      throw new NotFoundException({ code: 'COURIER_ACCOUNT_NOT_FOUND', message: 'Courier account not found' });
    }

    const [courier] = await this.db
      .select()
      .from(schema.couriers)
      .where(eq(schema.couriers.id, row.courierId))
      .limit(1);

    return {
      id: row.id,
      courierId: row.courierId,
      courier: courier
        ? {
            id: courier.id,
            type: courier.type,
            name: courier.name,
            displayName: courier.displayName,
            logoUrl: courier.logoUrl,
            websiteUrl: courier.websiteUrl,
            apiBaseUrl: courier.apiBaseUrl,
            supportedServices: courier.supportedServices,
            supportedFeatures: courier.supportedFeatures,
            configSchema: courier.configSchema,
            isActive: courier.isActive,
            createdAt: courier.createdAt.toISOString(),
            updatedAt: courier.updatedAt.toISOString(),
          }
        : null,
      vendorId: row.vendorId,
      accountName: row.accountName,
      settings: row.settings,
      pickupLocation: row.pickupLocation as LocationDto | null,
      isDefault: row.isDefault,
      status: row.status,
      dailyPickupCutoff: row.dailyPickupCutoff?.toString() ?? null,
      rateCardId: row.rateCardId,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async createCourierAccount(
    principal: ShippingPrincipal,
    dto: CreateCourierAccountDto,
    meta: ShippingRequestMeta,
  ): Promise<CourierAccountDto> {
    // Admin can create platform-wide accounts; vendors can create their own
    if (principal.realm === 'vendor' || principal.realm === 'vendor_staff') {
      if (dto.vendorId && dto.vendorId !== principal.vendorId) {
        throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Cannot create account for another vendor' });
      }
      dto.vendorId = principal.vendorId!;
    } else if (principal.realm !== 'admin') {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Courier account creation requires admin or vendor privileges' });
    }

    // Verify courier exists
    const [courier] = await this.db
      .select()
      .from(schema.couriers)
      .where(eq(schema.couriers.id, dto.courierId))
      .limit(1);

    if (!courier) {
      throw new NotFoundException({ code: 'COURIER_NOT_FOUND', message: 'Courier not found' });
    }

    // Check for duplicate account name
    const [existing] = await this.db
      .select()
      .from(schema.courierAccounts)
      .where(
        and(
          eq(schema.courierAccounts.courierId, dto.courierId),
          eq(schema.courierAccounts.vendorId, dto.vendorId ?? null),
          eq(schema.courierAccounts.accountName, dto.accountName),
        ),
      )
      .limit(1);

    if (existing) {
      throw new ConflictException({ code: 'ACCOUNT_NAME_EXISTS', message: 'Account name already exists for this courier and vendor' });
    }

    // If this is default, unset other defaults
    if (dto.isDefault && dto.vendorId) {
      await this.db
        .update(schema.courierAccounts)
        .set({ isDefault: false })
        .where(
          and(
            eq(schema.courierAccounts.vendorId, dto.vendorId),
            eq(schema.courierAccounts.isDefault, true),
          ),
        );
    }

    const now = new Date();
    const [created] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .insert(schema.courierAccounts)
        .values({
          courierId: dto.courierId,
          vendorId: dto.vendorId ?? null,
          accountName: dto.accountName,
          credentials: dto.credentials,
          settings: dto.settings,
          pickupLocation: dto.pickupLocation ?? null,
          isDefault: dto.isDefault,
          status: dto.status,
          dailyPickupCutoff: dto.dailyPickupCutoff ?? null,
          rateCardId: dto.rateCardId ?? null,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      await this.auditService.record(
        {
          actorUserId: principal.userId,
          actorRealm: principal.realm,
          action: 'COURIER_ACCOUNT_CREATED',
          targetType: 'courier_account',
          targetId: rows[0]?.id ?? null,
          realm: principal.realm,
          correlationId: meta.correlationId,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          metadata: { courierId: dto.courierId, vendorId: dto.vendorId ?? null, accountName: dto.accountName },
        },
        tx,
      );

      return rows;
    });

    return this.getCourierAccount(created.id);
  }

  async updateCourierAccount(
    principal: ShippingPrincipal,
    id: string,
    dto: UpdateCourierAccountDto,
    meta: ShippingRequestMeta,
  ): Promise<CourierAccountDto> {
    const [existing] = await this.db
      .select()
      .from(schema.courierAccounts)
      .where(eq(schema.courierAccounts.id, id))
      .limit(1);

    if (!existing) {
      throw new NotFoundException({ code: 'COURIER_ACCOUNT_NOT_FOUND', message: 'Courier account not found' });
    }

    // Permission check
    if (principal.realm === 'vendor' || principal.realm === 'vendor_staff') {
      if (existing.vendorId !== principal.vendorId) {
        throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Cannot update another vendor\'s account' });
      }
    } else if (principal.realm !== 'admin') {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Insufficient privileges' });
    }

    // If setting as default, unset other defaults
    if (dto.isDefault && existing.vendorId) {
      await this.db
        .update(schema.courierAccounts)
        .set({ isDefault: false })
        .where(
          and(
            eq(schema.courierAccounts.vendorId, existing.vendorId),
            eq(schema.courierAccounts.isDefault, true),
          ),
        );
    }

    const now = new Date();
    const [updated] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .update(schema.courierAccounts)
        .set({
          ...(dto.accountName !== undefined ? { accountName: dto.accountName } : {}),
          ...(dto.credentials !== undefined ? { credentials: dto.credentials } : {}),
          ...(dto.settings !== undefined ? { settings: dto.settings } : {}),
          ...(dto.pickupLocation !== undefined ? { pickupLocation: dto.pickupLocation } : {}),
          ...(dto.isDefault !== undefined ? { isDefault: dto.isDefault } : {}),
          ...(dto.status !== undefined ? { status: dto.status } : {}),
          ...(dto.dailyPickupCutoff !== undefined ? { dailyPickupCutoff: dto.dailyPickupCutoff } : {}),
          ...(dto.rateCardId !== undefined ? { rateCardId: dto.rateCardId } : {}),
          updatedAt: now,
        })
        .where(eq(schema.courierAccounts.id, id))
        .returning();

      await this.auditService.record(
        {
          actorUserId: principal.userId,
          actorRealm: principal.realm,
          action: 'COURIER_ACCOUNT_UPDATED',
          targetType: 'courier_account',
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

    return this.getCourierAccount(id);
  }

  async deleteCourierAccount(
    principal: ShippingPrincipal,
    id: string,
    meta: ShippingRequestMeta,
  ): Promise<{ deleted: boolean }> {
    if (principal.realm !== 'admin') {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Account deletion requires admin privileges' });
    }

    const [existing] = await this.db
      .select()
      .from(schema.courierAccounts)
      .where(eq(schema.courierAccounts.id, id))
      .limit(1);

    if (!existing) {
      throw new NotFoundException({ code: 'COURIER_ACCOUNT_NOT_FOUND', message: 'Courier account not found' });
    }

    await this.db
      .update(schema.courierAccounts)
      .set({ status: 'INACTIVE', updatedAt: new Date() })
      .where(eq(schema.courierAccounts.id, id));

    await this.auditService.record({
      actorUserId: principal.userId,
      actorRealm: principal.realm,
      action: 'COURIER_ACCOUNT_DELETED',
      targetType: 'courier_account',
      targetId: id,
      realm: principal.realm,
      correlationId: meta.correlationId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return { deleted: true };
  }

  async testCourierAccount(
    principal: ShippingPrincipal,
    dto: TestCourierAccountDto,
    meta: ShippingRequestMeta,
  ): Promise<{ success: boolean; message: string }> {
    // This would integrate with actual courier APIs
    // For now, return a mock success
    return { success: true, message: 'Test connection successful (mock)' };
  }
}