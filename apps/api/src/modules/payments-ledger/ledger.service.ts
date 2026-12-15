import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type {
  CreateLedgerAccountDto,
  CreateLedgerTransactionDto,
  CreateLedgerEntryDto,
} from '@philpzo/contracts';
import { schema, type PhilpzoDatabase } from '@philpzo/database';
import { and, desc, eq, sql, inArray, lte } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { DRIZZLE_DB } from '../../infra/database.module';
import { AuditService } from '../audit/audit.service';
import type { PaymentsLedgerPrincipal } from './payments-ledger.types';
import type { PaymentsLedgerRequestMeta } from './payments-ledger.types';

function generateTransactionNumber(): string {
  const now = new Date();
  const year = now.getFullYear();
  const random = randomUUID().slice(0, 6).toUpperCase();
  return `LT-${year}-${random}`;
}

@Injectable()
export class LedgerService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: any,
    @Inject(AuditService) private readonly auditService: any,
  ) {}

  async createLedgerAccount(
    actor: PaymentsLedgerPrincipal,
    dto: CreateLedgerAccountDto,
    ctx: { correlationId?: string; ipAddress?: string; userAgent?: string },
  ): Promise<any> {
    if (actor.realm !== 'admin') {
      throw new ForbiddenException({ code: 'ADMIN_REQUIRED', message: 'Ledger account management requires admin privileges' });
    }

    if (!/^\d{4}$/.test(dto.code)) {
      throw new BadRequestException({ code: 'INVALID_ACCOUNT_CODE', message: 'Account code must be 4 digits' });
    }

    try {
      const [created] = await this.db.transaction(async (tx) => {
        const rows = await tx
          .insert(schema.ledgerAccounts)
          .values({
            code: dto.code,
            name: dto.name,
            type: dto.type,
            parentId: dto.parentId ?? null,
            currency: dto.currency ?? 'INR',
            isActive: dto.isActive ?? true,
            description: dto.description ?? null,
          })
          .returning();

        await this.auditService.record(
          {
            actorUserId: actor.userId,
            actorRealm: actor.realm,
            action: 'LEDGER_ACCOUNT_CREATED',
            targetType: 'ledger_account',
            targetId: rows[0]?.id ?? null,
            realm: actor.realm,
            correlationId: ctx.correlationId,
            ipAddress: ctx.ipAddress,
            userAgent: ctx.userAgent,
            metadata: { code: dto.code, type: dto.type },
          },
          tx,
        );

        return rows;
      });
      return created;
    } catch (err) {
      if (this.isUniqueViolation(err)) {
        throw new ConflictException({ code: 'ACCOUNT_CODE_EXISTS', message: 'Account code already exists' });
      }
      throw err;
    }
  }

  async listLedgerAccounts(type?: string): Promise<any> {
    const conditions = type ? [eq(schema.ledgerAccounts.type, type)] : [];
    const rows = await this.db
      .select()
      .from(schema.ledgerAccounts)
      .where(conditions.length ? conditions[0] : undefined)
      .orderBy(schema.ledgerAccounts.code);
    return { items: rows };
  }

  async getLedgerAccount(id: string): Promise<any> {
    const [account] = await this.db
      .select()
      .from(schema.ledgerAccounts)
      .where(eq(schema.ledgerAccounts.id, id))
      .limit(1);
    if (!account) {
      throw new NotFoundException({ code: 'ACCOUNT_NOT_FOUND', message: 'Ledger account not found' });
    }
    return account;
  }

  async createLedgerTransaction(
    actor: PaymentsLedgerPrincipal,
    dto: CreateLedgerTransactionDto,
    ctx: { correlationId?: string; ipAddress?: string; userAgent?: string },
  ): Promise<any> {
    // Validate balanced transaction
    const totalDebit = dto.entries.reduce((sum, e) => sum + e.debitPaise, 0);
    const totalCredit = dto.entries.reduce((sum, e) => sum + e.creditPaise, 0);

    if (totalDebit !== totalCredit) {
      throw new UnprocessableEntityException({
        code: 'UNBALANCED_TRANSACTION',
        message: `Debits (${totalDebit}) must equal credits (${totalCredit})`,
      });
    }

    if (totalDebit === 0) {
      throw new BadRequestException({ code: 'ZERO_TRANSACTION', message: 'Transaction amount must be greater than zero' });
    }

    // Verify all accounts exist and are active
    const accountIds = dto.entries.map((e) => e.accountId);
    const accounts = await this.db
      .select()
      .from(schema.ledgerAccounts)
      .where(inArray(schema.ledgerAccounts.id, accountIds));

    if (accounts.length !== accountIds.length) {
      throw new NotFoundException({ code: 'ACCOUNT_NOT_FOUND', message: 'One or more accounts not found' });
    }

    if (accounts.some((a) => !a.isActive)) {
      throw new BadRequestException({ code: 'ACCOUNT_INACTIVE', message: 'One or more accounts are inactive' });
    }

    const transactionNumber = this.generateTransactionNumber();
    const now = new Date();

    const [transaction] = await this.db.transaction(async (tx) => {
      const [txRow] = await tx
        .insert(schema.ledgerTransactions)
        .values({
          transactionNumber,
          description: dto.description,
          referenceType: dto.referenceType ?? null,
          referenceId: dto.referenceId ?? null,
          currency: dto.currency ?? 'INR',
          totalDebitPaise: totalDebit,
          totalCreditPaise: totalCredit,
          status: 'POSTED',
          postedAt: now,
          createdBy: actor.userId,
          createdAt: now,
        })
        .returning();

      // Create ledger entries
      await tx.insert(schema.ledgerEntries).values(
        dto.entries.map((entry) => ({
          transactionId: txRow.id,
          accountId: entry.accountId,
          debitPaise: entry.debitPaise,
          creditPaise: entry.creditPaise,
          description: entry.description ?? null,
          createdAt: now,
        }))
      );

      await this.auditService.record(
        {
          actorUserId: actor.userId,
          actorRealm: actor.realm,
          action: 'LEDGER_TRANSACTION_POSTED',
          targetType: 'ledger_transaction',
          targetId: txRow.id,
          realm: actor.realm,
          correlationId: ctx.correlationId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: { transactionNumber, totalDebitPaise: totalDebit },
        },
        tx,
      );

      return txRow;
    });

    return transaction;
  }

  async listLedgerTransactions(query: { accountId?: string; referenceType?: string; referenceId?: string; page: number; limit: number }): Promise<any> {
    const conditions = [];
    if (query.referenceType) conditions.push(eq(schema.ledgerTransactions.referenceType, query.referenceType));
    if (query.referenceId) conditions.push(eq(schema.ledgerTransactions.referenceId, query.referenceId));

    const offset = (query.page - 1) * query.limit;
    const rows = await this.db
      .select()
      .from(schema.ledgerTransactions)
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(schema.ledgerTransactions.postedAt))
      .limit(query.limit)
      .offset(offset);

    return { items: rows, pagination: { page: query.page, limit: query.limit, total: 0, totalPages: 0 } };
  }

  async getLedgerTransaction(id: string): Promise<any> {
    const [tx] = await this.db
      .select()
      .from(schema.ledgerTransactions)
      .where(eq(schema.ledgerTransactions.id, id))
      .limit(1);
    if (!tx) {
      throw new NotFoundException({ code: 'TRANSACTION_NOT_FOUND', message: 'Ledger transaction not found' });
    }

    const entries = await this.db
      .select()
      .from(schema.ledgerEntries)
      .where(eq(schema.ledgerEntries.transactionId, id))
      .orderBy(schema.ledgerEntries.createdAt);

    return { ...tx, entries };
  }

  async getAccountBalance(accountId: string, asOf?: Date): Promise<{ debit: number; credit: number; balance: number }> {
    const [debitResult] = await this.db
      .select({ total: sql<number>`sum(${schema.ledgerEntries.debitPaise})::int` })
      .from(schema.ledgerEntries)
      .where(and(eq(schema.ledgerEntries.accountId, accountId), lte(schema.ledgerEntries.createdAt, asOf ?? new Date())));

    const [creditResult] = await this.db
      .select({ total: sql<number>`sum(${schema.ledgerEntries.creditPaise})::int` })
      .from(schema.ledgerEntries)
      .where(and(eq(schema.ledgerEntries.accountId, accountId), lte(schema.ledgerEntries.createdAt, asOf ?? new Date())));

    const debit = debitResult?.total || 0;
    const credit = creditResult?.total || 0;

    return { debit, credit, balance: debit - credit };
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