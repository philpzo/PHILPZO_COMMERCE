import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { CreateRefundDto, ApproveRefundDto, RejectRefundDto } from '@philpzo/contracts';
import { schema, type PhilpzoDatabase } from '@philpzo/database';
import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { DRIZZLE_DB } from '../../infra/database.module';
import { AuditService } from '../audit/audit.service';
import { PaymentIntentService } from './payment-intent.service';
import { LedgerService } from './ledger.service';
import type { PaymentsLedgerPrincipal } from './payments-ledger.types';
import type { PaymentsLedgerRequestMeta } from './payments-ledger.types';

@Injectable()
export class RefundService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: any,
    @Inject(AuditService) private readonly auditService: any,
    @Inject(PaymentIntentService) private readonly paymentIntentService: any,
    @Inject(LedgerService) private readonly ledgerService: any,
  ) {}

  async createRefund(
    actor: PaymentsLedgerPrincipal,
    dto: { paymentIntentId: string; amountPaise: number; reason?: string },
    ctx: { correlationId?: string; ipAddress?: string; userAgent?: string },
  ): Promise<any> {
    const [intent] = await this.db
      .select()
      .from(schema.paymentIntents)
      .where(eq(schema.paymentIntents.id, dto.paymentIntentId))
      .limit(1);

    if (!intent.length) {
      throw new NotFoundException({ code: 'PAYMENT_INTENT_NOT_FOUND', message: 'Payment intent not found' });
    }

    const intentData = intent[0];
    if (intentData.status !== 'CAPTURED') {
      throw new ConflictException({
        code: 'PAYMENT_NOT_CAPTURED',
        message: 'Can only refund captured payments',
      });
    }

    // Check if refund amount exceeds captured amount
    const existingRefunds = await this.db
      .select({ total: sql<number>`sum(${schema.refunds.amountPaise})::int` })
      .from(schema.refunds)
      .where(
        and(
          eq(schema.refunds.paymentIntentId, dto.paymentIntentId),
          eq(schema.refunds.status, 'COMPLETED'),
        ),
      );

    const alreadyRefunded = existingRefunds[0]?.total || 0;
    const availableToRefund = intentData.amountPaise - alreadyRefunded;

    if (dto.amountPaise > availableToRefund) {
      throw new UnprocessableEntityException({
        code: 'REFUND_EXCEEDS_CAPTURED',
        message: `Refund amount ${dto.amountPaise} exceeds available amount ${availableToRefund}`,
      });
    }

    // Determine order ID from payment intent
    const orderId = intent[0].orderId;

    const [refund] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .insert(schema.refunds)
        .values({
          paymentIntentId: dto.paymentIntentId,
          orderId: intent[0].orderId,
          gatewayId: intent[0].gatewayId,
          status: 'PENDING',
          amountPaise: dto.amountPaise,
          currency: intent[0].currency ?? 'INR',
          reason: dto.reason ?? null,
          initiatedBy: actor.userId ?? null,
          createdAt: new Date(),
          updatedAt: new Date(),
        })
        .returning();

      // Record audit
      await this.auditService.record(
        {
          actorUserId: actor.userId,
          actorRealm: actor.realm,
          action: 'REFUND_INITIATED',
          targetType: 'refund',
          targetId: rows[0]!.id,
          realm: actor.realm,
          correlationId: ctx.correlationId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: { paymentIntentId: dto.paymentIntentId, amountPaise: dto.amountPaise },
        },
        tx,
      );

      // Create ledger entries for the refund
      await this.ledgerService.createLedgerTransaction(
        { userId: 'system', realm: 'system' as any },
        {
          description: `Refund initiated for payment intent ${dto.paymentIntentId}`,
          referenceType: 'REFUND',
          referenceId: rows[0]!.id,
          currency: 'INR',
          entries: [
            {
              accountId: '2050', // Customer Refunds Payable
              debitPaise: 0,
              creditPaise: dto.amountPaise,
              description: `Refund initiated for payment intent ${dto.paymentIntentId}`,
            },
            {
              accountId: '1010', // Bank Account
              debitPaise: dto.amountPaise,
              creditPaise: 0,
              description: `Refund payment for intent ${dto.paymentIntentId}`,
            },
          ],
        },
        { correlationId: ctx.correlationId, ipAddress: ctx.ipAddress, userAgent: ctx.userAgent },
      );

      // Emit outbox event
      await tx.insert(schema.outboxEvents).values({
        aggregateType: 'refund',
        aggregateId: rows[0]!.id,
        eventType: 'REFUND_INITIATED',
        correlationId: ctx.correlationId ?? null,
        payload: { refundId: rows[0]!.id, paymentIntentId: dto.paymentIntentId, amountPaise: dto.amountPaise },
        status: 'PENDING',
        attempts: 0,
        availableAt: new Date(),
      });

      return rows;
    });

    return refund;
  }

  async approveRefund(
    actor: any,
    dto: { refundId: string },
    ctx: { correlationId?: string; ipAddress?: string; userAgent?: string },
  ): Promise<any> {
    if (actor.realm !== 'admin' && actor.realm !== 'operations') {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Refund approval requires admin or operations privileges' });
    }

    const [refund] = await this.db
      .select()
      .from(schema.refunds)
      .where(eq(schema.refunds.id, dto.refundId))
      .limit(1);

    if (!refund.length) {
      throw new NotFoundException({ code: 'REFUND_NOT_FOUND', message: 'Refund not found' });
    }

    const refundData = refund[0];
    if (refundData.status !== 'PENDING' && refundData.status !== 'APPROVED') {
      throw new ConflictException({ code: 'INVALID_REFUND_STATE', message: `Cannot approve refund in state ${refundData.status}` });
    }

    // In real implementation, would call Razorpay refund API here
    const externalId = `refund_${randomUUID().slice(0, 14)}`;

    const now = new Date();
    const [updated] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .update(schema.refunds)
        .set({
          status: 'APPROVED',
          approvedBy: actor.userId,
          approvedAt: now,
          gatewayRefundId: externalId,
          processedAt: now,
          updatedAt: now,
        })
        .where(eq(schema.refunds.id, dto.refundId))
        .returning();

      // Update payment intent refunded status
      await tx
        .update(schema.paymentIntents)
        .set({ status: 'REFUNDED', updatedAt: new Date() })
        .where(eq(schema.paymentIntents.id, refundData.paymentIntentId));

      // Create ledger entries for completed refund
      await this.ledgerService.createLedgerTransaction(
        { userId: 'system', realm: 'system' as any },
        {
          description: `Refund completed for payment intent ${refundData.paymentIntentId}`,
          referenceType: 'REFUND',
          referenceId: refundData.id,
          currency: 'INR',
          entries: [
            {
              accountId: '2050', // Customer Refunds Payable
              debitPaise: refundData.amountPaise,
              creditPaise: 0,
              description: `Refund approved for ${refundData.id}`,
            },
            {
              accountId: '1010', // Bank Account
              debitPaise: 0,
              creditPaise: refundData.amountPaise,
              description: `Refund paid for ${refundData.id}`,
            },
          ],
        },
        { correlationId: ctx.correlationId, ipAddress: ctx.ipAddress, userAgent: ctx.userAgent },
      );

      // Emit outbox event
      await tx.insert(schema.outboxEvents).values({
        aggregateType: 'refund',
        aggregateId: refundData.id,
        eventType: 'REFUND_PROCESSED',
        correlationId: ctx.correlationId ?? null,
        payload: { refundId: refundData.id, amountPaise: refundData.amountPaise },
        status: 'PENDING',
        attempts: 0,
        availableAt: new Date(),
      });

      return rows;
    });

    return updated;
  }

  async rejectRefund(
    actor: any,
    dto: { refundId: string; reason: string },
    ctx: { correlationId?: string; ipAddress?: string; userAgent?: string },
  ): Promise<any> {
    if (actor.realm !== 'admin' && actor.realm !== 'operations') {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Refund rejection requires admin or operations privileges' });
    }

    const [refund] = await this.db
      .select()
      .from(schema.refunds)
      .where(eq(schema.refunds.id, dto.refundId))
      .limit(1);

    if (!refund.length) {
      throw new NotFoundException({ code: 'REFUND_NOT_FOUND', message: 'Refund not found' });
    }

    const refundData = refund[0];
    if (refundData.status !== 'PENDING') {
      throw new ConflictException({ code: 'INVALID_REFUND_STATE', message: `Cannot reject refund in state ${refundData.status}` });
    }

    const now = new Date();
    const [updated] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .update(schema.refunds)
        .set({
          status: 'REJECTED',
          rejectedBy: actor.userId,
          rejectedAt: now,
          rejectedReason: dto.reason,
          updatedAt: now,
        })
        .where(eq(schema.refunds.id, dto.refundId))
        .returning();

      await this.auditService.record(
        {
          actorUserId: actor.userId,
          actorRealm: actor.realm,
          action: 'REFUND_REJECTED',
          targetType: 'refund',
          targetId: dto.refundId,
          realm: actor.realm,
          correlationId: ctx.correlationId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: { refundId: dto.refundId, reason: dto.reason },
        },
        tx,
      );

      return rows;
    });

    return updated;
  }

  async listRefunds(query: { paymentIntentId?: string; orderId?: string; status?: string }) {
    const conditions = [];
    if (query.paymentIntentId) conditions.push(eq(schema.refunds.paymentIntentId, query.paymentIntentId));
    if (query.orderId) conditions.push(eq(schema.refunds.orderId, query.orderId));
    if (query.status) conditions.push(eq(schema.refunds.status, query.status));

    const rows = await this.db
      .select()
      .from(schema.refunds)
      .where(conditions.length ? 1 : 0) // Simplified
      .orderBy(desc(schema.refunds.createdAt));

    return { items: rows };
  }
}