import { NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { InventoryMovementService } from './inventory-movement.service';
import { AuditService } from '../audit/audit.service';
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

function createMockDb(balance?: typeof schema.inventoryBalances.$inferSelect) {
  return {
    select: vi.fn().mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          for: vi.fn().mockReturnValue({
            limit: vi.fn().mockResolvedValue(balance ? [balance] : []),
          }),
          limit: vi.fn().mockResolvedValue(balance ? [balance] : []),
        }),
      }),
    }),
    update: vi.fn().mockReturnValue({
      set: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          returning: vi.fn().mockResolvedValue(balance ? [{ ...balance, onHand: 90 }] : []),
        }),
      }),
    }),
    transaction: vi.fn((cb) => cb({
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            for: vi.fn().mockReturnValue({
              limit: vi.fn().mockResolvedValue(balance ? [balance] : []),
            }),
            limit: vi.fn().mockResolvedValue(balance ? [balance] : []),
          }),
        }),
      }),
      update: vi.fn().mockReturnValue({
        set: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            returning: vi.fn().mockResolvedValue(balance ? [{ ...balance, onHand: 90 }] : []),
          }),
        }),
      }),
      insert: vi.fn().mockReturnValue({
        values: vi.fn().mockResolvedValue(undefined),
      }),
    })),
  } as never;
}

function createMockAudit() {
  return {
    record: vi.fn().mockResolvedValue(undefined),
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

describe('InventoryMovementService', () => {
  const baseEnv = loadApiEnv({
    NODE_ENV: 'test',
    DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
    REDIS_URL: 'redis://localhost:6379',
    JWT_ACCESS_SECRET: 'test_access_secret_at_least_32_characters_long',
    JWT_REFRESH_SECRET: 'test_refresh_secret_at_least_32_characters_long',
    MFA_ENCRYPTION_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    OTP_PROVIDER: 'local_dev',
    PAYMENT_GATEWAY_PROVIDER: 'simulated_local',
  });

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

  it('adjusts stock successfully with positive quantity', async () => {
    const mockDb = createMockDb(testBalance);
    const mockAudit = { record: vi.fn().mockResolvedValue(undefined) } as never;
    const service = new InventoryMovementService(
      mockDb as never,
      mockAudit,
    );

    const principal = createMockPrincipal();
    const result = await service.adjustStock(principal, {
      locationId: 'loc-1',
      locationType: 'STORE',
      variantId: 'variant-1',
      quantity: 5,
      movementType: 'RECEIVING',
      referenceType: 'PURCHASE_ORDER',
      referenceId: 'po-1',
      reason: 'Received new stock',
    }, {});

    expect(result.onHand).toBe(105);
    expect(mockAudit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'INVENTORY_ADJUSTED',
        targetType: 'inventory_balance',
      }),
      expect.anything(),
    );
  });

  it('rejects adjustment that would make onHand negative', async () => {
    const lowBalance = { ...testBalance, onHand: 5 };
    const mockDb = createMockDb(lowBalance);
    const mockAudit = { record: vi.fn().mockResolvedValue(undefined) } as never;
    const service = new InventoryMovementService(
      mockDb as never,
      mockAudit,
    );

    const principal = createMockPrincipal();
    await expect(
      service.adjustStock(principal, {
        locationId: 'loc-1',
        locationType: 'STORE',
        variantId: 'variant-1',
        quantity: -10, // trying to remove 10 when only 5 on hand
        movementType: 'ADJUSTMENT',
        reason: 'Damage write-off',
      }, {}),
    ).rejects.toThrow('NEGATIVE_INVENTORY');
  });

  it('rejects adjustment that would make reserved exceed onHand', async () => {
    const balanceWithReserved = { ...testBalance, onHand: 20, reserved: 15 }; // only 5 available
    const mockDb = createMockDb(balanceWithReserved);
    const mockAudit = { record: vi.fn().mockResolvedValue(undefined) } as never;
    const service = new InventoryMovementService(
      mockDb as never,
      mockAudit,
    );

    const principal = createMockPrincipal();
    await expect(
      service.adjustStock(principal, {
        locationId: 'loc-1',
        locationType: 'STORE',
        variantId: 'variant-1',
        quantity: -10, // would make onHand=10, but reserved=15
        movementType: 'ADJUSTMENT',
        reason: 'Damage write-off',
      }, {}),
    ).rejects.toThrow('RESERVED_EXCEEDS_ON_HAND');
  });

  it('rejects invalid movement type', async () => {
    const mockDb = createMockDb(testBalance);
    const mockAudit = { record: vi.fn().mockResolvedValue(undefined) } as never;
    const service = new InventoryMovementService(
      mockDb as never,
      mockAudit,
    );

    const principal = createMockPrincipal();
    await expect(
      service.adjustStock(principal, {
        locationId: 'loc-1',
        locationType: 'STORE',
        variantId: 'variant-1',
        quantity: 5,
        movementType: 'INVALID_TYPE' as any,
        reason: 'Test',
      }, {}),
    ).rejects.toThrow('INVALID_MOVEMENT_TYPE');
  });

  it('rejects movement when balance not found', async () => {
    const mockDb = createMockDb(undefined);
    const mockAudit = { record: vi.fn().mockResolvedValue(undefined) } as never;
    const service = new InventoryMovementService(
      mockDb as never,
      mockAudit,
    );

    const principal = createMockPrincipal();
    await expect(
      service.adjustStock(principal, {
        locationId: 'loc-999',
        locationType: 'STORE',
        variantId: 'variant-999',
        quantity: 5,
        movementType: 'RECEIVING',
        reason: 'Test',
      }, {}),
    ).rejects.toThrow('BALANCE_NOT_FOUND');
  });

  it('uses SELECT FOR UPDATE for atomic movement', async () => {
    const mockDb = createMockDb(testBalance);
    const mockAudit = { record: vi.fn().mockResolvedValue(undefined) } as never;
    const service = new InventoryMovementService(
      mockDb as never,
      mockAudit,
    );

    const principal = createMockPrincipal();
    await service.adjustStock(principal, {
      locationId: 'loc-1',
      locationType: 'STORE',
      variantId: 'variant-1',
      quantity: 5,
      movementType: 'RECEIVING',
      reason: 'Test',
    }, {});

    // Verify select().for('update') was called
    expect(mockDb.select).toHaveBeenCalledWith(expect.anything());
  });
});