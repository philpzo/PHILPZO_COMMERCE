import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { CreateTaxRuleDto } from '@philpzo/contracts';
import { schema, type PhilpzoDatabase } from '@philpzo/database';
import { and, desc, eq, gte, inArray, isNull, lte, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { DRIZZLE_DB } from '../../infra/database.module';
import { AuditService } from '../audit/audit.service';
import type { PaymentsLedgerPrincipal } from './payments-ledger.types';
import type { PaymentsLedgerRequestMeta } from './payments-ledger.types';

@Injectable()
export class TaxService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: any,
    @Inject(AuditService) private readonly auditService: any,
  ) {}

  async createTaxRule(
    actor: any,
    dto: any,
    ctx: { correlationId?: string; ipAddress?: string; userAgent?: string },
  ): Promise<any> {
    if (actor.realm !== 'admin') {
      throw new ForbiddenException({ code: 'ADMIN_REQUIRED', message: 'Tax rule management requires admin privileges' });
    }

    if (dto.rateBps < 0) {
      throw new BadRequestException({ code: 'INVALID_RATE_BPS', message: 'Tax rate cannot be negative' });
    }

    const isCgst = dto.isCgst ?? false;
    const isSgst = dto.isSgst ?? false;
    const isIgst = dto.isIgst ?? false;

    if (!isCgst && !isSgst && !isIgst) {
      throw new BadRequestException({ code: 'INVALID_TAX_TYPE', message: 'At least one of CGST, SGST, or IGST must be true' });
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
          .insert(schema.taxRules)
          .values({
            name: dto.name,
            description: dto.description ?? null,
            rateBps: dto.rateBps,
            applicableCategoryIds: dto.applicableCategoryIds ?? null,
            applicableStateCodes: dto.applicableStateCodes ?? null,
            isCgst: isCgst,
            isSgst: isSgst,
            isIgst: isIgst,
            validFrom,
            validUntil,
            isActive: dto.isActive ?? true,
            createdAt: now,
            updatedAt: now,
          })
          .returning();

        await this.auditService.record(
          {
            actorUserId: actor.userId,
            actorRealm: actor.realm,
            action: 'TAX_RULE_CREATED',
            targetType: 'tax_rule',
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
          code: 'TAX_RULE_EXISTS',
          message: 'Tax rule with this name already exists',
        });
      }
      throw err;
    }
  }

  async listTaxRules(activeOnly = true): Promise<any> {
    const conditions = activeOnly ? [eq(schema.taxRules.isActive, true)] : [];
    const rows = await this.db
      .select()
      .from(schema.taxRules)
      .where(conditions.length ? conditions[0] : undefined)
      .orderBy(desc(schema.taxRules.validFrom));
    return { items: rows };
  }

  async getTaxRule(id: string): Promise<any> {
    const [rule] = await this.db
      .select()
      .from(schema.taxRules)
      .where(eq(schema.taxRules.id, id))
      .limit(1);
    if (!rule) {
      throw new NotFoundException({ code: 'TAX_RULE_NOT_FOUND', message: 'Tax rule not found' });
    }
    return rule;
  }

  async calculateTax(
    subtotalPaise: number,
    categoryId: string,
    shippingStateCode: string,
    billingStateCode: string,
  ): Promise<{ cgst: number; sgst: number; igst: number; total: number }> {
    const now = new Date();

    // Get applicable tax rules
    const rules = await this.db
      .select()
      .from(schema.taxRules)
      .where(
        and(
          eq(schema.taxRules.isActive, true),
          lte(schema.taxRules.validFrom, new Date()),
          or(isNull(schema.taxRules.validUntil), gte(schema.taxRules.validUntil, new Date())),
        ),
      )
      .orderBy(desc(schema.taxRules.validFrom));

    // Find applicable rule for category
    let applicableRule = null;
    for (const rule of rules) {
      if (rule.applicableCategoryIds && rule.applicableCategoryIds.length > 0) {
        if (rule.applicableCategoryIds.includes(categoryId)) {
          applicableRule = rule;
          break;
        }
      } else if (!rule.applicableCategoryIds || rule.applicableCategoryIds.length === 0) {
        applicableRule = rule;
        break;
      }
    }

    if (!applicableRule) {
      return { cgst: 0, sgst: 0, igst: 0, total: 0 };
    }

    const rate = applicableRule.rateBps / 10000; // Convert bps to decimal
    const taxAmount = Math.round(subtotalPaise * rate);

    let cgst = 0;
    let sgst = 0;
    let igst = 0;

    if (shippingStateCode === billingStateCode) {
      // Intra-state: CGST + SGST
      if (subtotalPaise.isCgst) cgst = Math.round(subtotalPaise / 2);
      if (subtotalPaise.isSgst) sgst = Math.round(subtotalPaise / 2);
    } else {
      // Inter-state: IGST
      if (subtotalPaise.isIgst) igst = subtotalPaise;
    }

    return { cgst, sgst, igst, total: cgst + sgst + igst };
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