import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { ReserveStockDto, ConfirmReservationDto, ReleaseReservationDto, ReservationStatus } from '@philpzo/contracts';
import { schema, type PhilpzoDatabase } from '@philpzo/database';
import { and, eq, gt, isNull, lte, sql } from 'drizzle-orm';
import { DRIZZLE_DB } from '../../infra/database.module';
import { AuditService } from '../audit/audit.service';
import type { AuthenticatedInventoryPrincipal } from './inventory.types';
import type { InventoryRequestMeta } from './inventory.types';

const RESERVATION_TTL_MINUTES = 30;

@Injectable()
export class InventoryReservationService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: PhilpzoDatabase,
    @Inject(AuditService) private readonly auditService: AuditService,
  ) {}

  async reserveStock(
    actor: AuthenticatedInventoryPrincipal,
    dto: ReserveStockDto,
    ctx: InventoryRequestMeta,
  ) {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + (dto.ttlMinutes ?? 30) * 60 * 1000);

    // Find the inventory balance with row lock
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

    const available = balance.onHand - balance.reserved;
    if (available < dto.quantity) {
      throw new ConflictException({
        code: 'INSUFFICIENT_STOCK',
        message: `Insufficient stock: ${available} available, ${dto.quantity} requested`,
        details: [
          { field: 'quantity', issue: `Only ${available} units available for reservation` },
        ],
      });
    }

    // Check for existing reservation with same idempotency key (if we had that field)
    // For now, we create a new reservation

    const [reservation] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .insert(schema.inventoryReservations)
        .values({
          inventoryBalanceId: balance.id,
          orderId: dto.orderId ?? null,
          orderItemId: dto.orderItemId ?? null,
          quantity: dto.quantity,
          status: 'ACTIVE',
          expiresAt: new Date(now.getTime() + (dto.ttlMinutes ?? RESERVATION_TTL_MINUTES) * 60 * 1000),
        })
        .returning();

      // Atomically increment reserved
      await tx
        .update(schema.inventoryBalances)
        .set({
          reserved: sql`${schema.inventoryBalances.reserved} + ${dto.quantity}`,
          lastMovementAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(schema.inventoryBalances.id, balance.id));

      // Record movement
      await tx.insert(schema.inventoryMovements).values({
        inventoryBalanceId: balance.id,
        movementType: 'RESERVATION',
        quantity: -dto.quantity, // negative for reservation (reduces available)
        referenceType: 'ORDER',
        referenceId: dto.orderId ?? null,
        reason: 'Stock reserved for order',
        performedBy: ctx.userAgent ? null : null, // we don't have userId in ctx, but could add
        createdAt: new Date(),
      });

      // Outbox event
      await tx.insert(schema.outboxEvents).values({
        aggregateType: 'inventory_reservation',
        aggregateId: rows[0]!.id,
        eventType: 'INVENTORY_RESERVED',
        correlationId: null,
        payload: {
          reservationId: rows[0]!.id,
          balanceId: balance.id,
          variantId: dto.variantId,
          locationId: dto.locationId,
          locationType: dto.locationType,
          quantity: dto.quantity,
          orderId: dto.orderId,
          orderItemId: dto.orderItemId,
          expiresAt: rows[0]!.expiresAt,
        },
        status: 'PENDING',
        attempts: 0,
        availableAt: new Date(),
      });

      return rows;
    });

    return reservation;
  }

  async confirmReservation(
    actor: AuthenticatedInventoryPrincipal,
    dto: ConfirmReservationDto,
    ctx: InventoryRequestMeta,
  ) {
    const [reservation] = await this.db
      .select()
      .from(schema.inventoryReservations)
      .where(eq(schema.inventoryReservations.id, dto.reservationId))
      .for('update')
      .limit(1);

    if (!reservation) {
      throw new NotFoundException({ code: 'RESERVATION_NOT_FOUND', message: 'Reservation not found' });
    }

    if (reservation.status !== 'ACTIVE') {
      throw new ConflictException({
        code: 'INVALID_RESERVATION_STATE',
        message: `Cannot confirm reservation in state ${reservation.status}`,
      });
    }

    if (reservation.expiresAt <= new Date()) {
      throw new ConflictException({
        code: 'RESERVATION_EXPIRED',
        message: 'Reservation has expired',
      });
    }

    const now = new Date();
    const [updated] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .update(schema.inventoryReservations)
        .set({ status: 'CONFIRMED', confirmedAt: now, updatedAt: now })
        .where(eq(schema.inventoryReservations.id, dto.reservationId))
        .returning();

      await this.auditService.record(
        {
          actorUserId: actor.userId ?? null,
          actorRealm: actor.realm,
          action: 'INVENTORY_RESERVATION_CONFIRMED',
          targetType: 'inventory_reservation',
          targetId: dto.reservationId,
          realm: actor.realm,
          correlationId: ctx.correlationId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
        },
        tx,
      );

      // Outbox event
      await tx.insert(schema.outboxEvents).values({
        aggregateType: 'inventory_reservation',
        aggregateId: dto.reservationId,
        eventType: 'INVENTORY_CONFIRMED',
        correlationId: ctx.correlationId ?? null,
        payload: { reservationId: dto.reservationId },
        status: 'PENDING',
        attempts: 0,
        availableAt: new Date(),
      });

      return rows;
    });

    return updated;
  }

  async releaseReservation(
    actor: AuthenticatedInventoryPrincipal,
    dto: ReleaseReservationDto,
    ctx: InventoryRequestMeta,
  ) {
    const [reservation] = await this.db
      .select()
      .from(schema.inventoryReservations)
      .where(eq(schema.inventoryReservations.id, dto.reservationId))
      .for('update')
      .limit(1);

    if (!reservation) {
      throw new NotFoundException({ code: 'RESERVATION_NOT_FOUND', message: 'Reservation not found' });
    }

    if (reservation.status === 'RELEASED' || reservation.status === 'EXPIRED') {
      throw new ConflictException({
        code: 'RESERVATION_ALREADY_RELEASED',
        message: `Reservation already ${reservation.status.toLowerCase()}`,
      });
    }

    const now = new Date();
    const [updated] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .update(schema.inventoryReservations)
        .set({ status: 'RELEASED', releasedAt: now, updatedAt: now })
        .where(eq(schema.inventoryReservations.id, dto.reservationId))
        .returning();

      // Release stock back to available
      await tx
        .update(schema.inventoryBalances)
        .set({
          reserved: sql`${schema.inventoryBalances.reserved} - ${reservation.quantity}`,
          lastMovementAt: now,
          updatedAt: now,
        })
        .where(eq(schema.inventoryBalances.id, reservation.inventoryBalanceId));

      // Record movement
      await tx.insert(schema.inventoryMovements).values({
        inventoryBalanceId: reservation.inventoryBalanceId,
        movementType: 'ADJUSTMENT',
        quantity: reservation.quantity, // positive - releasing reservation adds back to available
        referenceType: 'RESERVATION_RELEASE',
        referenceId: reservation.id,
        reason: dto.reason ?? 'Reservation released',
        performedBy: null,
        createdAt: now,
      });

      // Outbox event
      await tx.insert(schema.outboxEvents).values({
        aggregateType: 'inventory_reservation',
        aggregateId: dto.reservationId,
        eventType: 'INVENTORY_RELEASED',
        correlationId: ctx.correlationId ?? null,
        payload: { reservationId: dto.reservationId, reason: dto.reason },
        status: 'PENDING',
        attempts: 0,
        availableAt: new Date(),
      });

      return rows;
    });

    return updated;
  }

  async getReservations(query: { orderId?: string; variantId?: string; status?: ReservationStatus }) {
    const conditions = [];
    if (query.orderId) conditions.push(eq(schema.inventoryReservations.orderId, query.orderId));
    if (query.status) conditions.push(eq(schema.inventoryReservations.status, query.status));
    if (query.variantId) {
      // Need to join with inventory_balances
      const balances = await this.db
        .select({ id: schema.inventoryBalances.id })
        .from(schema.inventoryBalances)
        .where(eq(schema.inventoryBalances.productVariantId, query.variantId))
        .limit(1000);
      const balanceIds = balances.map((b) => b.id);
      if (balanceIds.length === 0) return { items: [] };
      conditions.push(inArray(schema.inventoryReservations.inventoryBalanceId, balanceIds));
    }

    const rows = await this.db
      .select()
      .from(schema.inventoryReservations)
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(schema.inventoryReservations.createdAt);

    return { items: rows };
  }

  // Scheduled cleanup for expired reservations
  async cleanupExpiredReservations(): Promise<number> {
    const now = new Date();
    let releasedCount = 0;

    const expiredReservations = await this.db
      .select()
      .from(schema.inventoryReservations)
      .where(
        and(
          eq(schema.inventoryReservations.status, 'ACTIVE'),
          lte(schema.inventoryReservations.expiresAt, new Date()),
        )
      )
      .limit(100);

    for (const reservation of expiredReservations) {
      try {
        await this.db.transaction(async (tx) => {
          // Mark as expired
          await tx
            .update(schema.inventoryReservations)
            .set({ status: 'EXPIRED', releasedAt: new Date(), updatedAt: new Date() })
            .where(eq(schema.inventoryReservations.id, reservation.id));

          // Release stock
          await tx
            .update(schema.inventoryBalances)
            .set({
              reserved: sql`${schema.inventoryBalances.reserved} - ${reservation.quantity}`,
              lastMovementAt: new Date(),
              updatedAt: new Date(),
            })
            .where(eq(schema.inventoryBalances.id, reservation.inventoryBalanceId));

          // Record movement
          await tx.insert(schema.inventoryMovements).values({
            inventoryBalanceId: reservation.inventoryBalanceId,
            movementType: 'ADJUSTMENT',
            quantity: reservation.quantity,
            referenceType: 'RESERVATION_EXPIRY',
            referenceId: reservation.id,
            reason: 'Reservation expired',
            performedBy: null,
            createdAt: new Date(),
          });

          // Outbox event
          await tx.insert(schema.outboxEvents).values({
            aggregateType: 'inventory_reservation',
            aggregateId: reservation.id,
            eventType: 'INVENTORY_EXPIRED',
            correlationId: null,
            payload: { reservationId: reservation.id },
            status: 'PENDING',
            attempts: 0,
            availableAt: new Date(),
          });
        });

        releasedCount++;
      } catch (err) {
        // Log error but continue with other reservations
        console.error(`Failed to release expired reservation ${reservation.id}:`, err);
      }
    }

    return releasedCount;
  }
}