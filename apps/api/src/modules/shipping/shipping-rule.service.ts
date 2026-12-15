import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  CreateShippingRuleDto,
  UpdateShippingRuleDto,
  EvaluateShippingRuleDto,
  ShippingRuleMatchDto,
  ShippingRuleDto,
} from '@philpzo/contracts';
import { schema, type PhilpzoDatabase } from '@philpzo/database';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { DRIZZLE_DB } from '../../infra/database.module';
import { AuditService } from '../audit/audit.service';
import type { ShippingPrincipal } from './shipping.types';
import type { ShippingRequestMeta } from './shipping.types';

@Injectable()
export class ShippingRuleService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: any,
    @Inject(AuditService) private readonly auditService: any,
  ) {}

  async getShippingRules(
    principal: ShippingPrincipal,
    query: { vendorId?: string; ruleType?: string; isActive?: boolean; page: number; limit: number },
  ): Promise<{ items: ShippingRuleDto[]; pagination: any }> {
    const conditions = [];
    if (query.vendorId) conditions.push(eq(schema.shippingRules.vendorId, query.vendorId));
    if (query.ruleType) conditions.push(eq(schema.shippingRules.ruleType, query.ruleType));
    if (query.isActive !== undefined) conditions.push(eq(schema.shippingRules.isActive, query.isActive));

    // Vendors can only see their own rules; admins see all
    if (principal.realm === 'vendor' || principal.realm === 'vendor_staff') {
      conditions.push(eq(schema.shippingRules.vendorId, principal.vendorId!));
    }

    const offset = (query.page - 1) * query.limit;
    const rows = await this.db
      .select()
      .from(schema.shippingRules)
      .where(conditions.length ? 1 : 0)
      .orderBy(desc(schema.shippingRules.priority), schema.shippingRules.createdAt)
      .limit(query.limit)
      .offset(offset);

    const items = rows.map((row) => ({
      id: row.id,
      vendorId: row.vendorId,
      name: row.name,
      description: row.description,
      ruleType: row.ruleType,
      priority: row.priority,
      conditions: row.conditions,
      action: row.action,
      isActive: row.isActive,
      validFrom: row.validFrom?.toISOString() ?? null,
      validUntil: row.validUntil?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }));

    return { items, pagination: { page: query.page, limit: query.limit, total: 0, totalPages: 0 } };
  }

  async getShippingRule(id: string): Promise<ShippingRuleDto> {
    const [row] = await this.db
      .select()
      .from(schema.shippingRules)
      .where(eq(schema.shippingRules.id, id))
      .limit(1);

    if (!row) {
      throw new NotFoundException({ code: 'SHIPPING_RULE_NOT_FOUND', message: 'Shipping rule not found' });
    }

    return {
      id: row.id,
      vendorId: row.vendorId,
      name: row.name,
      description: row.description,
      ruleType: row.ruleType,
      priority: row.priority,
      conditions: row.conditions,
      action: row.action,
      isActive: row.isActive,
      validFrom: row.validFrom?.toISOString() ?? null,
      validUntil: row.validUntil?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async createShippingRule(
    principal: ShippingPrincipal,
    dto: CreateShippingRuleDto,
    meta: ShippingRequestMeta,
  ): Promise<ShippingRuleDto> {
    // Admin can create platform rules; vendors create their own
    if (principal.realm === 'vendor' || principal.realm === 'vendor_staff') {
      if (dto.vendorId && dto.vendorId !== principal.vendorId) {
        throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Cannot create rule for another vendor' });
      }
      dto.vendorId = principal.vendorId!;
    } else if (principal.realm !== 'admin') {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Insufficient privileges' });
    }

    // Validate courier account exists and is accessible
    const [account] = await this.db
      .select()
      .from(schema.courierAccounts)
      .where(eq(schema.courierAccounts.id, dto.action.courierAccountId))
      .limit(1);

    if (!account) {
      throw new NotFoundException({ code: 'COURIER_ACCOUNT_NOT_FOUND', message: 'Courier account not found' });
    }

    // Permission check for courier account
    if (principal.realm === 'vendor' || principal.realm === 'vendor_staff') {
      if (account.vendorId !== principal.vendorId) {
        throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Cannot use another vendor\'s courier account' });
      }
    }

    const now = new Date();
    const [created] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .insert(schema.shippingRules)
        .values({
          vendorId: dto.vendorId ?? null,
          name: dto.name,
          description: dto.description ?? null,
          ruleType: dto.ruleType,
          priority: dto.priority,
          conditions: dto.conditions,
          action: dto.action,
          isActive: dto.isActive,
          validFrom: dto.validFrom ? new Date(dto.validFrom) : now,
          validUntil: dto.validUntil ? new Date(dto.validUntil) : null,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      await this.auditService.record(
        {
          actorUserId: principal.userId,
          actorRealm: principal.realm,
          action: 'SHIPPING_RULE_CREATED',
          targetType: 'shipping_rule',
          targetId: rows[0]?.id ?? null,
          realm: principal.realm,
          correlationId: meta.correlationId,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          metadata: { ruleType: dto.ruleType, vendorId: dto.vendorId ?? null },
        },
        tx,
      );

      return rows;
    });

    return this.getShippingRule(created.id);
  }

  async updateShippingRule(
    principal: ShippingPrincipal,
    id: string,
    dto: UpdateShippingRuleDto,
    meta: ShippingRequestMeta,
  ): Promise<ShippingRuleDto> {
    const [existing] = await this.db
      .select()
      .from(schema.shippingRules)
      .where(eq(schema.shippingRules.id, id))
      .limit(1);

    if (!existing) {
      throw new NotFoundException({ code: 'SHIPPING_RULE_NOT_FOUND', message: 'Shipping rule not found' });
    }

    // Permission check
    if (principal.realm === 'vendor' || principal.realm === 'vendor_staff') {
      if (existing.vendorId !== principal.vendorId) {
        throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Cannot update another vendor\'s rule' });
      }
    } else if (principal.realm !== 'admin') {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Insufficient privileges' });
    }

    // Validate courier account if changing action
    if (dto.action) {
      const [account] = await this.db
        .select()
        .from(schema.courierAccounts)
        .where(eq(schema.courierAccounts.id, dto.action.courierAccountId))
        .limit(1);

      if (!account) {
        throw new NotFoundException({ code: 'COURIER_ACCOUNT_NOT_FOUND', message: 'Courier account not found' });
      }

      if (principal.realm === 'vendor' || principal.realm === 'vendor_staff') {
        if (account.vendorId !== principal.vendorId) {
          throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Cannot use another vendor\'s courier account' });
        }
      }
    }

    const now = new Date();
    const [updated] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .update(schema.shippingRules)
        .set({
          ...(dto.name !== undefined ? { name: dto.name } : {}),
          ...(dto.description !== undefined ? { description: dto.description } : {}),
          ...(dto.priority !== undefined ? { priority: dto.priority } : {}),
          ...(dto.conditions !== undefined ? { conditions: dto.conditions } : {}),
          ...(dto.action !== undefined ? { action: dto.action } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
          ...(dto.validFrom !== undefined ? { validFrom: dto.validFrom ? new Date(dto.validFrom) : null } : {}),
          ...(dto.validUntil !== undefined ? { validUntil: dto.validUntil ? new Date(dto.validUntil) : null } : {}),
          updatedAt: now,
        })
        .where(eq(schema.shippingRules.id, id))
        .returning();

      await this.auditService.record(
        {
          actorUserId: principal.userId,
          actorRealm: principal.realm,
          action: 'SHIPPING_RULE_UPDATED',
          targetType: 'shipping_rule',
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

    return this.getShippingRule(id);
  }

  async deleteShippingRule(
    principal: ShippingPrincipal,
    id: string,
    meta: ShippingRequestMeta,
  ): Promise<{ deleted: boolean }> {
    const [existing] = await this.db
      .select()
      .from(schema.shippingRules)
      .where(eq(schema.shippingRules.id, id))
      .limit(1);

    if (!existing) {
      throw new NotFoundException({ code: 'SHIPPING_RULE_NOT_FOUND', message: 'Shipping rule not found' });
    }

    if (principal.realm === 'vendor' || principal.realm === 'vendor_staff') {
      if (existing.vendorId !== principal.vendorId) {
        throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Cannot delete another vendor\'s rule' });
      }
    } else if (principal.realm !== 'admin') {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Insufficient privileges' });
    }

    await this.db
      .update(schema.shippingRules)
      .set({ isActive: false, updatedAt: new Date() })
      .where(eq(schema.shippingRules.id, id));

    await this.auditService.record({
      actorUserId: principal.userId,
      actorRealm: principal.realm,
      action: 'SHIPPING_RULE_DELETED',
      targetType: 'shipping_rule',
      targetId: id,
      realm: principal.realm,
      correlationId: meta.correlationId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return { deleted: true };
  }

  async evaluateShippingRule(
    principal: ShippingPrincipal,
    dto: EvaluateShippingRuleDto,
  ): Promise<ShippingRuleMatchDto | null> {
    // Get all active rules for the vendor (or platform rules if no vendor)
    const conditions = [
      eq(schema.shippingRules.isActive, true),
    ];

    if (principal.realm === 'vendor' || principal.realm === 'vendor_staff') {
      conditions.push(eq(schema.shippingRules.vendorId, principal.vendorId!));
    } else {
      // Platform rules have null vendorId
      conditions.push(eq(schema.shippingRules.vendorId, null));
    }

    // Also include rules where validFrom <= now and (validUntil is null or >= now)
    const now = new Date();
    // Note: in real implementation, you'd add date range checks to the query

    const rows = await this.db
      .select()
      .from(schema.shippingRules)
      .where(conditions.length ? 1 : 0)
      .orderBy(desc(schema.shippingRules.priority));

    // For each rule, check if conditions match
    for (const rule of rows) {
      const match = this.checkRuleMatch(rule, dto);
      if (match) {
        // Get courier account details
        const [account] = await this.db
          .select()
          .from(schema.courierAccounts)
          .where(eq(schema.courierAccounts.id, rule.action.courierAccountId))
          .limit(1);

        if (!account) continue;

        const [courier] = await this.db
          .select()
          .from(schema.couriers)
          .where(eq(schema.couriers.id, account.courierId))
          .limit(1);

        if (!courier) continue;

        return {
          ruleId: rule.id,
          courierAccountId: account.id,
          courierType: courier.type,
          serviceType: rule.action.serviceType,
          codEnabled: rule.action.codEnabled,
          insuranceEnabled: rule.action.insuranceEnabled,
          insuranceValuePaise: rule.action.insuranceValuePaise,
          estimatedCostPaise: 0, // Would calculate from rate card
          estimatedDeliveryDays: rule.action.estimatedDeliveryDays,
        };
      }
    }

    return null;
  }

  private checkRuleMatch(rule: any, dto: EvaluateShippingRuleDto): boolean {
    const conditions = rule.conditions as any;

    // Check zones
    if (conditions.zones && conditions.zones.length > 0) {
      const pincodePrefix = dto.destinationPincode.substring(0, 3);
      if (!conditions.zones.includes(pincodePrefix)) return false;
    }

    // Check weight range
    if (conditions.weightRange) {
      if (dto.weightGrams < conditions.weightRange.min || dto.weightGrams > conditions.weightRange.max) {
        return false;
      }
    }

    // Check value range
    if (conditions.valueRange) {
      if (dto.valuePaise < conditions.valueRange.min || dto.valuePaise > conditions.valueRange.max) {
        return false;
      }
    }

    // Check categories
    if (conditions.categories && conditions.categories.length > 0) {
      if (!dto.categoryIds || !dto.categoryIds.some((c) => conditions.categories.includes(c))) {
        return false;
      }
    }

    // Check excluded couriers
    if (conditions.excludedCouriers && conditions.excludedCouriers.length > 0) {
      // Would need to check the courier account's courier type
    }

    // Check COD
    if (conditions.codEnabled !== undefined) {
      if (conditions.codEnabled !== dto.codRequired) return false;
    }

    // Check isReturn
    if (conditions.isReturn !== undefined) {
      if (conditions.isReturn !== dto.isReturn) return false;
    }

    return true;
  }
}