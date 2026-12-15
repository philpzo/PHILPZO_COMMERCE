import { ConflictException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { InventoryTransferService } from './inventory-transfer.service';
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

function createMockDb(
  sourceBalance?: typeof schema.inventoryBalances.$inferSelect,
  transfer?: typeof schema.stockTransfers.$inferSelect
) {
  return {
    select: vi.fn().mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          for: vi.fn().mockReturnValue({
            limit: vi.fn().mockResolvedValue(
              sourceBalance ? [sourceBalance] : transfer ? [transfer] : []
            ),
          }),
          limit: vi.fn().mockResolvedValue(
            sourceBalance ? [sourceBalance] : transfer ? [transfer] : []
          ),
        }),
      }),
    }),
    update: vi.fn().mockReturnValue({
      set: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          returning: vi.fn().mockResolvedValue([]),
        }),
      }),
    }),
    transaction: vi.fn((cb) => cb({
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            for: vi.fn().mockReturnValue({
              limit: vi.fn().mockResolvedValue(
                sourceBalance ? [sourceBalance] : transfer ? [transfer] : []
              ),
            }),
            limit: vi.fn().mockResolvedValue(
              sourceBalance ? [sourceBalance] : transfer ? [transfer] : []
            ),
          }),
        }),
      }),
      update: vi.fn().mockReturnValue({
        set: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            returning: vi.fn().mockResolvedValue([]),
          }),
        }),
      }),
      insert: vi.fn().mockReturnValue({
        values: vi.fn().mockResolvedValue(undefined),
      }),
    })),
  } as never;
}

function createMockMovementService() {
  return {} as never;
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
    locationIds: new Set(['loc-1', 'loc-2']),
    inventoryScopes: [
      { locationId: 'loc-1', locationType: 'STORE' },
      { locationId: 'loc-2', locationType: 'STORE' },
    ],
  };
}

describe('InventoryTransferService', () => {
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

  const sourceBalance: typeof schema.inventoryBalances.$inferSelect = {
    id: 'balance-source-1',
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

  const destinationBalance: typeof schema.inventoryBalances.$inferSelect = {
    id: 'balance-dest-1',
    locationId: 'loc-2',
    locationType: 'STORE',
    productVariantId: 'variant-1',
    onHand: 50,
    reserved: 0,
    safetyStock: 5,
    damaged: 0,
    inTransit: 0,
    lastMovementAt: new Date(),
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const pendingTransfer: typeof schema.stockTransfers.$inferSelect = {
    id: 'transfer-1',
    fromLocationId: 'loc-1',
    fromLocationType: 'STORE',
    toLocationId: 'loc-2',
    toLocationType: 'STORE',
    status: 'PENDING',
    requestedBy: 'user-1',
    receivedBy: null,
    requestedAt: new Date(),
    shippedAt: null,
    receivedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const receivedTransfer: typeof schema.stockTransfers.$inferSelect = {
    ...pendingTransfer,
    status: 'RECEIVED',
    receivedAt: new Date(),
  };

  it('creates a transfer successfully when stock is available', async () => {
    const mockDb = createMockDb(sourceBalance);
    const mockMovementService = {} as never;
    const mockAudit = { record: vi.fn().mockResolvedValue(undefined) } as never;
    const service = new InventoryTransferService(
      mockDb as never,
      mockAudit,
      mockMovementService,
    );

    const principal = createMockPrincipal();
    const result = await service.createTransfer(principal, {
      fromLocationId: 'loc-1',
      fromLocationType: 'STORE',
      toLocationId: 'loc-2',
      toLocationType: 'STORE',
      items: [
        { variantId: 'variant-1', quantity: 5 },
      ],
      reason: 'Restock store 2',
    }, {});

    expect(result.id).toBeDefined();
    expect(result.status).toBe('PENDING');
    expect(result.items).toHaveLength(1);
  });

  it('rejects transfer when source stock insufficient', async () => {
    const lowBalance = { ...sourceBalance, onHand: 15, reserved: 10 }; // only 5 available
    const mockDb = createMockDb(lowBalance);
    const mockMovementService = {} as never;
    const mockAudit = { record: vi.fn().mockResolvedValue(undefined) } as never;
    const service = new InventoryTransferService(
      mockDb as never,
      mockAudit,
      {} as never,
    );

    const principal = createMockPrincipal();
    await expect(
      service.createTransfer(principal, {
        fromLocationId: 'loc-1',
        fromLocationType: 'STORE',
        toLocationId: 'loc-2',
        toLocationType: 'STORE',
        items: [
          { variantId: 'variant-1', quantity: 10 }, // requesting 10 but only 5 available
        ],
        reason: 'Restock store 2',
      }, {}),
    ).rejects.toThrow('INSUFFICIENT_STOCK');
  });

  it('rejects transfer to same location', async () => {
    const mockDb = createMockDb(sourceBalance);
    const mockMovementService = {} as never;
    const mockAudit = { record: vi.fn().mockResolvedValue(undefined) } as never;
    const service = new InventoryTransferService(
      mockDb as never,
      mockAudit,
      {} as never,
    );

    const principal = createMockPrincipal();
    await expect(
      service.createTransfer(principal, {
        fromLocationId: 'loc-1',
        fromLocationType: 'STORE',
        toLocationId: 'loc-1',
        toLocationType: 'STORE',
        items: [
          { variantId: 'variant-1', quantity: 5 },
        ],
        reason: 'Same location',
      }, {}),
    ).rejects.toThrow('SAME_LOCATION_TRANSFER');
  });

  it('receives a transfer successfully', async () => {
    const mockDb = createMockDb(undefined, pendingTransfer);
    const mockMovementService = {} as never;
    const mockAudit = { record: vi.fn().mockResolvedValue(undefined) } as never;
    const service = new InventoryTransferService(
      mockDb as never,
      mockAudit,
      {} as never,
    );

    const principal = createMockPrincipal();
    const result = await service.receiveTransfer(principal, {
      transferId: 'transfer-1',
      items: [
        { variantId: 'variant-1', receivedQuantity: 5 },
      ],
    }, {});

    expect(result.status).toBe('RECEIVED');
  });

  it('partially receives a transfer', async () => {
    const partialTransfer = {
      ...pendingTransfer,
      status: 'PENDING' as const,
    };

    const mockDb = createMockDb(undefined, partialTransfer);
    const mockMovementService = {} as never;
    const mockAudit = { record: vi.fn().mockResolvedValue(undefined) } as never;
    const service = new InventoryTransferService(
      mockDb as never,
      mockAudit,
      {} as never,
    );

    const principal = createMockPrincipal();
    const result = await service.receiveTransfer(principal, {
      transferId: 'transfer-1',
      items: [
        { variantId: 'variant-1', receivedQuantity: 3 }, // partial
      ],
    }, {});

    expect(result.status).toBe('IN_TRANSIT');
  });

  it('rejects receiving already received transfer', async () => {
    const mockDb = createMockDb(undefined, receivedTransfer);
    const mockMovementService = {} as never;
    const mockAudit = { record: vi.fn().mockResolvedValue(undefined) } as never;
    const service = new InventoryTransferService(
      mockDb as never,
      mockAudit,
      {} as never,
    );

    const principal = createMockPrincipal();
    await expect(
      service.receiveTransfer(principal, {
        transferId: 'transfer-1',
        items: [
          { variantId: 'variant-1', receivedQuantity: 5 },
        ],
      }, {}),
    ).rejects.toThrow('TRANSFER_ALREADY_RECEIVED');
  });

  it('rejects receiving cancelled transfer', async () => {
    const cancelledTransfer = {
      ...pendingTransfer,
      status: 'CANCELLED' as const,
    };

    const mockDb = createMockDb(undefined, cancelledTransfer);
    const mockMovementService = {} as never;
    const mockAudit = { record: vi.fn().mockResolvedValue(undefined) } as never;
    const service = new InventoryTransferService(
      mockDb as never,
      mockAudit,
      {} as never,
    );

    const principal = createMockPrincipal();
    await expect(
      service.receiveTransfer(principal, {
        transferId: 'transfer-1',
        items: [
          { variantId: 'variant-1', receivedQuantity: 5 },
        ],
      }, {}),
    ).rejects.toThrow('TRANSFER_CANCELLED');
  });

  it('rejects receiving items not in transfer', async () => {
    const mockDb = createMockDb(undefined, pendingTransfer);
    const mockMovementService = {} as never;
    const mockAudit = { record: vi.fn().mockResolvedValue(undefined) } as never;
    const service = new InventoryTransferService(
      mockDb as never,
      mockAudit,
      {} as never,
    );

    const principal = createMockPrincipal();
    await expect(
      service.receiveTransfer(principal, {
        transferId: 'transfer-1',
        items: [
          { variantId: 'variant-999', receivedQuantity: 5 }, // not in transfer
        ],
      }, {}),
    ).rejects.toThrow('INVALID_TRANSFER_ITEM');
  });

  it('rejects receiving more than pending quantity', async () => {
    const mockDb = createMockDb(undefined, pendingTransfer);
    const mockMovementService = {} as never;
    const mockAudit = { record: vi.fn().mockResolvedValue(undefined) } as never;
    const service = new InventoryTransferService(
      mockDb as never,
      mockAudit,
      {} as never,
    );

    const principal = createMockPrincipal();
    await expect(
      service.receiveTransfer(principal, {
        transferId: 'transfer-1',
        items: [
          { variantId: 'variant-1', receivedQuantity: 100 }, // way more than pending
        ],
      }, {}),
    ).rejects.toThrow('RECEIVED_EXCEEDS_PENDING');
  });
});