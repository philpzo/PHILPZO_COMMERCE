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
  AdjustStockDto,
  CreateStoreDto,
  CreateWarehouseDto,
  InventoryQueryDto,
  ReserveStockDto,
  TransferStockDto,
  ReceiveTransferDto,
  ConfirmReservationDto,
  ReleaseReservationDto,
  LocationType,
  MovementType,
  ReservationStatus,
  TransferStatus,
  WarehouseStatus,
  StoreStatus,
} from '@philpzo/contracts';
import { schema, type PhilpzoDatabase } from '@philpzo/database';
import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNull,
  lte,
  or,
  sql,
} from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { DRIZZLE_DB } from '../../infra/database.module';
import { AuditService } from '../audit/audit.service';
import { InventoryReservationService } from './inventory-reservation.service';
import { InventoryMovementService } from './inventory-movement.service';
import { InventoryTransferService } from './inventory-transfer.service';
import { InventoryBalanceService } from './inventory-balance.service';
import type { AuthenticatedInventoryPrincipal } from './inventory.types';
import type { InventoryRequestMeta } from './inventory.types';

const RESERVATION_TTL_MINUTES = 30;
const RESERVATION_CLEANUP_INTERVAL_MS = 60_000;

@Injectable()
export class InventoryService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: PhilpzoDatabase,
    @Inject(AuditService) private readonly auditService: AuditService,
    @Inject(InventoryReservationService) private readonly reservationService: InventoryReservationService,
    @Inject(InventoryMovementService) private readonly movementService: InventoryMovementService,
    @Inject(InventoryTransferService) private readonly transferService: InventoryTransferService,
    @Inject(InventoryBalanceService) private readonly balanceService: InventoryBalanceService,
  ) {}

  // ==================== WAREHOUSE MANAGEMENT ====================

  async createWarehouse(
    actor: AuthenticatedInventoryPrincipal,
    dto: CreateWarehouseDto,
    ctx: InventoryRequestMeta,
  ) {
    // Authorization: admin only for warehouse creation
    if (actor.realm !== 'admin') {
      throw new ForbiddenException({
        code: 'ADMIN_REQUIRED',
        message: 'Warehouse creation requires admin privileges',
      });
    }

    const now = new Date();
    try {
      const [created] = await this.db.transaction(async (tx) => {
        const rows = await tx
          .insert(schema.warehouses)
          .values({
            vendorId: dto.vendorId ?? null,
            code: dto.code,
            name: dto.name,
            address: dto.address ?? null,
            latitude: dto.latitude ?? null,
            longitude: dto.longitude ?? null,
            status: 'ACTIVE',
            operatingHours: dto.operatingHours ?? null,
            capacityKg: dto.capacityKg ?? null,
            createdAt: now,
            updatedAt: now,
          })
          .returning();

        await this.auditService.record(
          {
            actorUserId: actor.userId,
            actorRealm: actor.realm,
            action: 'WAREHOUSE_CREATED',
            targetType: 'warehouse',
            targetId: rows[0]?.id ?? null,
            realm: actor.realm,
            correlationId: ctx.correlationId,
            ipAddress: ctx.ipAddress,
            userAgent: ctx.userAgent,
            metadata: { code: dto.code, name: dto.name },
          },
          tx,
        );

        return rows;
      });
      return created;
    } catch (err) {
      if (this.isUniqueViolation(err)) {
        throw new ConflictException({
          code: 'WAREHOUSE_CODE_EXISTS',
          message: 'Warehouse code already exists',
        });
      }
      throw err;
    }
  }

  async listWarehouses(status?: WarehouseStatus) {
    const conditions = status ? [eq(schema.warehouses.status, status)] : [];
    const rows = await this.db
      .select()
      .from(schema.warehouses)
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(schema.warehouses.updatedAt));
    return { items: rows };
  }

  async getWarehouse(id: string) {
    const [warehouse] = await this.db
      .select()
      .from(schema.warehouses)
      .where(eq(schema.warehouses.id, id))
      .limit(1);
    if (!warehouse) {
      throw new NotFoundException({ code: 'WAREHOUSE_NOT_FOUND', message: 'Warehouse not found' });
    }
    return warehouse;
  }

  async updateWarehouse(
    actor: AuthenticatedInventoryPrincipal,
    id: string,
    dto: Partial<{
      code: string;
      name: string;
      address: unknown;
      latitude: number;
      longitude: number;
      status: string;
      operatingHours: unknown;
      capacityKg: number;
    }>,
    ctx: InventoryRequestMeta,
  ) {
    if (actor.realm !== 'admin') {
      throw new ForbiddenException({
        code: 'ADMIN_REQUIRED',
        message: 'Warehouse updates require admin privileges',
      });
    }

    const [existing] = await this.db
      .select()
      .from(schema.warehouses)
      .where(eq(schema.warehouses.id, id))
      .limit(1);

    if (!existing) {
      throw new NotFoundException({ code: 'WAREHOUSE_NOT_FOUND', message: 'Warehouse not found' });
    }

    const now = new Date();
    const [updated] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .update(schema.warehouses)
        .set({
          ...(dto.code !== undefined ? { code: dto.code } : {}),
          ...(dto.name !== undefined ? { name: dto.name } : {}),
          ...(dto.address !== undefined ? { address: dto.address } : {}),
          ...(dto.latitude !== undefined ? { latitude: dto.latitude } : {}),
          ...(dto.longitude !== undefined ? { longitude: dto.longitude } : {}),
          ...(dto.status !== undefined ? { status: dto.status } : {}),
          ...(dto.operatingHours !== undefined ? { operatingHours: dto.operatingHours } : {}),
          ...(dto.capacityKg !== undefined ? { capacityKg: dto.capacityKg } : {}),
          updatedAt: now,
        })
        .where(eq(schema.warehouses.id, id))
        .returning();

      await this.auditService.record(
        {
          actorUserId: actor.userId,
          actorRealm: actor.realm,
          action: 'WAREHOUSE_UPDATED',
          targetType: 'warehouse',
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

  // ==================== STORE MANAGEMENT ====================

  async createStore(
    actor: AuthenticatedInventoryPrincipal,
    dto: CreateStoreDto,
    ctx: InventoryRequestMeta,
  ) {
    if (actor.realm !== 'admin' && actor.realm !== 'operations') {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'Store creation requires admin or operations realm',
      });
    }

    if (dto.warehouseId) {
      const [warehouse] = await this.db
        .select()
        .from(schema.warehouses)
        .where(eq(schema.warehouses.id, dto.warehouseId))
        .limit(1);
      if (!warehouse) {
        throw new BadRequestException({
          code: 'WAREHOUSE_NOT_FOUND',
          message: 'Referenced warehouse does not exist',
        });
      }
    }

    const now = new Date();
    try {
      const [created] = await this.db.transaction(async (tx) => {
        const rows = await tx
          .insert(schema.stores)
          .values({
            warehouseId: dto.warehouseId ?? null,
            code: dto.code,
            name: dto.name,
            address: dto.address ?? null,
            latitude: dto.latitude ?? null,
            longitude: dto.longitude ?? null,
            serviceZonePolygon: dto.serviceZonePolygon ?? null,
            operatingHours: dto.operatingHours ?? null,
            pickingCapacityPerHour: dto.pickingCapacityPerHour ?? null,
            packingCapacityPerHour: dto.packingCapacityPerHour ?? null,
            status: 'ACTIVE',
            createdAt: now,
            updatedAt: now,
          })
          .returning();

        await this.auditService.record(
          {
            actorUserId: actor.userId,
            actorRealm: actor.realm,
            action: 'STORE_CREATED',
            targetType: 'store',
            targetId: rows[0]?.id ?? null,
            realm: actor.realm,
            correlationId: ctx.correlationId,
            ipAddress: ctx.ipAddress,
            userAgent: ctx.userAgent,
            metadata: { code: dto.code, name: dto.name },
          },
          tx,
        );

        return rows;
      });
      return created;
    } catch (err) {
      if (this.isUniqueViolation(err)) {
        throw new ConflictException({
          code: 'STORE_CODE_EXISTS',
          message: 'Store code already exists',
        });
      }
      throw err;
    }
  }

  async listStores(warehouseId?: string, status?: string) {
    const conditions = [];
    if (warehouseId) conditions.push(eq(schema.stores.warehouseId, warehouseId));
    if (status) conditions.push(eq(schema.stores.status, status));
    const rows = await this.db
      .select()
      .from(schema.stores)
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(schema.stores.updatedAt));
    return { items: rows };
  }

  async getStore(id: string) {
    const [store] = await this.db
      .select()
      .from(schema.stores)
      .where(eq(schema.stores.id, id))
      .limit(1);
    if (!store) {
      throw new NotFoundException({ code: 'STORE_NOT_FOUND', message: 'Store not found' });
    }
    return store;
  }

  // ==================== INVENTORY BALANCES ====================

  async getBalances(query: InventoryQueryDto) {
    return this.balanceService.getBalances(query);
  }

  async getBalance(id: string) {
    return this.balanceService.getBalance(id);
  }

  // ==================== STOCK ADJUSTMENTS ====================

  async adjustStock(
    actor: AuthenticatedInventoryPrincipal,
    dto: AdjustStockDto,
    ctx: InventoryRequestMeta,
  ) {
    // Authorization: operations/admin for adjustments
    if (actor.realm !== 'admin' && actor.realm !== 'operations') {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'Stock adjustments require operations or admin privileges',
      });
    }

    // Validate location access
    if (dto.locationType === 'WAREHOUSE') {
      if (!actor.vendorIds.has(dto.locationId) && actor.realm !== 'admin' && actor.realm !== 'operations') {
        throw new ForbiddenException({
          code: 'WAREHOUSE_SCOPE_FORBIDDEN',
          message: 'No access to this warehouse',
        });
      }
    }

    return this.movementService.adjustStock(actor, dto, ctx);
  }

  // ==================== RESERVATIONS ====================

  async reserveStock(
    actor: AuthenticatedInventoryPrincipal,
    dto: ReserveStockDto,
    ctx: InventoryRequestMeta,
  ) {
    return this.reservationService.reserveStock(actor, dto, ctx);
  }

  async confirmReservation(
    actor: AuthenticatedInventoryPrincipal,
    dto: ConfirmReservationDto,
    ctx: InventoryRequestMeta,
  ) {
    return this.reservationService.confirmReservation(actor, dto, ctx);
  }

  async releaseReservation(
    actor: AuthenticatedInventoryPrincipal,
    dto: ReleaseReservationDto,
    ctx: InventoryRequestMeta,
  ) {
    return this.reservationService.releaseReservation(actor, dto, ctx);
  }

  // ==================== TRANSFERS ====================

  async createTransfer(
    actor: AuthenticatedInventoryPrincipal,
    dto: TransferStockDto,
    ctx: InventoryRequestMeta,
  ) {
    return this.transferService.createTransfer(actor, dto, ctx);
  }

  async receiveTransfer(
    actor: AuthenticatedInventoryPrincipal,
    dto: ReceiveTransferDto,
    ctx: InventoryRequestMeta,
  ) {
    return this.transferService.receiveTransfer(actor, dto, ctx);
  }

  // ==================== QUERIES ====================

  async getMovements(balanceId: string, limit = 50, offset = 0) {
    return this.movementService.getMovements(balanceId, limit, offset);
  }

  async getTransfers(query: { status?: string; fromLocationId?: string; toLocationId?: string }) {
    return this.transferService.getTransfers(query);
  }

  async getReservations(query: { orderId?: string; variantId?: string; status?: string }) {
    return this.reservationService.getReservations(query);
  }

  // ==================== HELPERS ====================

  private isUniqueViolation(err: unknown): boolean {
    return (
      typeof err === 'object' &&
      err !== null &&
      'code' in err &&
      (err as { code?: string }).code === '23505'
    );
  }
}