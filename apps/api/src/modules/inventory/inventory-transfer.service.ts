import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { ReceiveTransferDto, TransferStockDto, TransferStatus } from '@philpzo/contracts';
import { schema, type PhilpzoDatabase } from '@philpzo/database';
import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { DRIZZLE_DB } from '../../infra/database.module';
import { AuditService } from '../audit/audit.service';
import { InventoryMovementService } from './inventory-movement.service';
import type { AuthenticatedInventoryPrincipal } from './inventory.types';
import type { InventoryRequestMeta } from './inventory.types';

@Injectable()
export class InventoryTransferService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: PhilpzoDatabase,
    @Inject(AuditService) private readonly auditService: AuditService,
    @Inject(InventoryMovementService) private readonly movementService: InventoryMovementService,
  ) {}

  async createTransfer(
    actor: AuthenticatedInventoryPrincipal,
    dto: TransferStockDto,
    ctx: InventoryRequestMeta,
  ) {
    // Authorization: operations/admin for transfers
    if (actor.realm !== 'admin' && actor.realm !== 'operations') {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'Stock transfers require operations or admin privileges',
      });
    }

    if (dto.fromLocationId === dto.toLocationId && dto.fromLocationType === dto.toLocationType) {
      throw new UnprocessableEntityException({
        code: 'SAME_LOCATION_TRANSFER',
        message: 'Cannot transfer to the same location',
      });
    }

    // Validate all items have sufficient stock at source
    for (const item of dto.items) {
      const [balance] = await this.db
        .select()
        .from(schema.inventoryBalances)
        .where(
          and(
            eq(schema.inventoryBalances.locationId, dto.fromLocationId),
            eq(schema.inventoryBalances.locationType, dto.fromLocationType),
            eq(schema.inventoryBalances.productVariantId, item.variantId),
          )
        )
        .for('update')
        .limit(1);

      if (!balance) {
        throw new NotFoundException({
          code: 'BALANCE_NOT_FOUND',
          message: `No inventory balance for variant ${item.variantId} at source location`,
        });
      }

      const available = balance.onHand - balance.reserved;
      if (available < item.quantity) {
        throw new ConflictException({
          code: 'INSUFFICIENT_STOCK',
          message: `Insufficient stock for variant ${item.variantId}: ${available} available, ${item.quantity} requested`,
        });
      }
    }

    const now = new Date();
    const transferId = randomUUID();

    const [transfer] = await this.db.transaction(async (tx) => {
      // Create transfer
      const [transferRow] = await tx
        .insert(schema.stockTransfers)
        .values({
          id: transferId,
          fromLocationId: dto.fromLocationId,
          fromLocationType: dto.fromLocationType,
          toLocationId: dto.toLocationId,
          toLocationType: dto.toLocationType,
          status: 'PENDING',
          requestedBy: null, // TODO: get from actor
          requestedAt: now,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      // Create transfer items
      await tx.insert(schema.stockTransferItems).values(
        dto.items.map((item) => ({
          transferId,
          productVariantId: item.variantId,
          quantity: item.quantity,
          receivedQuantity: 0,
        }))
      );

      // Reserve stock at source (decrement available)
      for (const item of dto.items) {
        await tx
          .update(schema.inventoryBalances)
          .set({
            reserved: sql`${schema.inventoryBalances.reserved} + ${item.quantity}`,
            lastMovementAt: new Date(),
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(schema.inventoryBalances.locationId, dto.fromLocationId),
              eq(schema.inventoryBalances.locationType, dto.fromLocationType),
              eq(schema.inventoryBalances.productVariantId, item.variantId),
            )
          );

        // Record movement at source (TRANSFER_OUT)
        await tx.insert(schema.inventoryMovements).values({
          inventoryBalanceId: (await this.db
            .select({ id: schema.inventoryBalances.id })
            .from(schema.inventoryBalances)
            .where(
              and(
                eq(schema.inventoryBalances.locationId, dto.fromLocationId),
                eq(schema.inventoryBalances.locationType, dto.fromLocationType),
                eq(schema.inventoryBalances.productVariantId, item.variantId),
              )
              .limit(1)
            ))[0]?.id,
          movementType: 'TRANSFER_OUT',
          quantity: -item.quantity, // negative = outbound
          referenceType: 'STOCK_TRANSFER',
          referenceId: transferId,
          reason: `Transfer to ${dto.toLocationType} ${dto.toLocationId}`,
          performedBy: null,
          createdAt: new Date(),
        });
      }

      // Record movement at destination (TRANSFER_IN) - in_transit increases
      for (const item of dto.items) {
        // Upsert destination balance
        const [destBalance] = await tx
          .insert(schema.inventoryBalances)
          .values({
            locationId: dto.toLocationId,
            locationType: dto.toLocationType,
            productVariantId: item.variantId,
            onHand: 0,
            reserved: 0,
            inTransit: item.quantity,
            safetyStock: 0,
            damaged: 0,
            createdAt: new Date(),
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: [
              schema.inventoryBalances.locationId,
              schema.inventoryBalances.locationType,
              schema.inventoryBalances.productVariantId,
            ],
            set: {
              inTransit: sql`${schema.inventoryBalances.inTransit} + ${item.quantity}`,
              updatedAt: new Date(),
            },
          })
          .returning({ id: schema.inventoryBalances.id });

        // Record movement at destination (TRANSFER_IN)
        await tx.insert(schema.inventoryMovements).values({
          inventoryBalanceId: destBalance.id,
          movementType: 'TRANSFER_IN',
          quantity: item.quantity, // positive = inbound
          referenceType: 'STOCK_TRANSFER',
          referenceId: transferId,
          reason: `Transfer from ${dto.fromLocationType} ${dto.fromLocationId}`,
          performedBy: null,
          createdAt: new Date(),
        });
      }

      // Outbox event
      await tx.insert(schema.outboxEvents).values({
        aggregateType: 'stock_transfer',
        aggregateId: transferId,
        eventType: 'STOCK_TRANSFER_CREATED',
        correlationId: null,
        payload: { transferId, itemCount: dto.items.length },
        status: 'PENDING',
        attempts: 0,
        availableAt: new Date(),
      });

      return [{ ...transferRow, items: dto.items }];
    });

    return transfer;
  }

  async receiveTransfer(
    actor: AuthenticatedInventoryPrincipal,
    dto: ReceiveTransferDto,
    ctx: InventoryRequestMeta,
  ) {
    if (actor.realm !== 'admin' && actor.realm !== 'operations') {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'Receiving transfers requires operations or admin privileges',
      });
    }

    const [transfer] = await this.db
      .select()
      .from(schema.stockTransfers)
      .where(eq(schema.stockTransfers.id, dto.transferId))
      .for('update')
      .limit(1);

    if (!transfer) {
      throw new NotFoundException({ code: 'TRANSFER_NOT_FOUND', message: 'Transfer not found' });
    }

    if (transfer.status === 'RECEIVED') {
      throw new ConflictException({
        code: 'TRANSFER_ALREADY_RECEIVED',
        message: 'Transfer already fully received',
      });
    }

    if (transfer.status === 'CANCELLED') {
      throw new ConflictException({
        code: 'TRANSFER_CANCELLED',
        message: 'Cannot receive a cancelled transfer',
      });
    }

    // Validate items match transfer items
    const transferItems = await this.db
      .select()
      .from(schema.stockTransferItems)
      .where(eq(schema.stockTransferItems.transferId, dto.transferId));

    const transferItemMap = new Map(transferItems.map((i) => [i.productVariantId, i]));

    for (const receivedItem of dto.items) {
      const transferItem = transferItemMap.get(receivedItem.variantId);
      if (!transferItem) {
        throw new UnprocessableEntityException({
          code: 'INVALID_TRANSFER_ITEM',
          message: `Variant ${receivedItem.variantId} not part of this transfer`,
        });
      }
      if (receivedItem.receivedQuantity > transferItem.quantity - transferItem.receivedQuantity) {
        throw new UnprocessableEntityException({
          code: 'RECEIVED_EXCEEDS_PENDING',
          message: `Received quantity exceeds pending quantity for variant ${receivedItem.variantId}`,
        });
      }
    }

    const now = new Date();
    const allFullyReceived = dto.items.every(
      (item) =>
        item.receivedQuantity ===
        transferItemMap.get(item.variantId)!.quantity - transferItemMap.get(item.variantId)!.receivedQuantity
    );

    const newStatus: TransferStatus = allFullyReceived ? 'RECEIVED' : 'IN_TRANSIT';

    await this.db.transaction(async (tx) => {
      // Update transfer status
      await tx
        .update(schema.stockTransfers)
        .set({
          status: newStatus,
          receivedAt: newStatus === 'RECEIVED' ? now : null,
          receivedBy: newStatus === 'RECEIVED' ? null : null, // TODO: from actor
          updatedAt: now,
        })
        .where(eq(schema.stockTransfers.id, dto.transferId));

      for (const receivedItem of dto.items) {
        const transferItem = transferItemMap.get(receivedItem.variantId)!;

        // Update transfer item
        await tx
          .update(schema.stockTransferItems)
          .set({ receivedQuantity: transferItem.receivedQuantity + receivedItem.receivedQuantity })
          .where(eq(schema.stockTransferItems.id, transferItem.id));

        // Decrement in_transit at destination, increment on_hand
        const [destBalance] = await tx
          .select({ id: schema.inventoryBalances.id })
          .from(schema.inventoryBalances)
          .where(
            and(
              eq(schema.inventoryBalances.locationId, transfer.toLocationId),
              eq(schema.inventoryBalances.locationType, transfer.toLocationType),
              eq(schema.inventoryBalances.productVariantId, receivedItem.variantId),
            )
          )
          .limit(1);

        if (destBalance) {
          await tx
            .update(schema.inventoryBalances)
            .set({
              onHand: sql`${schema.inventoryBalances.onHand} + ${receivedItem.receivedQuantity}`,
              inTransit: sql`${schema.inventoryBalances.inTransit} - ${receivedItem.receivedQuantity}`,
              lastMovementAt: new Date(),
              updatedAt: new Date(),
            })
            .where(eq(schema.inventoryBalances.id, destBalance.id));

          // Record movement at destination (TRANSFER_IN received)
          await tx.insert(schema.inventoryMovements).values({
            inventoryBalanceId: destBalance.id,
            movementType: 'TRANSFER_IN',
            quantity: receivedItem.receivedQuantity,
            referenceType: 'STOCK_TRANSFER',
            referenceId: dto.transferId,
            reason: `Received from ${transfer.fromLocationType} ${transfer.fromLocationId}`,
            performedBy: null,
            createdAt: new Date(),
          });
        }
      }

      // Outbox event
      await tx.insert(schema.outboxEvents).values({
        aggregateType: 'stock_transfer',
        aggregateId: dto.transferId,
        eventType: allFullyReceived ? 'STOCK_TRANSFER_RECEIVED' : 'STOCK_TRANSFER_PARTIALLY_RECEIVED',
        correlationId: ctx.correlationId ?? null,
        payload: { transferId: dto.transferId, status: newStatus },
        status: 'PENDING',
        attempts: 0,
        availableAt: new Date(),
      });
    });

    return { transferId: dto.transferId, status: newStatus };
  }

  async getTransfers(query: { status?: TransferStatus; fromLocationId?: string; toLocationId?: string }) {
    const conditions = [];
    if (query.status) conditions.push(eq(schema.stockTransfers.status, query.status));
    if (query.fromLocationId) conditions.push(eq(schema.stockTransfers.fromLocationId, query.fromLocationId));
    if (query.toLocationId) conditions.push(eq(schema.stockTransfers.toLocationId, query.toLocationId));

    const rows = await this.db
      .select({
        transfer: schema.stockTransfers,
        fromLocation: schema.warehouses, // This needs fixing - polymorphic
        toLocation: schema.warehouses,
      })
      .from(schema.stockTransfers)
      .leftJoin(schema.warehouses, eq(schema.stockTransfers.fromLocationId, schema.warehouses.id))
      .leftJoin(schema.stores, eq(schema.stockTransfers.toLocationId, schema.stores.id))
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(schema.stockTransfers.requestedAt));

    return { items: rows };
  }
}