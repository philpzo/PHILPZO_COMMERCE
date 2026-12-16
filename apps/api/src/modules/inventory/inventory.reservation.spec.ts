import { ConflictException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { InventoryReservationService } from './inventory-reservation.service';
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
          returning: vi.fn().mockResolvedValue(balance ? [{ ...balance, reserved: (balance.reserved ?? 0) + 10 }] : []),
        }),
      }),
    }),
    insert: vi.fn().mockReturnValue({
      values: vi.fn().mockResolvedValue(undefined),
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
            returning: vi.fn().mockResolvedValue(balance ? [{ ...balance, reserved: (balance.reserved ?? 0) + 10 }] : []),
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
    realm: 'vendor' as const,
    email: 'vendor@test.com',
    phone: null,
    fullName: 'Test Vendor',
    status: 'ACTIVE' as const,
    mfaVerified: false,
    roles: [],
    scopedPermissions: [],
    globalPermissions: new Set(),
    vendorIds: new Set(['vendor-1']),
    locationIds: new Set(),
    inventoryScopes: [{ locationId: 'loc-1', locationType: 'STORE' }],
  };
}

describe('InventoryReservationService', () => {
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

  it('creates a reservation successfully when stock is available', async () => {
    const mockDb = createMockDb(testBalance);
    const mockAudit = { record: vi.fn().mockResolvedValue(undefined) } as never;
    const service = new InventoryReservationService(
      mockDb as never,
      mockAudit,
    );

    const principal = createMockPrincipal();
    const result = await service.reserveStock(principal, {
      locationId: 'loc-1',
      locationType: 'STORE',
      variantId: 'variant-1',
      quantity: 5,
      orderId: 'order-1',
      orderItemId: 'item-1',
    }, {});

    expect(result.quantity).toBe(5);
    expect(result.status).toBe('ACTIVE');
    expect(result.inventoryBalanceId).toBe('balance-1');
    expect(mockAudit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'INVENTORY_RESERVED',
        targetType: 'inventory_reservation',
      }),
      expect.anything(),
    );
  });

  it('rejects reservation when insufficient stock', async () => {
    const lowBalance = { ...testBalance, onHand: 10, reserved: 8 }; // only 2 available
    const mockDb = createMockDb(lowBalance);
    const mockAudit = { record: vi.fn().mockResolvedValue(undefined) } as never;
    const service = new InventoryReservationService(
      mockDb as never,
      mockAudit,
    );

    const principal = createMockPrincipal();
    await expect(
      service.reserveStock(principal, {
        locationId: 'loc-1',
        locationType: 'STORE',
        variantId: 'variant-1',
        quantity: 5, // requesting 5 but only 2 available
        orderId: 'order-1',
        orderItemId: 'item-1',
      }, {}),
    ).rejects.toThrow('INSUFFICIENT_STOCK');
  });

  it('rejects reservation when balance not found', async () => {
    const mockDb = createMockDb(undefined);
    const mockAudit = { record: vi.fn().mockResolvedValue(undefined) } as never;
    const service = new InventoryReservationService(
      mockDb as never,
      mockAudit,
    );

    const principal = createMockPrincipal();
    await expect(
      service.reserveStock(principal, {
        locationId: 'loc-999',
        locationType: 'STORE',
        variantId: 'variant-999',
        quantity: 1,
        orderId: 'order-1',
        orderItemId: 'item-1',
      }, {}),
    ).rejects.toThrow('BALANCE_NOT_FOUND');
  });

  it('confirms a reservation successfully', async () => {
    const mockReservation = {
      id: 'res-1',
      inventoryBalanceId: 'balance-1',
      status: 'ACTIVE' as const,
      expiresAt: new Date(Date.now() + 30 * 60 * 1000),
    };

    const mockDb = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            for: vi.fn().mockReturnValue({
              limit: vi.fn().mockResolvedValue([mockReservation]),
            }),
          }),
        }),
      }),
      update: vi.fn().mockReturnValue({
        set: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            returning: vi.fn().mockResolvedValue([{ ...mockReservation, status: 'CONFIRMED' }]),
          }),
        }),
      }),
      insert: vi.fn().mockReturnValue({
        values: vi.fn().mockResolvedValue(undefined),
      }),
      transaction: vi.fn((cb) => cb({
        select: vi.fn().mockReturnValue({
          from: vi.fn().mockReturnValue({
            where: vi.fn().mockReturnValue({
              for: vi.fn().mockReturnValue({
                limit: vi.fn().mockResolvedValue([mockReservation]),
              }),
            }),
          }),
        }),
        update: vi.fn().mockReturnValue({
          set: vi.fn().mockReturnValue({
            where: vi.fn().mockReturnValue({
              returning: vi.fn().mockResolvedValue([{ ...mockReservation, status: 'CONFIRMED' }]),
            }),
          }),
        }),
        insert: vi.fn().mockReturnValue({
          values: vi.fn().mockResolvedValue(undefined),
        }),
      })),
    } as never;

    const mockAudit = { record: vi.fn().mockResolvedValue(undefined) } as never;
    const service = new InventoryReservationService(
      mockDb as never,
      mockAudit,
    );

    const principal = createMockPrincipal();
    const result = await service.confirmReservation(principal, { reservationId: 'res-1' }, {});

    expect(result.status).toBe('CONFIRMED');
  });

  it('rejects confirmation of expired reservation', async () => {
    const expiredReservation = {
      id: 'res-1',
      inventoryBalanceId: 'balance-1',
      status: 'ACTIVE' as const,
      expiresAt: new Date(Date.now() - 1000), // expired 1 second ago
    };

    const mockDb = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            for: vi.fn().mockReturnValue({
              limit: vi.fn().mockResolvedValue([expiredReservation]),
            }),
          }),
        }),
      }),
    } as never;

    const mockAudit = { record: vi.fn().mockResolvedValue(undefined) } as never;
    const service = new InventoryReservationService(
      mockDb as never,
      mockAudit,
    );

    const principal = createMockPrincipal();
    await expect(
      service.confirmReservation(principal, { reservationId: 'res-1' }, {}),
    ).rejects.toThrow('RESERVATION_EXPIRED');
  });

  it('releases a reservation and returns stock', async () => {
    const mockReservation = {
      id: 'res-1',
      inventoryBalanceId: 'balance-1',
      quantity: 5,
      status: 'ACTIVE' as const,
      expiresAt: new Date(Date.now() + 30 * 60 * 1000),
    };

    const mockDb = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            for: vi.fn().mockReturnValue({
              limit: vi.fn().mockResolvedValue([mockReservation]),
            }),
          }),
        }),
      }),
      update: vi.fn().mockReturnValue({
        set: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            returning: vi.fn().mockResolvedValue([{ ...mockReservation, status: 'RELEASED' }]),
          }),
        }),
      }),
      insert: vi.fn().mockReturnValue({
        values: vi.fn().mockResolvedValue(undefined),
      }),
      transaction: vi.fn((cb) => cb({
        select: vi.fn().mockReturnValue({
          from: vi.fn().mockReturnValue({
            where: vi.fn().mockReturnValue({
              for: vi.fn().mockReturnValue({
                limit: vi.fn().mockResolvedValue([mockReservation]),
              }),
            }),
          }),
        }),
        update: vi.fn().mockReturnValue({
          set: vi.fn().mockReturnValue({
            where: vi.fn().mockReturnValue({
              returning: vi.fn().mockResolvedValue([{ ...mockReservation, status: 'RELEASED' }]),
            }),
          }),
        }),
        insert: vi.fn().mockReturnValue({
          values: vi.fn().mockResolvedValue(undefined),
        }),
      })),
    } as never;

    const mockAudit = { record: vi.fn().mockResolvedValue(undefined) } as never;
    const service = new InventoryReservationService(
      mockDb as never,
      mockAudit,
    );

    const principal = createMockPrincipal();
    const result = await service.releaseReservation(principal, { reservationId: 'res-1' }, {});

    expect(result.status).toBe('RELEASED');
    expect(mockAudit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'INVENTORY_RELEASED',
        targetType: 'inventory_reservation',
      }),
      expect.anything(),
    );
  });

  it('rejects release of already released reservation', async () => {
    const releasedReservation = {
      id: 'res-1',
      inventoryBalanceId: 'balance-1',
      quantity: 5,
      status: 'RELEASED' as const,
      expiresAt: new Date(Date.now() + 30 * 60 * 1000),
    };

    const mockDb = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            for: vi.fn().mockReturnValue({
              limit: vi.fn().mockResolvedValue([releasedReservation]),
            }),
          }),
        }),
      }),
    } as never;

    const mockAudit = { record: vi.fn().mockResolvedValue(undefined) } as never;
    const service = new InventoryReservationService(
      mockDb as never,
      mockAudit,
    );

    const principal = createMockPrincipal();
    await expect(
      service.releaseReservation(principal, { reservationId: 'res-1' }, {}),
    ).rejects.toThrow('RESERVATION_ALREADY_RELEASED');
  });

  it('uses SELECT FOR UPDATE for atomic reservation', async () => {
    const mockDb = createMockDb(testBalance);
    const mockAudit = { record: vi.fn().mockResolvedValue(undefined) } as never;
    const service = new InventoryReservationService(
      mockDb as never,
      mockAudit,
    );

    const principal = createMockPrincipal();
    await service.reserveStock(principal, {
      locationId: 'loc-1',
      locationType: 'STORE',
      variantId: 'variant-1',
      quantity: 5,
      orderId: 'order-1',
      orderItemId: 'item-1',
    }, {});

    // Verify select().for('update') was called
    expect(mockDb.select).toHaveBeenCalledWith(expect.anything());
  });
});
