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
  CreatePaymentGatewayDto,
  UpdatePaymentGatewayDto,
} from '@philpzo/contracts';
import { schema, type PhilpzoDatabase } from '@philpzo/database';
import { eq } from 'drizzle-orm';
import { DRIZZLE_DB } from '../../infra/database.module';
import { AuditService } from '../audit/audit.service';
import type { PaymentsLedgerPrincipal } from './payments-ledger.types';
import type { PaymentsLedgerRequestMeta } from './payments-ledger.types';

@Injectable()
export class PaymentGatewayService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: PhilpzoDatabase,
    @Inject(AuditService) private readonly auditService: AuditService,
  ) {}

  async createGateway(
    actor: PaymentsLedgerPrincipal,
    dto: CreatePaymentGatewayDto,
    ctx: { correlationId?: string; ipAddress?: string; userAgent?: string },
  ): Promise<any> {
    if (actor.realm !== 'admin') {
      throw new ForbiddenException({
        code: 'ADMIN_REQUIRED',
        message: 'Payment gateway management requires admin privileges',
      });
    }

    try {
      const [created] = await this.db.transaction(async (tx) => {
        const rows = await tx
          .insert(schema.paymentGateways)
          .values({
            name: dto.name,
            displayName: dto.displayName,
            config: dto.config,
            isActive: dto.isActive ?? true,
            isSandbox: dto.isSandbox ?? false,
            supportedMethods: dto.supportedMethods ?? [],
            supportedCurrencies: dto.supportedCurrencies ?? ['INR'],
          })
          .returning();

        await this.auditService.record(
          {
            actorUserId: actor.userId,
            actorRealm: actor.realm,
            action: 'PAYMENT_GATEWAY_CREATED',
            targetType: 'payment_gateway',
            targetId: rows[0]?.id ?? null,
            realm: actor.realm,
            correlationId: ctx.correlationId,
            ipAddress: ctx.ipAddress,
            userAgent: ctx.userAgent,
            metadata: { name: dto.name, isSandbox: dto.isSandbox },
          },
          tx,
        );

        return rows;
      });
      return created;
    } catch (err) {
      if (this.isUniqueViolation(err)) {
        throw new ConflictException({
          code: 'GATEWAY_NAME_EXISTS',
          message: 'Payment gateway name already exists',
        });
      }
      throw err;
    }
  }

  async updateGateway(
    actor: PaymentsLedgerPrincipal,
    id: string,
    dto: UpdatePaymentGatewayDto,
    ctx: { correlationId?: string; ipAddress?: string; userAgent?: string },
  ): Promise<any> {
    if (actor.realm !== 'admin') {
      throw new ForbiddenException({
        code: 'ADMIN_REQUIRED',
        message: 'Payment gateway management requires admin privileges',
      });
    }

    const [existing] = await this.db
      .select()
      .from(schema.paymentGateways)
      .where(eq(schema.paymentGateways.id, id))
      .limit(1);

    if (!existing) {
      throw new NotFoundException({ code: 'GATEWAY_NOT_FOUND', message: 'Payment gateway not found' });
    }

    const [updated] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .update(schema.paymentGateways)
        .set({
          ...(dto.displayName !== undefined ? { displayName: dto.displayName } : {}),
          ...(dto.config !== undefined ? { config: dto.config } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
          ...(dto.isSandbox !== undefined ? { isSandbox: dto.isSandbox } : {}),
          ...(dto.supportedMethods !== undefined ? { supportedMethods: dto.supportedMethods } : {}),
          ...(dto.supportedCurrencies !== undefined ? { supportedCurrencies: dto.supportedCurrencies } : {}),
          updatedAt: new Date(),
        })
        .where(eq(schema.paymentGateways.id, id))
        .returning();

      await this.auditService.record(
        {
          actorUserId: actor.userId,
          actorRealm: actor.realm,
          action: 'PAYMENT_GATEWAY_UPDATED',
          targetType: 'payment_gateway',
          targetId: id,
          realm: actor.realm,
          correlationId: ctx.correlationId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: { fieldsUpdated: Object.keys(dto) },
        },
        tx,
      );

      return rows;
    });

    return updated;
  }

  async listGateways(): Promise<any> {
    const rows = await this.db
      .select()
      .from(schema.paymentGateways)
      .orderBy(schema.paymentGateways.name);
    return { items: rows };
  }

  async getGateway(id: string): Promise<any> {
    const [gateway] = await this.db
      .select()
      .from(schema.paymentGateways)
      .where(eq(schema.paymentGateways.id, id))
      .limit(1);

    if (!gateway) {
      throw new NotFoundException({ code: 'GATEWAY_NOT_FOUND', message: 'Payment gateway not found' });
    }
    return gateway;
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