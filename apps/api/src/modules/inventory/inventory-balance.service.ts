import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { InventoryQueryDto } from '@philpzo/contracts';
import { schema, type PhilpzoDatabase } from '@philpzo/database';
import { and, asc, desc, eq, gte, inArray, isNull, lte, or, sql } from 'drizzle-orm';
import { DRIZZLE_DB } from '../../infra/database.module';
import type { AuthenticatedInventoryPrincipal } from './inventory.types';

@Injectable()
export class InventoryBalanceService {
  constructor(@Inject(DRIZZLE_DB) private readonly db: PhilpzoDatabase) {}

  async getBalances(query: InventoryQueryDto) {
    const conditions = [];

    if (query.locationId) {
      conditions.push(eq(schema.inventoryBalances.locationId, query.locationId));
    }
    if (query.locationType) {
      conditions.push(eq(schema.inventoryBalances.locationType, query.locationType));
    }
    if (query.variantId) {
      conditions.push(eq(schema.inventoryBalances.productVariantId, query.variantId));
    }
    if (query.lowStockOnly) {
      conditions.push(
        sql`${schema.inventoryBalances.onHand} - ${schema.inventoryBalances.reserved} <= ${schema.inventoryBalances.safetyStock}`
      );
    }

    const offset = (query.page - 1) * query.limit;
    const orderExpr = desc(schema.inventoryBalances.updatedAt);

    const [countRow] = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(schema.inventoryBalances)
      .where(conditions.length ? and(...conditions) : undefined);

    const total = countRow?.count ?? 0;

    const rows = await this.db
      .select({
        balance: schema.inventoryBalances,
        variant: {
          id: schema.productVariants.id,
          sku: schema.productVariants.sku,
          title: schema.productVariants.title,
        },
        product: {
          id: schema.products.id,
          slug: schema.products.slug,
          name: schema.products.name,
        },
        location: {
          id: schema.stores.id,
          name: schema.stores.name,
          type: sql<'STORE'>`'STORE'`,
        },
      })
      .from(schema.inventoryBalances)
      .leftJoin(schema.productVariants, eq(schema.inventoryBalances.productVariantId, schema.productVariants.id))
      .leftJoin(schema.products, eq(schema.productVariants.productId, schema.products.id))
      .leftJoin(schema.stores, eq(schema.inventoryBalances.locationId, schema.stores.id))
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(orderExpr)
      .limit(query.limit)
      .offset(offset);

    // Also get warehouse locations
    const warehouseRows = await this.db
      .select({
        balance: schema.inventoryBalances,
        variant: {
          id: schema.productVariants.id,
          sku: schema.productVariants.sku,
          title: schema.productVariants.title,
        },
        product: {
          id: schema.products.id,
          slug: schema.products.slug,
          name: schema.products.name,
        },
        location: {
          id: schema.warehouses.id,
          name: schema.warehouses.name,
          type: sql<'WAREHOUSE'>`'WAREHOUSE'`,
        },
      })
      .from(schema.inventoryBalances)
      .leftJoin(schema.productVariants, eq(schema.inventoryBalances.productVariantId, schema.productVariants.id))
      .leftJoin(schema.products, eq(schema.productVariants.productId, schema.products.id))
      .leftJoin(schema.warehouses, eq(schema.inventoryBalances.locationId, schema.warehouses.id))
      .where(
        conditions.length
          ? and(
              ...conditions,
              eq(schema.inventoryBalances.locationType, 'WAREHOUSE'),
            )
          : eq(schema.inventoryBalances.locationType, 'WAREHOUSE'),
      )
      .orderBy(desc(schema.inventoryBalances.updatedAt))
      .limit(query.limit)
      .offset(0); // separate query for warehouses

    const allRows = [...rows, ...warehouseRows];

    const items = allRows.map((r) => ({
      id: r.balance.id,
      locationId: r.balance.locationId,
      locationType: r.balance.locationType,
      locationName: r.location?.name ?? 'Unknown',
      variantId: r.variant.id,
      variantSku: r.variant.sku,
      variantTitle: r.variant.title,
      onHand: r.balance.onHand,
      reserved: r.balance.reserved,
      available: r.balance.onHand - r.balance.reserved,
      safetyStock: r.balance.safetyStock,
      damaged: r.balance.damaged,
      inTransit: r.balance.inTransit,
      lowStock: r.balance.onHand - r.balance.reserved <= r.balance.safetyStock,
      lastMovementAt: r.balance.lastMovementAt,
    }));

    return {
      items,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / query.limit),
      },
    };
  }

  async getBalance(id: string) {
    const [balance] = await this.db
      .select()
      .from(schema.inventoryBalances)
      .where(eq(schema.inventoryBalances.id, id))
      .limit(1);

    if (!balance) {
      throw new NotFoundException({ code: 'BALANCE_NOT_FOUND', message: 'Inventory balance not found' });
    }

    const [variant] = await this.db
      .select({
        variant: schema.productVariants,
        product: schema.products,
      })
      .from(schema.productVariants)
      .leftJoin(schema.products, eq(schema.productVariants.productId, schema.products.id))
      .where(eq(schema.productVariants.id, balance.productVariantId))
      .limit(1);

    let locationName = 'Unknown';
    if (balance.locationType === 'STORE') {
      const [store] = await this.db
        .select({ name: schema.stores.name })
        .from(schema.stores)
        .where(eq(schema.stores.id, balance.locationId))
        .limit(1);
      locationName = store?.name ?? 'Unknown';
    } else {
      const [warehouse] = await this.db
        .select({ name: schema.warehouses.name })
        .from(schema.warehouses)
        .where(eq(schema.warehouses.id, balance.locationId))
        .limit(1);
      locationName = warehouse?.name ?? 'Unknown';
    }

    return {
      id: balance.id,
      locationId: balance.locationId,
      locationType: balance.locationType,
      locationName,
      variantId: balance.productVariantId,
      variantSku: variant?.variant?.sku ?? '',
      variantTitle: variant?.variant?.title ?? '',
      onHand: balance.onHand,
      reserved: balance.reserved,
      available: balance.onHand - balance.reserved,
      safetyStock: balance.safetyStock,
      damaged: balance.damaged,
      inTransit: balance.inTransit,
      lowStock: balance.onHand - balance.reserved <= balance.safetyStock,
      lastMovementAt: balance.lastMovementAt,
    };
  }
}