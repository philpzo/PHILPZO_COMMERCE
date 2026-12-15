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
  CreateSettlementBatchDto,
  ProcessSettlementBatchDto,
  CreateSettlementLineDto,
} from '@philpzo/contracts';
import { schema, type PhilpzoDatabase } from '@philpzo/database';
import { and, desc, eq, gte, inArray, isNull, lte, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { DRIZZLE_DB } from '../../infra/database.module';
import { AuditService } from '../audit/audit.service';
import { CommissionService } from './commission.service';
import { TaxService } from './tax.service';
import { LedgerService } from './ledger.service';
import { InventoryModule } from '../inventory/inventory.module';
import { CartCheckoutModule } from '../cart-checkout/cart-checkout.module';
import type { PaymentsLedgerPrincipal } from './payments-ledger.types';
import type { PaymentsLedgerRequestMeta } from './payments-ledger.types';

function generateBatchNumber(): string {
  const now = new Date();
  const year = now.getFullYear();
  const random = randomUUID().slice(0, 6).toUpperCase();
  return `SET-${year}-${random}`;
}

@Injectable()
export class SettlementService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: any,
    @Inject(AuditService) private readonly auditService: any,
    @Inject(CommissionService) private readonly commissionService: any,
    @Inject(TaxService) private readonly taxService: any,
    @Inject(LedgerService) private readonly ledgerService: any,
  ) {}

  async createSettlementBatch(
    actor: any,
    dto: any,
    ctx: { correlationId?: string; ipAddress?: string; userAgent?: string },
  ): Promise<any> {
    if (actor.realm !== 'admin' && actor.realm !== 'operations') {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Settlement management requires admin or operations privileges' });
    }

    const [vendor] = await this.db
      .select()
      .from(schema.vendors)
      .where(eq(schema.vendors.id, dto.vendorId))
      .limit(1);

    if (!vendor.length) {
      throw new NotFoundException({ code: 'VENDOR_NOT_FOUND', message: 'Vendor not found' });
    }

    if (dto.periodStart >= dto.periodEnd) {
      throw new BadRequestException({ code: 'INVALID_PERIOD', message: 'Period start must be before period end' });
    }

    // Get all vendor orders in the period that are delivered
    const vendorOrders = await this.db
      .select()
      .from(schema.vendorOrders)
      .where(
        and(
          eq(schema.vendorOrders.vendorId, dto.vendorId),
          eq(schema.vendorOrders.status, 'DELIVERED'),
          gte(schema.vendorOrders.deliveredAt, dto.periodStart),
          lte(schema.vendorOrders.deliveredAt, dto.periodEnd),
        ),
      );

    // Get order items for these vendor orders
    const vendorOrderIds = vendorOrders.map((vo) => vo.id);
    const orderItems = vendorOrderIds.length > 0
      ? await this.db
          .select()
          .from(schema.orderItems)
          .where(inArray(schema.orderItems.vendorOrderId, vendorOrderIds))
      : [];

    // Calculate totals
    let grossPaise = 0;
    let commissionPaise = 0;
    let taxPaise = 0;
    let shippingPaise = 0;
    let refundPaise = 0;

    for (const item of orderItems) {
      grossPaise += item.lineSubtotalPaise;
      shippingPaise += item.shippingPaise || 0;

      // Commission calculation (simplified)
      // In real implementation, would use CommissionService

      // Tax calculation (simplified)
      // taxPaise += ...
    }

    // Get refunds for this vendor in period
    const refunds = await this.db
      .select({ total: sql<number>`sum(${schema.refunds.amountPaise})::int` })
      .from(schema.refunds)
      .where(
        and(
          eq(schema.refunds.vendorId, dto.vendorId),
          gte(schema.refunds.createdAt, dto.periodStart),
          lte(schema.refunds.createdAt, dto.periodEnd),
          eq(schema.refunds.status, 'COMPLETED'),
        ),
      );
    refundPaise = refunds[0]?.total || 0;

    // Calculate commission (simplified - 15% default)
    const commissionPaise = Math.round(grossPaise * 0.15);
    const taxPaise = Math.round(grossPaise * 0.18); // 18% GST

    const netPayablePaise = grossPaise - commissionPaise - taxPaise - refundPaise;

    if (netPayablePaise < 0) {
      throw new BadRequestException({ code: 'NEGATIVE_SETTLEMENT', message: 'Net payable cannot be negative' });
    }

    const batchNumber = generateBatchNumber();
    const now = new Date();

    const [batch] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .insert(schema.settlementBatches)
        .values({
          batchNumber: generateBatchNumber(),
          vendorId: dto.vendorId,
          periodStart: dto.periodStart,
          periodEnd: dto.periodEnd,
          status: 'PENDING',
          grossPaise,
          commissionPaise,
          taxPaise,
          shippingPaise,
          refundPaise,
          adjustmentPaise: dto.adjustmentPaise ?? 0,
          netPayablePaise,
          currency: dto.currency ?? 'INR',
          createdAt: new Date(),
          updatedAt: new Date(),
        })
        .returning();

      // Create settlement lines
      for (const order of vendorOrders) {
        const items = orderItems.filter((oi) => oi.vendorOrderId === order.id);
        for (const item of items) {
          await tx.insert(schema.settlementLines).values({
            batchId: rows[0]!.id,
            vendorOrderId: order.id,
            orderId: order.orderId,
            orderItemId: item.id,
            grossPaise: item.lineSubtotalPaise,
            commissionPaise: Math.round(item.lineSubtotalPaise * 0.15),
            taxPaise: Math.round(item.lineSubtotalPaise * 0.18),
            shippingPaise: item.shippingPaise || 0,
            refundPaise: 0, // Would calculate from refunds
            netPayablePaise: item.lineSubtotalPaise - Math.round(item.lineSubtotalPaise * 0.15) - Math.round(item.lineSubtotalPaise * 0.18),
            status: 'INCLUDED',
          });
        }
      }

      await this.auditService.record(
        {
          actorUserId: actor.userId,
          actorRealm: actor.realm,
          action: 'SETTLEMENT_BATCH_CREATED',
          targetType: 'settlement_batch',
          targetId: rows[0]!.id,
          realm: actor.realm,
          correlationId: ctx.correlationId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: { vendorId: dto.vendorId, periodStart: dto.periodStart, periodEnd: dto.periodEnd },
        },
        tx,
      );

      return rows;
    });

    return batch;
  }

  async processSettlementBatch(
    actor: any,
    dto: { batchId: string; action: string; paymentReference?: string },
    ctx: any,
  ): Promise<any> {
    if (actor.realm !== 'admin' && actor.realm !== 'operations') {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Settlement processing requires admin or operations privileges' });
    }

    const [batch] = await this.db
      .select()
      .from(schema.settlementBatches)
      .where(eq(schema.settlementBatches.id, dto.batchId))
      .limit(1);

    if (!batch.length) {
      throw new NotFoundException({ code: 'SETTLEMENT_BATCH_NOT_FOUND', message: 'Settlement batch not found' });
    }

    const batchData = batch[0];
    const action = dto.action.toUpperCase();

    if (action === 'PROCESS') {
      if (batchData.status !== 'PENDING') {
        throw new ConflictException({ code: 'INVALID_BATCH_STATE', message: `Cannot process batch in state ${batchData.status}` });
      }

      const now = new Date();
      const [updated] = await this.db.transaction(async (tx) => {
        const rows = await tx
          .update(schema.settlementBatches)
          .set({ status: 'PROCESSING', processedBy: actor.userId, processedAt: new Date(), updatedAt: new Date() })
          .where(eq(schema.settlementBatches.id, dto.batchId))
          .returning();

        await this.auditService.record(
          {
            actorUserId: actor.userId,
            actorRealm: actor.realm,
            action: 'SETTLEMENT_BATCH_PROCESSING',
            targetType: 'settlement_batch',
            targetId: dto.batchId,
            realm: actor.realm,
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

    if (action === 'COMPLETE') {
      if (batchData.status !== 'PROCESSING') {
        throw new ConflictException({ code: 'INVALID_BATCH_STATE', message: `Cannot complete batch in state ${batchData.status}` });
      }

      const now = new Date();
      const [updated] = await this.db.transaction(async (tx) => {
        const rows = await tx
          .update(schema.settlementBatches)
          .set({
            status: 'COMPLETED',
            processedAt: new Date(),
            paidAt: new Date(),
            paymentReference: dto.paymentReference ?? null,
            updatedAt: now,
          })
          .where(eq(schema.settlementBatches.id, dto.batchId))
          .returning();

        // Update settlement lines status
        await tx
          .update(schema.settlementLines)
          .set({ status: 'INCLUDED', updatedAt: now })
          .where(eq(schema.settlementLines.batchId, dto.batchId));

        // Create ledger entries for settlement payout
        // Debit Vendor Payable, Credit Bank Account
        await this.ledgerService.createLedgerTransaction(
          { userId: 'system', realm: 'system' as any },
          {
            description: `Settlement payout for batch ${batch[0].batchNumber}`,
            referenceType: 'SETTLEMENT',
            referenceId: dto.batchId,
            currency: 'INR',
            entries: [
              {
                accountId: '2010', // Vendor Payable
                debitPaise: batch[0].netPayablePaise,
                creditPaise: 0,
                description: `Settlement payout for batch ${batch[0].batchNumber}`,
              },
              {
                accountId: '1010', // Bank Account
                debitPaise: 0,
                creditPaise: batch[0].netPayablePaise,
                description: `Settlement payout for batch ${batch[0].batchNumber}`,
              },
            ],
          },
          { correlationId: ctx.correlationId, ipAddress: ctx.ipAddress, userAgent: ctx.userAgent },
        );

        // Update vendor payable balance
        await tx
          .update(schema.vendors)
          .set({
            // In real implementation, would track vendor payable balance
            updatedAt: new Date(),
          })
          .where(eq(schema.vendors.id, batch[0].vendorId));

        await this.auditService.record(
          {
            actorUserId: actor.userId,
            actorRealm: actor.realm,
            action: 'SETTLEMENT_BATCH_COMPLETED',
            targetType: 'settlement_batch',
            targetId: dto.batchId,
            realm: actor.realm,
            correlationId: ctx.correlationId,
            ipAddress: ctx.ipAddress,
            userAgent: ctx.userAgent,
            metadata: { netPayablePaise: batchData.netPayablePaise },
          },
          tx,
        );

        // Emit outbox event
        await tx.insert(schema.outboxEvents).values({
          aggregateType: 'settlement_batch',
          aggregateId: dto.batchId,
          eventType: 'SETTLEMENT_COMPLETED',
          correlationId: ctx.correlationId ?? null,
          payload: { batchId: dto.batchId, netPayablePaise: batchData.netPayablePaise },
          status: 'PENDING',
          attempts: 0,
          availableAt: new Date(),
        });

        return rows;
      });

      return updated;
    }

    if (action === 'REVERSE') {
      // Similar to COMPLETE but reverses the entries
      // Implementation similar to COMPLETE but with reversed ledger entries
      throw new BadRequestException({ code: 'NOT_IMPLEMENTED', message: 'Reverse not yet implemented' });
    }

    throw new BadRequestException({ code: 'INVALID_ACTION', message: `Unknown action: ${dto.action}` });
  }

  async listSettlementBatches(vendorId?: string, status?: string) {
    const conditions = [];
    if (vendorId) conditions.push(eq(schema.settlementBatches.vendorId, vendorId));
    if (status) conditions.push(eq(schema.settlementBatches.status, status));

    const rows = await this.db
      .select()
      .from(schema.settlementBatches)
      .where(conditions.length ? 1 : 0) // Simplified
      .orderBy(desc(schema.settlementBatches.periodStart));
    return { items: rows };
  }

  async getSettlementBatch(id: string): Promise<any> {
    const [batch] = await this.db
      .select()
      .from(schema.settlementBatches)
      .where(eq(schema.settlementBatches.id, id))
      .limit(1);
    if (!batch.length) {
      throw new NotFoundException({ code: 'SETTLEMENT_BATCH_NOT_FOUND', message: 'Settlement batch not found' });
    }

    const lines = await this.db
      .select()
      .from(schema.settlementLines)
      .where(eq(schema.settlementLines.batchId, id));

    return { ...batch[0], lines };
  }

  private generateBatchNumber(): string {
    const now = new Date();
    const year = now.getFullYear();
    const random = Math.random().toString(36).slice(2, 8).toUpperCase();
    return `SET-${now.getFullYear()}-${random}`;
  }
}