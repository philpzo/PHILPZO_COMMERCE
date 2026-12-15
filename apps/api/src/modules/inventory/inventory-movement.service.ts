import {
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { AdjustStockDto, InventoryQueryDto, MovementType } from '@philpzo/contracts';
import { schema, type PhilpzoDatabase } from '@philpzo/database';
import { and, desc, eq, gte, inArray, isNull, lte, sql } from 'drizzle-orm';
import { DRIZZLE_DB } from '../../infra/database.module';
import { AuditService } from '../audit/audit.service';
import type { AuthenticatedInventoryPrincipal } from './inventory.types';
import type { InventoryRequestMeta } from './inventory.types';

@Injectable()
export class InventoryMovementService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: PhilpzoDatabase,
    @Inject(AuditService) private readonly auditService: AuditService,
  ) {}

  async adjustStock(
    actor: AuthenticatedInventoryPrincipal,
    dto: AdjustStockDto,
    ctx: InventoryRequestMeta,
  ) {
    const now = new Date();

    // Find the balance with row lock
    const [balance] = await this.db
      .select()
      .from(schema.inventoryBalances)
      .where(
        and(
          eq(schema.inventoryBalances.locationId, dto.locationId),
          eq(schema.inventoryBalances.locationType, dto.locationType),
          eq(schema.inventoryBalances.productVariantId, dto.variantId),
        )
      )
      .for('update')
      .limit(1);

    if (!balance) {
      throw new NotFoundException({
        code: 'BALANCE_NOT_FOUND',
        message: 'Inventory balance not found for this variant at this location',
      });
    }

    // Validate movement
    const newOnHand = balance.onHand + dto.quantity;
    const newReserved = balance.reserved;

    if (newOnHand < 0) {
      throw new UnprocessableEntityException({
        code: 'NEGATIVE_INVENTORY',
        message: `Movement would result in negative on-hand quantity: ${newOnHand}`,
      });
    }

    if (newReserved > newOnHand) {
      throw new UnprocessableEntityException({
        code: 'RESERVED_EXCEEDS_ON_HAND',
        message: 'Reserved quantity cannot exceed on-hand quantity',
      });
    }

    // Validate movement type
    const validMovementTypes: MovementType[] = [
      'RECEIVING', 'PUT_AWAY', 'PICK', 'PACK',
      'TRANSFER_OUT', 'TRANSFER_IN', 'ADJUSTMENT',
      'DAMAGE', 'RETURN', 'CYCLE_COUNT'
    ];
    if (!validMovementTypes.includes(dto.movementType)) {
      throw new UnprocessableEntityException({
        code: 'INVALID_MOVEMENT_TYPE',
        message: `Invalid movement type: ${dto.movementType}`,
      });
    }

    const [updated] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .update(schema.inventoryBalances)
        .set({
          onHand: newOnHand,
          reserved: newReserved,
          lastMovementAt: now,
          updatedAt: now,
          ...(dto.movementType === 'DAMAGE' ? { damaged: balance.damaged + Math.abs(Math.min(0, dto.quantity)) } : {}),
          ...(dto.movementType === 'RETURN' ? { damaged: Math.max(0, balance.damaged - Math.abs(dto.quantity)) } : {}),
        })
        .where(eq(schema.inventoryBalances.id, balance.id))
        .returning();

      // Record movement
      await tx.insert(schema.inventoryMovements).values({
        inventoryBalanceId: balance.id,
        movementType: dto.movementType,
        quantity: dto.quantity,
        referenceType: dto.referenceType ?? null,
        referenceId: dto.referenceId ?? null,
        batchNumber: dto.batchNumber ?? null,
        expiryDate: dto.expiryDate ?? null,
        reason: dto.reason ?? null,
        performedBy: null, // TODO: get from actor
        createdAt: now,
      });

      // Outbox event
      await tx.insert(schema.outboxEvents).values({
        aggregateType: 'inventory_balance',
        aggregateId: balance.id,
        eventType: 'INVENTORY_ADJUSTED',
        correlationId: ctx.correlationId ?? null,
        payload: {
          balanceId: balance.id,
          movementType: dto.movementType,
          quantity: dto.quantity,
          referenceType: dto.referenceType,
          referenceId: dto.referenceId,
        },
        status: 'PENDING',
        attempts: 0,
        availableAt: new Date(),
      });

      return rows;
    });

    return updated;
  }

  async getMovements(balanceId: string, limit = 50, offset = 0) {
    const [balance] = await this.db
      .select()
      .from(schema.inventoryBalances)
      .where(eq(schema.inventoryBalances.id, balanceId))
      .limit(1);

    if (!balance) {
      throw new NotFoundException({ code: 'BALANCE_NOT_FOUND', message: 'Inventory balance not found' });
    }

    const rows = await this.db
      .select()
      .from(schema.inventoryMovements)
      .where(eq(schema.inventoryMovements.inventoryBalanceId, balanceId))
      .orderBy(desc(schema.inventoryMovements.createdAt))
      .limit(limit)
      .offset(offset);

    return { items: rows, total: rows.length }; // For simplicity, could add count query
  }
}