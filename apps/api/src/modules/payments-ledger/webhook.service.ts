import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { schema, type PhilpzoDatabase } from '@philpzo/database';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { createHmac } from 'node:crypto';
import { DRIZZLE_DB } from '../../infra/database.module';
import { AuditService } from '../audit/audit.service';
import { PaymentIntentService } from './payment-intent.service';
import { RefundService } from './refund.service';
import { SettlementService } from './settlement.service';
import type { PaymentsLedgerPrincipal } from './payments-ledger.types';
import type { PaymentsLedgerRequestMeta } from './payments-ledger.types';

const WEBHOOK_SECRET = process.env.RAZORPAY_WEBHOOK_SECRET ?? 'test_secret';

@Injectable()
export class WebhookService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: any,
    @Inject(AuditService) private readonly auditService: any,
    @Inject(PaymentIntentService) private readonly paymentIntentService: any,
    @Inject(RefundService) private readonly refundService: any,
    @Inject(SettlementService) private readonly settlementService: any,
  ) {}

  async processWebhook(
    gatewayId: string,
    payload: any,
    headers: Record<string, string>,
    ctx: { correlationId?: string; ipAddress?: string; userAgent?: string },
  ): Promise<{ processed: boolean }> {
    const signature = headers['x-razorpay-signature'] || headers['X-Razorpay-Signature'];
    if (!signature) {
      throw new BadRequestException({ code: 'MISSING_SIGNATURE', message: 'Webhook signature missing' });
    }

    const rawBody = JSON.stringify(payload);
    const expectedSignature = createHmac('sha256', WEBHOOK_SECRET).update(rawBody).digest('hex');

    if (signature !== expectedSignature) {
      throw new BadRequestException({ code: 'INVALID_SIGNATURE', message: 'Invalid webhook signature' });
    }

    const providerEventId = payload.event_id || payload.id;
    const eventType = payload.event;

    // Check for duplicate
    const [existing] = await this.db
      .select()
      .from(schema.webhookInbox)
      .where(
        and(
          eq(schema.webhookInbox.gatewayId, 'razorpay-gateway-id-placeholder'),
          eq(schema.webhookInbox.providerEventId, providerEventId),
        )
      )
      .limit(1);

    if (existing) {
      if (existing.processingStatus === 'PROCESSED') {
        return { processed: true, duplicate: true };
      }
      if (existing.processingStatus === 'PROCESSING') {
        throw new ConflictException({ code: 'WEBHOOK_PROCESSING', message: 'Webhook already being processed' });
      }
    }

    // Store webhook
    const [webhook] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .insert(schema.webhookInbox)
        .values({
          gatewayId: 'razorpay-gateway-id-placeholder',
          eventType: this.mapEventType(eventType),
          providerEventId,
          payload,
          headers,
          signature,
          verified: true,
          verifiedAt: new Date(),
          processingStatus: 'PROCESSING',
          receivedAt: new Date(),
        })
        .returning();

      return rows;
    });

    // Process based on event type
    try {
      await this.processEvent(webhook[0], payload, ctx);

      await this.db
        .update(schema.webhookInbox)
        .set({ processingStatus: 'PROCESSED', processedAt: new Date() })
        .where(eq(schema.webhookInbox.id, webhook[0].id));

      return { processed: true };
    } catch (err) {
      await this.db
        .update(schema.webhookInbox)
        .set({
          processingStatus: 'FAILED',
          errorMessage: err instanceof Error ? err.message : 'Unknown error',
          retryCount: { increment: 1 },
        })
        .where(eq(schema.webhookInbox.id, webhook[0].id));

      throw err;
    }
  }

  private mapEventType(razorpayEvent: string): string {
    const map: Record<string, string> = {
      'payment.authorized': 'PAYMENT_AUTHORIZED',
      'payment.captured': 'PAYMENT_CAPTURED',
      'payment.failed': 'PAYMENT_FAILED',
      'refund.processed': 'REFUND_PROCESSED',
      'refund.failed': 'REFUND_FAILED',
      'settlement.completed': 'SETTLEMENT_COMPLETED',
      'settlement.failed': 'SETTLEMENT_FAILED',
    };
    return map[razorpayEvent] || 'UNKNOWN';
  }

  private async processEvent(webhook: any, payload: any, ctx: any): Promise<void> {
    const eventType = this.mapEventType(payload.event);

    switch (eventType) {
      case 'PAYMENT_AUTHORIZED':
        await this.handlePaymentAuthorized(payload.payment);
        break;
      case 'PAYMENT_CAPTURED':
        await this.handlePaymentCaptured(payload.payment);
        break;
      case 'PAYMENT_FAILED':
        await this.handlePaymentFailed(payload.payment);
        break;
      case 'REFUND_PROCESSED':
        await this.handleRefundProcessed(payload.refund);
        break;
      case 'REFUND_FAILED':
        await this.handleRefundFailed(payload.refund);
        break;
      case 'SETTLEMENT_COMPLETED':
        await this.handleSettlementCompleted(payload.settlement);
        break;
      case 'SETTLEMENT_FAILED':
        await this.handleSettlementFailed(payload.settlement);
        break;
      default:
        console.warn('Unknown webhook event type:', eventType);
    }
  }

  private async handlePaymentAuthorized(payment: any): Promise<void> {
    // Find payment intent by external ID (Razorpay order_id)
    const [intent] = await this.db
      .select()
      .from(schema.paymentIntents)
      .where(eq(schema.paymentIntents.externalId, payment.order_id))
      .limit(1);

    if (intent) {
      // The payment-intent service handles authorization separately
      // This is just for webhook logging
    }
  }

  private async handlePaymentCaptured(payment: any): Promise<void> {
    // Payment captured - update order payment status, create ledger entries
    // This is handled by the payment-intent service capture method
  }

  private async handlePaymentFailed(payment: any): Promise<void> {
    const [intent] = await this.db
      .select()
      .from(schema.paymentIntents)
      .where(eq(schema.paymentIntents.externalId, payment.order_id))
      .limit(1);

    if (intent) {
      await this.db
        .update(schema.paymentIntents)
        .set({ status: 'FAILED', failedAt: new Date(), failureReason: payment.error_description, updatedAt: new Date() })
        .where(eq(schema.paymentIntents.id, intent.id));

      // Emit outbox event
      // await this.db.insert(schema.outboxEvents).values({...})
    }
  }

  private async handleRefundProcessed(refund: any): Promise<void> {
    // Update refund status
    // Emit outbox event
  }

  private async handleRefundFailed(refund: any): Promise<void> {
    // Update refund status
  }

  private async handleSettlementCompleted(settlement: any): Promise<void> {
    // Update settlement batch status
  }

  private async handleSettlementFailed(settlement: any): Promise<void> {
    // Update settlement batch status
  }
}