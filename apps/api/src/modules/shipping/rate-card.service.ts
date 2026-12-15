import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  CreateRateCardDto,
  UpdateRateCardDto,
  CalculateRateDto,
  RateCalculationResultDto,
  RateCardDto,
} from '@philpzo/contracts';
import { schema, type PhilpzoDatabase } from '@philpzo/database';
import { and, desc, eq } from 'drizzle-orm';
import { DRIZZLE_DB } from '../../infra/database.module';
import { AuditService } from '../audit/audit.service';
import type { ShippingPrincipal } from './shipping.types';
import type { ShippingRequestMeta } from './shipping.types';

@Injectable()
export class RateCardService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: any,
    @Inject(AuditService) private readonly auditService: any,
  ) {}

  async getRateCards(
    principal: ShippingPrincipal,
    query: { courierAccountId?: string; isActive?: boolean; page: number; limit: number },
  ): Promise<{ items: RateCardDto[]; pagination: any }> {
    const conditions = [];
    if (query.courierAccountId) conditions.push(eq(schema.rateCards.courierAccountId, query.courierAccountId));
    if (query.isActive !== undefined) conditions.push(eq(schema.rateCards.isActive, query.isActive));

    const offset = (query.page - 1) * query.limit;
    const rows = await this.db
      .select()
      .from(schema.rateCards)
      .where(conditions.length ? 1 : 0)
      .orderBy(desc(schema.rateCards.createdAt))
      .limit(query.limit)
      .offset(offset);

    const items = rows.map((row) => ({
      id: row.id,
      courierAccountId: row.courierAccountId,
      name: row.name,
      description: row.description,
      zones: row.zones,
      weightSlabs: row.weightSlabs,
      codCharges: row.codCharges,
      insuranceCharges: row.insuranceCharges,
      fuelSurchargeBps: row.fuelSurchargeBps,
      gstRateBps: row.gstRateBps,
      validFrom: row.validFrom.toISOString(),
      validUntil: row.validUntil?.toISOString() ?? null,
      isActive: row.isActive,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }));

    return { items, pagination: { page: query.page, limit: query.limit, total: 0, totalPages: 0 } };
  }

  async getRateCard(id: string): Promise<RateCardDto> {
    const [row] = await this.db
      .select()
      .from(schema.rateCards)
      .where(eq(schema.rateCards.id, id))
      .limit(1);

    if (!row) {
      throw new NotFoundException({ code: 'RATE_CARD_NOT_FOUND', message: 'Rate card not found' });
    }

    return {
      id: row.id,
      courierAccountId: row.courierAccountId,
      name: row.name,
      description: row.description,
      zones: row.zones,
      weightSlabs: row.weightSlabs,
      codCharges: row.codCharges,
      insuranceCharges: row.insuranceCharges,
      fuelSurchargeBps: row.fuelSurchargeBps,
      gstRateBps: row.gstRateBps,
      validFrom: row.validFrom.toISOString(),
      validUntil: row.validUntil?.toISOString() ?? null,
      isActive: row.isActive,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async createRateCard(
    principal: ShippingPrincipal,
    dto: CreateRateCardDto,
    meta: ShippingRequestMeta,
  ): Promise<RateCardDto> {
    if (principal.realm !== 'admin') {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Rate card creation requires admin privileges' });
    }

    // Verify courier account exists
    const [account] = await this.db
      .select()
      .from(schema.courierAccounts)
      .where(eq(schema.courierAccounts.id, dto.courierAccountId))
      .limit(1);

    if (!account) {
      throw new NotFoundException({ code: 'COURIER_ACCOUNT_NOT_FOUND', message: 'Courier account not found' });
    }

    const now = new Date();
    const [created] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .insert(schema.rateCards)
        .values({
          courierAccountId: dto.courierAccountId,
          name: dto.name,
          description: dto.description ?? null,
          zones: dto.zones,
          weightSlabs: dto.weightSlabs,
          codCharges: dto.codCharges,
          insuranceCharges: dto.insuranceCharges,
          fuelSurchargeBps: dto.fuelSurchargeBps,
          gstRateBps: dto.gstRateBps,
          validFrom: dto.validFrom ? new Date(dto.validFrom) : now,
          validUntil: dto.validUntil ? new Date(dto.validUntil) : null,
          isActive: dto.isActive,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      await this.auditService.record(
        {
          actorUserId: principal.userId,
          actorRealm: principal.realm,
          action: 'RATE_CARD_CREATED',
          targetType: 'rate_card',
          targetId: rows[0]?.id ?? null,
          realm: principal.realm,
          correlationId: meta.correlationId,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          metadata: { courierAccountId: dto.courierAccountId, name: dto.name },
        },
        tx,
      );

      return rows;
    });

    return this.getRateCard(created.id);
  }

  async updateRateCard(
    principal: ShippingPrincipal,
    id: string,
    dto: UpdateRateCardDto,
    meta: ShippingRequestMeta,
  ): Promise<RateCardDto> {
    if (principal.realm !== 'admin') {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Rate card update requires admin privileges' });
    }

    const [existing] = await this.db
      .select()
      .from(schema.rateCards)
      .where(eq(schema.rateCards.id, id))
      .limit(1);

    if (!existing) {
      throw new NotFoundException({ code: 'RATE_CARD_NOT_FOUND', message: 'Rate card not found' });
    }

    const now = new Date();
    const [updated] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .update(schema.rateCards)
        .set({
          ...(dto.name !== undefined ? { name: dto.name } : {}),
          ...(dto.description !== undefined ? { description: dto.description } : {}),
          ...(dto.zones !== undefined ? { zones: dto.zones } : {}),
          ...(dto.weightSlabs !== undefined ? { weightSlabs: dto.weightSlabs } : {}),
          ...(dto.codCharges !== undefined ? { codCharges: dto.codCharges } : {}),
          ...(dto.insuranceCharges !== undefined ? { insuranceCharges: dto.insuranceCharges } : {}),
          ...(dto.fuelSurchargeBps !== undefined ? { fuelSurchargeBps: dto.fuelSurchargeBps } : {}),
          ...(dto.gstRateBps !== undefined ? { gstRateBps: dto.gstRateBps } : {}),
          ...(dto.validFrom !== undefined ? { validFrom: dto.validFrom ? new Date(dto.validFrom) : null } : {}),
          ...(dto.validUntil !== undefined ? { validUntil: dto.validUntil ? new Date(dto.validUntil) : null } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
          updatedAt: now,
        })
        .where(eq(schema.rateCards.id, id))
        .returning();

      await this.auditService.record(
        {
          actorUserId: principal.userId,
          actorRealm: principal.realm,
          action: 'RATE_CARD_UPDATED',
          targetType: 'rate_card',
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

    return this.getRateCard(id);
  }

  async deleteRateCard(
    principal: ShippingPrincipal,
    id: string,
    meta: ShippingRequestMeta,
  ): Promise<{ deleted: boolean }> {
    if (principal.realm !== 'admin') {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Rate card deletion requires admin privileges' });
    }

    const [existing] = await this.db
      .select()
      .from(schema.rateCards)
      .where(eq(schema.rateCards.id, id))
      .limit(1);

    if (!existing) {
      throw new NotFoundException({ code: 'RATE_CARD_NOT_FOUND', message: 'Rate card not found' });
    }

    await this.db
      .update(schema.rateCards)
      .set({ isActive: false, updatedAt: new Date() })
      .where(eq(schema.rateCards.id, id));

    await this.auditService.record({
      actorUserId: principal.userId,
      actorRealm: principal.realm,
      action: 'RATE_CARD_DELETED',
      targetType: 'rate_card',
      targetId: id,
      realm: principal.realm,
      correlationId: meta.correlationId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return { deleted: true };
  }

  async calculateRate(
    principal: ShippingPrincipal,
    dto: CalculateRateDto,
  ): Promise<RateCalculationResultDto> {
    // Get the rate card for the courier account
    const [account] = await this.db
      .select()
      .from(schema.courierAccounts)
      .where(eq(schema.courierAccounts.id, dto.courierAccountId))
      .limit(1);

    if (!account) {
      throw new NotFoundException({ code: 'COURIER_ACCOUNT_NOT_FOUND', message: 'Courier account not found' });
    }

    if (account.rateCardId) {
      // Use specific rate card
      return this.calculateFromRateCard(account.rateCardId, dto);
    }

    // Fall back to default rate card for the account
    const [rateCard] = await this.db
      .select()
      .from(schema.rateCards)
      .where(
        and(
          eq(schema.rateCards.courierAccountId, dto.courierAccountId),
          eq(schema.rateCards.isActive, true),
        ),
      )
      .orderBy(desc(schema.rateCards.createdAt))
      .limit(1);

    if (!rateCard) {
      throw new NotFoundException({ code: 'RATE_CARD_NOT_FOUND', message: 'No active rate card found for this courier account' });
    }

    return this.calculateFromRateCard(rateCard.id, dto);
  }

  private async calculateFromRateCard(
    rateCardId: string,
    dto: CalculateRateDto,
  ): Promise<RateCalculationResultDto> {
    const [rateCard] = await this.db
      .select()
      .from(schema.rateCards)
      .where(eq(schema.rateCards.id, rateCardId))
      .limit(1);

    if (!rateCard) {
      throw new NotFoundException({ code: 'RATE_CARD_NOT_FOUND', message: 'Rate card not found' });
    }

    // Simplified rate calculation
    // In real implementation, this would use zones, weight slabs, etc.
    const weightSlabs = rateCard.weightSlabs as any[];
    const zoneRates = rateCard.zones as any;

    let baseRatePaise = 10000; // Default base rate
    let estimatedDeliveryDays = 3;
    let zone = 'DEFAULT';
    let weightSlab = '0-500g';

    // Find matching weight slab
    for (const slab of weightSlabs) {
      if (dto.weightGrams >= slab.minWeightGrams && dto.weightGrams <= slab.maxWeightGrams) {
        baseRatePaise = slab.baseRatePaise;
        weightSlab = `${slab.minWeightGrams}-${slab.maxWeightGrams}g`;
        break;
      }
    }

    // COD charges
    let codChargesPaise = 0;
    if (dto.codRequired) {
      const codCharges = rateCard.codCharges as any;
      // Simplified: percentage of value or fixed amount
      if (codCharges.percentage) {
        codChargesPaise = Math.round(dto.valuePaise! * (codCharges.percentage / 100));
      } else if (codCharges.fixed) {
        codChargesPaise = codCharges.fixed;
      }
    }

    // Insurance charges
    let insuranceChargesPaise = 0;
    if (dto.insuranceRequired && dto.valuePaise) {
      const insuranceCharges = rateCard.insuranceCharges as any;
      if (insuranceCharges.percentage) {
        insuranceChargesPaise = Math.round(dto.valuePaise * (insuranceCharges.percentage / 100));
      } else if (insuranceCharges.fixed) {
        insuranceChargesPaise = insuranceCharges.fixed;
      }
    }

    // Fuel surcharge
    const fuelSurchargePaise = Math.round(baseRatePaise * (rateCard.fuelSurchargeBps / 10000));

    // Subtotal before GST
    const subtotalPaise = baseRatePaise + fuelSurchargePaise + codChargesPaise + insuranceChargesPaise;

    // GST
    const gstPaise = Math.round(subtotalPaise * (rateCard.gstRateBps / 10000));

    // Total
    const totalPaise = subtotalPaise + gstPaise;

    return {
      baseRatePaise,
      fuelSurchargePaise,
      codChargesPaise,
      insuranceChargesPaise,
      gstPaise,
      totalPaise,
      estimatedDeliveryDays,
      zone,
      weightSlab,
    };
  }
}