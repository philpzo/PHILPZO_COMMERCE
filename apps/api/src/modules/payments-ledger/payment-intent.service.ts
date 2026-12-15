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
  CreatePaymentIntentDto,
  ConfirmPaymentIntentDto,
  CapturePaymentDto,
  RefundPaymentDto,
} from '@philpzo/contracts';
import { schema, type PhilpzoDatabase } from '@philpzo/database';
import { and, desc, eq, gt, isNull } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { DRIZZLE_DB } from '../../infra/database.module';
import { AuditService } from '../audit/audit.service';
import { PaymentGatewayService } from './payment-gateway.service';
import { RefundService } from './refund.service';
import { LedgerService } from './ledger.service';
import type { PaymentsLedgerPrincipal } from './payments-ledger.types';
import type { PaymentsLedgerRequestMeta } from './payments-ledger.types';

@Injectable()
export class PaymentIntentService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: any,
    @Inject(AuditService) private readonly auditService: any,
    @Inject(PaymentGatewayService) private readonly gatewayService: any,
    @Inject(RefundService) private readonly refundService: any,
    @Inject(LedgerService) private readonly ledgerService: any,
  ) {}

  async createPaymentIntent(
    actor: any,
    dto: any,
    ctx: { correlationId?: string; ipAddress?: string; userAgent?: string },
  ): Promise<any> {
    const [order] = await this.db
      .select()
      .from(schema.orders)
      .where(eq(schema.orders.id, dto.orderId))
      .limit(1);

    if (!order.length) {
      throw new NotFoundException({ code: 'ORDER_NOT_FOUND', message: 'Order not found' });
    }

    const orderData = order[0];
    if (orderData.status !== 'PENDING' && orderData.status !== 'CONFIRMED') {
      throw new ConflictException({
        code: 'INVALID_ORDER_STATE',
        message: `Cannot create payment intent for order in state ${orderData.status}`,
      });
    }

    const [gateway] = await this.db
      .select()
      .from(schema.paymentGateways)
      .where(eq(schema.paymentGateways.id, dto.gatewayId))
      .limit(1);

    if (!gateway.length) {
      throw new NotFoundException({ code: 'GATEWAY_NOT_FOUND', message: 'Payment gateway not found' });
    }

    const gatewayData = gateway[0];
    if (!gatewayData.isActive) {
      throw new BadRequestException({ code: 'GATEWAY_INACTIVE', message: 'Payment gateway is inactive' });
    }

    // Check if payment intent already exists for this order
    const [existing] = await this.db
      .select()
      .from(schema.paymentIntents)
      .where(eq(schema.paymentIntents.orderId, dto.orderId))
      .limit(1);

    if (existing) {
      throw new ConflictException({
        code: 'PAYMENT_INTENT_EXISTS',
        message: 'Payment intent already exists for this order',
      });
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + 30 * 60 * 1000); // 30 minutes

    const [created] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .insert(schema.paymentIntents)
        .values({
          orderId: dto.orderId,
          gatewayId: dto.gatewayId,
          status: 'PENDING',
          amountPaise: dto.amountPaise,
          currency: dto.currency ?? 'INR',
          method: dto.method ?? null,
          customerEmail: dto.customerEmail ?? null,
          customerPhone: dto.customerPhone ?? null,
          customerName: dto.customerName ?? null,
          description: dto.description ?? null,
          metadata: dto.metadata ?? null,
          expiresAt: new Date(now.getTime() + 30 * 60 * 1000),
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      await this.auditService.record(
        {
          actorUserId: actor.userId,
          actorRealm: actor.realm,
          action: 'PAYMENT_INTENT_CREATED',
          targetType: 'payment_intent',
          targetId: rows[0]?.id ?? null,
          realm: actor.realm,
          correlationId: ctx.correlationId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: { orderId: dto.orderId, amountPaise: dto.amountPaise },
        },
        tx,
      );

      return rows;
    });

    return created;
  }

  async getPaymentIntent(id: string): Promise<any> {
    const [intent] = await this.db
      .select()
      .from(schema.paymentIntents)
      .where(eq(schema.paymentIntents.id, id))
      .limit(1);

    if (!intent.length) {
      throw new NotFoundException({ code: 'PAYMENT_INTENT_NOT_FOUND', message: 'Payment intent not found' });
    }
    return intent[0];
  }

  async listPaymentIntents(orderId?: string, status?: string) {
    const conditions = [];
    if (orderId) conditions.push(eq(schema.paymentIntents.orderId, orderId));
    if (status) conditions.push(eq(schema.paymentIntents.status, status));

    const rows = await this.db
      .select()
      .from(schema.paymentIntents)
      .where(conditions.length ? conditions.length === 1 ? conditions[0] : (conditions as any) : undefined)
      .orderBy(desc(schema.paymentIntents.createdAt));
    return { items: rows };
  }

  async authorizePayment(
    actor: any,
    dto: { paymentIntentId: string; paymentMethodId?: string },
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
    if (intentData.status !== 'PENDING') {
      throw new ConflictException({
        code: 'INVALID_INTENT_STATE',
        message: `Cannot authorize payment intent in state ${intentData.status}`,
      });
    }

    if (intentData.expiresAt <= new Date()) {
      throw new BadRequestException({ code: 'INTENT_EXPIRED', message: 'Payment intent has expired' });
    }

    // In real implementation, would call Razorpay SDK here
    // For now, simulate authorization
    const externalId = `pay_${randomUUID().slice(0, 14)}`;

    const now = new Date();
    const [updated] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .update(schema.paymentIntents)
        .set({
          status: 'AUTHORIZED',
          externalId,
          authorizedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(schema.paymentIntents.id, dto.paymentIntentId))
        .returning();

      await this.auditService.record(
        {
          actorUserId: actor.userId,
          actorRealm: actor.realm,
          action: 'PAYMENT_AUTHORIZED',
          targetType: 'payment_intent',
          targetId: dto.paymentIntentId,
          realm: actor.realm,
          correlationId: ctx.correlationId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: { externalId, amountPaise: intentData.amountPaise },
        },
        tx,
      );

      // Create payment attempt record
      await tx.insert(schema.paymentAttempts).values({
        paymentIntentId: dto.paymentIntentId,
        gatewayId: intentData.gatewayId,
        externalId,
        status: 'AUTHORIZED',
        amountPaise: intentData.amountPaise,
        method: intentData.method ?? null,
        gatewayResponse: { authorized: true },
        attemptedAt: new Date(),
        completedAt: new Date(),
      });

      // Emit outbox event
      await tx.insert(schema.outboxEvents).values({
        aggregateType: 'payment_intent',
        aggregateId: dto.paymentIntentId,
        eventType: 'PAYMENT_AUTHORIZED',
        correlationId: ctx.correlationId ?? null,
        payload: { paymentIntentId: dto.paymentIntentId, externalId },
        status: 'PENDING',
        attempts: 0,
        availableAt: new Date(),
      });

      return rows;
    });

    return updated;
  }

  async capturePayment(
    actor: any,
    dto: { paymentIntentId: string; amountPaise?: number },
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
    if (intentData.status !== 'AUTHORIZED') {
      throw new ConflictException({
        code: 'INVALID_INTENT_STATE',
        message: `Cannot capture payment intent in state ${intentData.status}`,
      });
    }

    const captureAmount = dto.amountPaise ?? intentData.amountPaise;
    if (captureAmount > intentData.amountPaise) {
      throw new BadRequestException({
        code: 'CAPTURE_AMOUNT_EXCEEDS_AUTHORIZED',
        message: 'Capture amount exceeds authorized amount',
      });
    }

    const now = new Date();
    const externalId = `pay_${randomUUID().slice(0, 14)}`;

    const [updated] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .update(schema.paymentIntents)
        .set({
          status: 'CAPTURED',
          externalId,
          capturedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(schema.paymentIntents.id, dto.paymentIntentId))
        .returning();

      // Record payment attempt
      await tx.insert(schema.paymentAttempts).values({
        paymentIntentId: dto.paymentIntentId,
        gatewayId: intentData.gatewayId,
        externalId,
        status: 'CAPTURED',
        amountPaise: captureAmount,
        method: intentData.method ?? null,
        gatewayResponse: { captured: true },
        attemptedAt: new Date(),
        completedAt: new Date(),
      });

      // Update order payment status
      await tx
        .update(schema.orders)
        .set({ paymentStatus: 'PAID', paidAt: new Date(), updatedAt: new Date() })
        .where(eq(schema.orders.id, intentData.orderId));

      // Create ledger entries for the captured payment
      await this.ledgerService.createLedgerTransaction(
        { userId: 'system', realm: 'system' as any },
        {
          description: `Payment captured for order ${intentData.orderId}`,
          referenceType: 'PAYMENT',
          referenceId: intentData.id,
          currency: 'INR',
          entries: [
            {
              accountId: '1010', // Bank Account
              debitPaise: captureAmount,
              creditPaise: 0,
              description: `Payment received for order ${intentData.orderId}`,
            },
            {
              accountId: '4000', // Revenue - Product Sales
              debitPaise: 0,
              creditPaise: captureAmount,
              description: `Revenue from order ${intentData.orderId}`,
            },
          ],
        },
        { correlationId: ctx.correlationId, ipAddress: ctx.ipAddress, userAgent: ctx.userAgent },
      );

      // Emit outbox event
      await tx.insert(schema.outboxEvents).values({
        aggregateType: 'payment_intent',
        aggregateId: dto.paymentIntentId,
        eventType: 'PAYMENT_CAPTURED',
        correlationId: ctx.correlationId ?? null,
        payload: { paymentIntentId: dto.paymentIntentId, externalId, amountPaise: captureAmount },
        status: 'PENDING',
        attempts: 0,
        availableAt: new Date(),
      });

      return rows;
    });

    return updated;
  }

  async refundPayment(
    actor: any,
    dto: { paymentIntentId: string; amountPaise: number; reason?: string },
    ctx: { correlationId?: string; ipAddress?: string; userAgent?: string },
  ): Promise<any> {
    return this.refundService.createRefund(actor, {
      paymentIntentId: dto.paymentIntentId,
      amountPaise: dto.amountPaise,
      reason: dto.reason,
    }, ctx);
  }

  async listAttempts(paymentIntentId: string) {
    const rows = await this.db
      .select()
      .from(schema.paymentAttempts)
      .where(eq(schema.paymentAttempts.paymentIntentId, paymentIntentId))
      .orderBy(desc(schema.paymentAttempts.attemptedAt));
    return { items: rows };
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