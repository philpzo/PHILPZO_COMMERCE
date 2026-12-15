import { NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { InventoryBalanceService } from './inventory-balance.service';
import { schema } from '@philpzo/database';
import { loadApiEnv } from '../../common/env';

const testEnv = loadApiEnv({
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
  REDIS_URL: 'redis://localhost:6379',
  JWT_ACCESS_SECRET: 'test_access_secret_at_least_32_characters_long',
  JWT_REFRESH_SECRET: 'test_refresh_secret_at_least_32_characters_long',
  MFA_ENCRYPTION_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  OTP_PROVIDER: 'local_dev',
  PAYMENT_GATEWAY_PROVIDER: 'simulated_local',
});

function createMockDb(
  balances?: typeof schema.inventoryBalances.$inferSelect[],
  variants?: typeof schema.productVariants.$inferSelect[],
  products?: typeof schema.products.$inferSelect[],
  stores?: typeof schema.stores.$inferSelect[],
  warehouses?: typeof schema.warehouses.$inferSelect[]
) {
  return {
    select: vi.fn().mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          orderBy: vi.fn().mockReturnValue({
            limit: vi.fn().mockReturnValue({
              offset: vi.fn().mockResolvedValue(balances || []),
            }),
          }),
          limit: vi.fn().mockResolvedValue(balances || []),
        }),
        leftJoin: vi.fn().mockReturnValue({
          leftJoin: vi.fn().mockReturnValue({
            leftJoin: vi.fn().mockReturnValue({
              where: vi.fn().mockReturnValue({
                orderBy: vi.fn().mockReturnValue({
                  limit: vi.fn().mockReturnValue({
                    offset: vi.fn().mockResolvedValue(balances || []),
                  }),
                }),
              }),
            }),
          }),
        }),
      }),
    }),
    select: vi.fn().mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue(balances?.slice(0, 1) || []),
        }),
        leftJoin: vi.fn().mockReturnValue({
          leftJoin: vi.fn().mockReturnValue({
            where: vi.fn().mockReturnValue({
              limit: vi.fn().mockResolvedValue([{ variant: variants?.[0], product: products?.[0] }]),
            }),
          }),
          leftJoin: vi.fn().mockReturnValue({
            where: vi.fn().mockReturnValue({
              limit: vi.fn().mockResolvedValue(stores?.slice(0, 1) || []),
            }),
          }),
        }),
      }),
    }),
  } as never;
}

function createMockPrincipal() {
  return {
    userId: 'user-1',
    sessionId: 'session-1',
    realm: 'operations' as const,
    email: 'ops@test.com',
    phone: null,
    fullName: 'Ops User',
    status: 'ACTIVE' as const,
    mfaVerified: false,
    roles: [],
    scopedPermissions: [],
    globalPermissions: new Set(),
    vendorIds: new Set(),
    locationIds: new Set(),
    inventoryScopes: [{ locationId: 'loc-1', locationType: 'STORE' }],
  };
}

describe('InventoryBalanceService', () => {
  const baseEnv = {
    NODE_ENV: 'test',
    DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
    REDIS_URL: 'redis://localhost:6379',
    JWT_ACCESS_SECRET: 'test_access_secret_at_least_32_characters_long',
    JWT_REFRESH_SECRET: 'test_refresh_secret_at_least_32_characters_long',
    MFA_ENCRYPTION_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    OTP_PROVIDER: 'local_dev',
    PAYMENT_GATEWAY_PROVIDER: 'simulated_local',
  };

  const testBalance: typeof schema.inventoryBalances.$inferSelect = {
    id: 'balance-1',
    locationId: 'loc-1',
    locationType: 'STORE',
    productVariantId: 'variant-1',
    onHand: 100,
    reserved: 10,
    safetyStock: 5,
    damaged: 0,
    inTransit: 0,
    lastMovementAt: new Date(),
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const testVariant: typeof schema.productVariants.$inferSelect = {
    id: 'variant-1',
    productId: 'product-1',
    sku: 'SKU-001',
    title: 'Test Variant',
    attributes: {},
    barcode: null,
    weightGrams: null,
    displayOrder: 0,
    status: 'ACTIVE',
    isDemo: false,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const testProduct: typeof schema.products.$inferSelect = {
    id: 'product-1',
    slug: 'test-product',
    name: 'Test Product',
    description: 'Test',
    categoryId: 'cat-1',
    brandId: 'brand-1',
    submittedByUserId: null,
    submittedByVendorId: null,
    moderationStatus: 'APPROVED',
    publicationStatus: 'PUBLISHED',
    isDemo: false,
    demoLabel: null,
    attributes: {},
    searchKeywords: null,
    lastModeratedBy: null,
    lastModeratedAt: null,
    rejectionReason: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const testStore: typeof schema.stores.$inferSelect = {
    id: 'loc-1',
    warehouseId: null,
    code: 'STORE-001',
    name: 'Test Store',
    address: null,
    latitude: null,
    longitude: null,
    serviceZonePolygon: null,
    operatingHours: null,
    pickingCapacityPerHour: null,
    packingCapacityPerHour: null,
    status: 'ACTIVE',
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  it('gets balances with pagination', async () => {
    const mockDb = createMockDb([testBalance], [testVariant], [testProduct], [testStore]);
    const service = new InventoryBalanceService(mockDb as never);

    const result = await service.getBalances({ page: 1, limit: 20 });

    expect(result.items).toHaveLength(1);
    expect(result.items[0].onHand).toBe(100);
    expect(result.items[0].available).toBe(90);
    expect(result.pagination.total).toBe(1);
  });

  it('filters by locationId', async () => {
    const mockDb = createMockDb([testBalance], [testVariant], [testProduct], [testStore]);
    const service = new InventoryBalanceService(mockDb as never);

    const result = await service.getBalances({ locationId: 'loc-1', page: 1, limit: 20 });

    expect(result.items).toHaveLength(1);
  });

  it('filters by variantId', async () => {
    const mockDb = createMockDb([testBalance], [testVariant], [testProduct], [testStore]);
    const service = new InventoryBalanceService(mockDb as never);

    const result = await service.getBalances({ variantId: 'variant-1', page: 1, limit: 20 });

    expect(result.items).toHaveLength(1);
  });

  it('filters by lowStockOnly', async () => {
    const lowBalance = { ...testBalance, onHand: 10, reserved: 2, safetyStock: 10 }; // available = 8 <= safetyStock = 10
    const mockDb = createMockDb([lowBalance, testBalance], [testVariant], [testProduct], [testStore]);
    const service = new InventoryBalanceService(mockDb as never);

    const result = await service.getBalances({ lowStockOnly: true, page: 1, limit: 20 });

    expect(result.items).toHaveLength(1);
    expect(result.items[0].lowStock).toBe(true);
  });

  it('gets single balance by id', async () => {
    const mockDb = createMockDb([testBalance], [testVariant], [testProduct], [testStore]);
    const service = new InventoryBalanceService(mockDb as never);

    const result = await service.getBalance('balance-1');

    expect(result.id).toBe('balance-1');
    expect(result.onHand).toBe(100);
    expect(result.available).toBe(90);
    expect(result.lowStock).toBe(false);
  });

  it('throws NOT_FOUND for non-existent balance', async () => {
    const mockDb = createMockDb([]);
    const service = new InventoryBalanceService(mockDb as never);

    await expect(service.getBalance('non-existent')).rejects.toThrow('BALANCE_NOT_FOUND');
  });
});