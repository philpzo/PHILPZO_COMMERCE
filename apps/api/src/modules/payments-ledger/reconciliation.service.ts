import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { CreateReconciliationJobDto } from '@philpzo/contracts';
import { schema, type PhilpzoDatabase } from '@philpzo/database';
import { and, desc, eq, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { DRIZZLE_DB } from '../../infra/database.module';
import { AuditService } from '../audit/audit.service';
import { PaymentIntentService } from './payment-intent.service';
import { RefundService } from './refund.service';
import { LedgerService } from './ledger.service';
import { SettlementService } from './settlement.service';
import type { PaymentsLedgerPrincipal } from './payments-ledger.types';
import type { PaymentsLedgerRequestMeta } from './payments-ledger.types';

@Injectable()
export class ReconciliationService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: any,
    @Inject(AuditService) private readonly auditService: any,
    @Inject(PaymentIntentService) private readonly paymentIntentService: any,
    @Inject(RefundService) private readonly refundService: any,
    @Inject(LedgerService) private readonly ledgerService: any,
    @Inject(SettlementService) private readonly settlementService: any,
  ) {}

  async createReconciliationJob(
    actor: any,
    dto: { jobType: string; referenceType?: string; referenceId?: string },
    ctx: { correlationId?: string; ipAddress?: string; userAgent?: string },
  ): Promise<any> {
    if (actor.realm !== 'admin' && actor.realm !== 'operations') {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Reconciliation requires admin or operations privileges' });
    }

    const validJobTypes = ['PAYMENT_ORDER', 'REFUND_ORDER', 'LEDGER_BALANCE', 'SETTLEMENT'];
    if (!validJobTypes.includes(dto.jobType)) {
      throw new BadRequestException({ code: 'INVALID_JOB_TYPE', message: `Invalid job type. Must be one of: ${validJobTypes.join(', ')}` });
    }

    const [job] = await this.db
      .insert(schema.reconciliationJobs)
      .values({
        jobType: dto.jobType,
        referenceType: dto.referenceType ?? null,
        referenceId: dto.referenceId ?? null,
        status: 'PENDING',
        discrepancies: null,
        resolvedCount: 0,
        createdAt: new Date(),
      })
      .returning();

    // Queue the job for async processing
    // In real implementation, would use BullMQ or similar

    return job;
  }

  async runReconciliationJob(jobId: string): Promise<any> {
    const [job] = await this.db
      .select()
      .from(schema.reconciliationJobs)
      .where(eq(schema.reconciliationJobs.id, jobId))
      .limit(1);

    if (!job.length) {
      throw new NotFoundException({ code: 'JOB_NOT_FOUND', message: 'Reconciliation job not found' });
    }

    const jobData = job[0];
    if (jobData.status === 'RUNNING') {
      throw new ConflictException({ code: 'JOB_ALREADY_RUNNING', message: 'Job is already running' });
    }

    if (jobData.status === 'COMPLETED') {
      throw new ConflictException({ code: 'JOB_ALREADY_COMPLETED', message: 'Job already completed' });
    }

    const now = new Date();
    await this.db
      .update(schema.reconciliationJobs)
      .set({ status: 'RUNNING', startedAt: now })
      .where(eq(schema.reconciliationJobs.id, jobId));

    let discrepancies: any = {};
    let resolvedCount = 0;

    try {
      switch (jobData.jobType) {
        case 'PAYMENT_ORDER':
          discrepancies = await this.reconcilePaymentOrders(jobData.referenceId);
          break;
        case 'REFUND_ORDER':
          discrepancies = await this.reconcileRefunds(jobData.referenceId);
          break;
        case 'LEDGER_BALANCE':
          discrepancies = await this.reconcileLedgerBalances();
          break;
        case 'SETTLEMENT':
          discrepancies = await this.reconcileSettlements(jobData.referenceId);
          break;
      }

      // In real implementation, would auto-resolve some discrepancies
      resolvedCount = 0; // Placeholder

      await this.db
        .update(schema.reconciliationJobs)
        .set({
          status: 'COMPLETED',
          discrepancies,
          resolvedCount,
          completedAt: new Date(),
        })
        .where(eq(schema.reconciliationJobs.id, jobId));

    } catch (err) {
      await this.db
        .update(schema.reconciliationJobs)
        .set({
          status: 'FAILED',
          discrepancies: { error: err instanceof Error ? err.message : 'Unknown error' },
          completedAt: new Date(),
        })
        .where(eq(schema.reconciliationJobs.id, jobId));
      throw err;
    }

    return { jobId, discrepancies, resolvedCount };
  }

  private async reconcilePaymentOrders(referenceId?: string): Promise<any> {
    const conditions = referenceId ? [eq(schema.paymentIntents.orderId, referenceId)] : [];

    const intents = await this.db
      .select()
      .from(schema.paymentIntents)
      .where(conditions.length ? conditions[0] : undefined);

    const orders = await this.db
      .select()
      .from(schema.orders)
      .where(conditions.length ? conditions[0] : undefined);

    const discrepancies: any[] = [];

    for (const order of orders) {
      const intent = intents.find((i) => i.orderId === order.id);

      if (!intent) {
        discrepancies.push({
          type: 'MISSING_PAYMENT_INTENT',
          orderId: order.id,
          message: 'Order has no associated payment intent',
        });
        continue;
      }

      if (order.paymentStatus === 'PAID' && intent.status !== 'CAPTURED') {
        discrepancies.push({
          type: 'PAYMENT_STATUS_MISMATCH',
          orderId: order.id,
          intentId: intent.id,
          orderPaymentStatus: order.paymentStatus,
          intentStatus: intent.status,
        });
      }

      if (order.totalPaise !== intent.amountPaise) {
        discrepancies.push({
          type: 'AMOUNT_MISMATCH',
          orderId: order.id,
          intentId: intent.id,
          orderAmount: order.totalPaise,
          intentAmount: intent.amountPaise,
        });
      }
    }

    return { type: 'PAYMENT_ORDER', discrepancies, checked: orders.length };
  }

  private async reconcileRefunds(referenceId?: string): Promise<any> {
    const conditions = referenceId ? [eq(schema.refunds.orderId, referenceId)] : [];

    const refunds = await this.db
      .select()
      .from(schema.refunds)
      .where(conditions.length ? conditions[0] : undefined);

    const discrepancies: any[] = [];

    for (const refund of refunds) {
      if (refund.status === 'COMPLETED' && !refund.gatewayRefundId) {
        discrepancies.push({
          type: 'MISSING_GATEWAY_REFUND_ID',
          refundId: refund.id,
          message: 'Completed refund missing gateway refund ID',
        });
      }

      if (refund.status === 'COMPLETED' && !refund.processedAt) {
        discrepancies.push({
          type: 'MISSING_PROCESSED_AT',
          refundId: refund.id,
          message: 'Completed refund missing processed timestamp',
        });
      }
    }

    return { type: 'REFUND_ORDER', discrepancies, checked: refunds.length };
  }

  private async reconcileLedgerBalances(): Promise<any> {
    const accounts = await this.db
      .select()
      .from(schema.ledgerAccounts)
      .where(eq(schema.ledgerAccounts.isActive, true));

    const discrepancies: any[] = [];

    for (const account of accounts) {
      const balance = await this.ledgerService.getAccountBalance(account.id);

      // In real implementation, would compare with external records
      // For now, just check that balance is not negative for asset/expense accounts
      if ((account.type === 'ASSET' || account.type === 'EXPENSE') && balance.balance < 0) {
        discrepancies.push({
          type: 'NEGATIVE_BALANCE',
          accountId: account.id,
          accountCode: account.code,
          balance: balance.balance,
        });
      }
    }

    return { type: 'LEDGER_BALANCE', discrepancies, checked: accounts.length };
  }

  private async reconcileSettlements(referenceId?: string): Promise<any> {
    const conditions = referenceId ? [eq(schema.settlementBatches.vendorId, referenceId)] : [];

    const batches = await this.db
      .select()
      .from(schema.settlementBatches)
      .where(conditions.length ? conditions[0] : undefined);

    const discrepancies: any[] = [];

    for (const batch of batches) {
      if (batch.status === 'COMPLETED' && !batch.paidAt) {
        discrepancies.push({
          type: 'MISSING_PAID_AT',
          batchId: batch.id,
          message: 'Completed settlement batch missing paid timestamp',
        });
      }

      if (batch.status === 'COMPLETED' && !batch.paymentReference) {
        discrepancies.push({
          type: 'MISSING_PAYMENT_REFERENCE',
          batchId: batch.id,
          message: 'Completed settlement batch missing payment reference',
        });
      }

      // Verify settlement lines sum matches batch totals
      const lines = await this.db
        .select()
        .from(schema.settlementLines)
        .where(eq(schema.settlementLines.batchId, batch.id));

      const sumGross = lines.reduce((sum, l) => sum + l.grossPaise, 0);
      const sumCommission = lines.reduce((sum, l) => sum + l.commissionPaise, 0);
      const sumTax = lines.reduce((sum, l) => sum + l.taxPaise, 0);
      const sumShipping = lines.reduce((sum, l) => sum + l.shippingPaise, 0);
      const sumRefund = lines.reduce((sum, l) => sum + l.refundPaise, 0);
      const sumNet = lines.reduce((sum, l) => sum + l.netPayablePaise, 0);

      if (sumGross !== batch.grossPaise) {
        discrepancies.push({
          type: 'GROSS_MISMATCH',
          batchId: batch.id,
          batchGross: batch.grossPaise,
          linesGross: sumGross,
        });
      }

      if (sumCommission !== batch.commissionPaise) {
        discrepancies.push({
          type: 'COMMISSION_MISMATCH',
          batchId: batch.id,
          batchCommission: batch.commissionPaise,
          linesCommission: sumCommission,
        });
      }

      if (sumNet !== batch.netPayablePaise) {
        discrepancies.push({
          type: 'NET_MISMATCH',
          batchId: batch.id,
          batchNet: batch.netPayablePaise,
          linesNet: sumNet,
        });
      }
    }

    return { type: 'SETTLEMENT', discrepancies, checked: batches.length };
  }

  async listReconciliationJobs(status?: string) {
    const conditions = status ? [eq(schema.reconciliationJobs.status, status)] : [];
    const rows = await this.db
      .select()
      .from(schema.reconciliationJobs)
      .where(conditions.length ? conditions[0] : undefined)
      .orderBy(desc(schema.reconciliationJobs.createdAt));
    return { items: rows };
  }

  async getReconciliationJob(id: string): Promise<any> {
    const [job] = await this.db
      .select()
      .from(schema.reconciliationJobs)
      .where(eq(schema.reconciliationJobs.id, id))
      .limit(1);
    if (!job) {
      throw new NotFoundException({ code: 'JOB_NOT_FOUND', message: 'Reconciliation job not found' });
    }
    return job;
  }
}