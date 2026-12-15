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
  CreateCommissionRuleDto,
  ProcessSettlementBatchDto,
  CreateSettlementLineDto,
} from '@philpzo/contracts';
import { schema, type PhilpzoDatabase } from '@philpzo/database';
import { and, desc, eq, gte, inArray, isNull, lte, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { DRIZZLE_DB } from '../../infra/database.module';
import { AuditService } from '../audit/audit.service';
import { InventoryModule } from '../inventory/inventory.module';
import { CartCheckoutModule } from '../cart-checkout/cart-checkout.module';
import { LedgerService } from './ledger.service';
import type { PaymentsLedgerPrincipal } from './payments-ledger.types';
import type { PaymentsLedgerRequestMeta } from './payments-ledger.types';

@Injectable()
export class CommissionService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: any,
    @Inject(AuditService) private readonly auditService: any,
    @Inject(LedgerService) private readonly ledgerService: any,
  ) {}

  async createCommissionRule(
    actor: any,
    dto: any,
    ctx: { correlationId?: string; ipAddress?: string; userAgent?: string },
  ): Promise<any> {
    if (actor.realm !== 'admin') {
      throw new ForbiddenException({ code: 'ADMIN_REQUIRED', message: 'Commission rule management requires admin privileges' });
    }

    if (dto.rateBps < 0 || dto.rateBps > 10000) {
      throw new BadRequestException({ code: 'INVALID_RATE_BPS', message: 'Rate must be between 0 and 10000 basis points' });
    }

    if (dto.minPaise && dto.maxPaise && dto.minPaise > dto.maxPaise) {
      throw new BadRequestException({ code: 'INVALID_MIN_MAX', message: 'Minimum commission cannot exceed maximum' });
    }

    const now = new Date();
    const validFrom = dto.validFrom ? new Date(dto.validFrom) : now;
    const validUntil = dto.validUntil ? new Date(dto.validUntil) : null;

    if (validUntil && validUntil <= validFrom) {
      throw new BadRequestException({ code: 'INVALID_DATE_RANGE', message: 'Valid until must be after valid from' });
    }

    try {
      const [created] = await this.db.transaction(async (tx) => {
        const rows = await tx
          .insert(schema.commissionRules)
          .values({
            name: dto.name,
            description: dto.description ?? null,
            rateBps: dto.rateBps,
            minPaise: dto.minPaise ?? null,
            maxPaise: dto.maxPaise ?? null,
            applicableVendorTypes: dto.applicableVendorTypes ?? null,
            applicableCategoryIds: dto.applicableCategoryIds ?? null,
            applicableVendorIds: dto.applicableVendorIds ?? null,
            validFrom,
            validUntil,
            isActive: dto.isActive ?? true,
            priority: dto.priority ?? 0,
            createdAt: now,
            updatedAt: now,
          })
          .returning();

        await this.auditService.record(
          {
            actorUserId: actor.userId,
            actorRealm: actor.realm,
            action: 'COMMISSION_RULE_CREATED',
            targetType: 'commission_rule',
            targetId: rows[0]?.id ?? null,
            realm: actor.realm,
            correlationId: ctx.correlationId,
            ipAddress: ctx.ipAddress,
            userAgent: ctx.userAgent,
            metadata: { name: dto.name, rateBps: dto.rateBps },
          },
          tx,
        );

        return rows;
      });
      return created;
    } catch (err) {
      if (this.isUniqueViolation(err)) {
        throw new ConflictException({
          code: 'COMMISSION_RULE_EXISTS',
          message: 'Commission rule with this name already exists',
        });
      }
      throw err;
    }
  }

  async listCommissionRules(activeOnly = true): Promise<any> {
    const conditions = activeOnly ? [eq(schema.commissionRules.isActive, true)] : [];
    const rows = await this.db
      .select()
      .from(schema.commissionRules)
      .where(conditions.length ? conditions[0] : undefined)
      .orderBy(desc(schema.commissionRules.priority), schema.commissionRules.validFrom);
    return { items: rows };
  }

  async getCommissionRule(id: string): Promise<any> {
    const [rule] = await this.db
      .select()
      .from(schema.commissionRules)
      .where(eq(schema.commissionRules.id, id))
      .limit(1);
    if (!rule) {
      throw new NotFoundException({ code: 'COMMISSION_RULE_NOT_FOUND', message: 'Commission rule not found' });
    }
    return rule;
  }

  // Calculate commission for a vendor order
  async calculateCommission(vendorOrder: any, orderItems: any[]): Promise<number> {
    // Find applicable commission rules
    const rules = await this.db
      .select()
      .from(schema.commissionRules)
      .where(
        and(
          eq(schema.commissionRules.isActive, true),
          lte(schema.commissionRules.validFrom, new Date()),
          or(isNull(schema.commissionRules.validUntil), gte(schema.commissionRules.validUntil, new Date())),
        ),
      )
      .orderBy(desc(schema.commissionRules.priority));

    let totalCommission = 0;

    for (const item of orderItems) {
      let itemCommission = 0;

      for (const rule of rules) {
        // Check if rule applies to this item
        const vendor = await this.db
          .select()
          .from(schema.vendors)
          .where(eq(schema.vendors.id, vendorId))
          .limit(1);

        if (!vendor.length) continue;

        const vendorData = vendor[0];
        let ruleApplies = true;

        if (rule.applicableVendorTypes && rule.applicableVendorTypes.length > 0) {
          if (!rule.applicableVendorTypes.includes(vendorData.businessType)) {
            ruleApplies = false;
          }
        }

        if (ruleApplies && rule.applicableCategoryIds && rule.applicableCategoryIds.length > 0) {
          // Check if item category matches
          const [item] = await this.db
            .select({ categoryId: schema.products.categoryId })
            .from(schema.productVariants)
            .innerJoin(schema.products, eq(schema.productVariants.productId, schema.products.id))
            .where(eq(schema.productVariants.id, item.productVariantId))
            .limit(1);

          if (item && !rule.applicableCategoryIds.includes(item.categoryId)) {
            ruleApplies = false;
          }
        }

        if (ruleApplies && rule.applicableVendorIds && rule.applicableVendorIds.length > 0) {
          if (!rule.applicableVendorIds.includes(vendorId)) {
            ruleApplies = false;
          }
        }

        if (ruleApplies) {
          const commission = Math.round((item.lineSubtotalPaise * rule.rateBps) / 10000);

          if (rule.minPaise && itemCommission < rule.minPaise) {
            itemCommission = rule.minPaise;
          }
          if (rule.maxPaise && itemCommission > rule.maxPaise) {
            itemCommission = rule.maxPaise;
          }

          itemCommission = commission;
          break; // Use highest priority matching rule
        }
      }

      totalCommission += itemCommission;
    }

    return totalCommission;
  }

  private isUniqueViolation(err: unknown): boolean {
    return (
      typeof err === 'object' &&
      err !== null &&
      'code' in err &&
      (err as { code?: string }).code === '23505'
    );
  }
}