import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { schema, type PhilpzoDatabase } from '@philpzo/database';
import { describe, expect, it, vi } from 'vitest';
import { loadApiEnv } from '../../common/env';
import { AuditService } from '../audit/audit.service';
import { PasswordService } from './crypto/password.service';
import { TokenService } from './crypto/token.service';
import { IdentityService } from './identity.service';
import {
  hasPermissionForLocation,
  hasPermissionForVendor,
  type AuthenticatedPrincipal,
} from './identity.types';
import { ConfiguredOtpProvider } from './otp/otp-provider';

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

function createInsertMock() {
  return vi.fn().mockReturnValue({
    values: vi.fn().mockImplementation(() =>
      Object.assign(Promise.resolve(undefined), {
        onConflictDoUpdate: vi.fn().mockResolvedValue(undefined),
      }),
    ),
  });
}

function createServiceWithMockAudit() {
  const mockDb = {
    insert: createInsertMock(),
    select: vi.fn().mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue([]),
        }),
      }),
    }),
    transaction: vi.fn((cb) => cb(mockDb)),
  } as never;
  const audit = new AuditService(mockDb);
  const service = new IdentityService(
    mockDb,
    testEnv,
    new ConfiguredOtpProvider(testEnv),
    new PasswordService(),
    new TokenService(testEnv),
    audit,
  );
  return { service, audit };
}

const supportPrincipal: AuthenticatedPrincipal = {
  userId: '11111111-1111-4111-8111-111111111111',
  sessionId: '22222222-2222-4222-8222-222222222222',
  realm: 'admin',
  email: 'support@philpzo.test',
  phone: null,
  fullName: 'Support',
  status: 'ACTIVE',
  mfaVerified: true,
  roles: [
    {
      roleKey: 'support_agent',
      scopeType: 'GLOBAL',
      scopeId: null,
      attributes: { maxRefundPaise: 50000 },
      permissions: ['admin:refund:approve'],
    },
  ],
  scopedPermissions: [
    {
      permission: 'admin:refund:approve',
      sourceRoleKey: 'support_agent',
      scopeType: 'GLOBAL',
      scopeId: null,
    },
  ],
  globalPermissions: new Set(['admin:refund:approve']),
  vendorIds: new Set(),
  locationIds: new Set(),
};

const adminWithMfa: AuthenticatedPrincipal = {
  ...supportPrincipal,
  userId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  sessionId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  mfaVerified: true,
};

const adminWithoutMfa: AuthenticatedPrincipal = {
  ...supportPrincipal,
  userId: 'cccccccc-cccc-4ccc-8cccc-cccccccccccc',
  sessionId: 'dddddddd-dddd-4ddd-8dddd-dddddddddddd',
  mfaVerified: false,
};

describe('IdentityService security policies', () => {
  it('blocks self-registration for privileged realms at service boundary', async () => {
    const { service } = createServiceWithMockAudit();
    await expect(
      service.register(
        {
          email: 'bad@philpzo.test',
          password: 'StrongPassword!123',
          realm: 'admin' as never,
          fullName: 'Attacker',
        },
        {},
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('blocks self-role assignment and non-super-admin escalation', async () => {
    const { service } = createServiceWithMockAudit();
    await expect(
      service.assignRole(
        supportPrincipal,
        supportPrincipal.userId,
        {
          realm: 'admin',
          roleKey: 'super_admin',
          scopeType: 'GLOBAL',
          reason: 'Self escalation test',
        },
        {},
      ),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      service.assignRole(
        supportPrincipal,
        '33333333-3333-4333-8333-333333333333',
        {
          realm: 'admin',
          roleKey: 'super_admin',
          scopeType: 'GLOBAL',
          reason: 'Escalation attempt',
        },
        {},
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('enforces ABAC maxRefundPaise cap for support_agent', async () => {
    const { service } = createServiceWithMockAudit();
    const orderId = '44444444-4444-4444-8444-444444444444';

    const ok = await service.evaluateRefundApprovalAbac(
      supportPrincipal,
      { amountPaise: 50000, orderId },
      {},
    );
    expect(ok.permitted).toBe(true);

    await expect(
      service.evaluateRefundApprovalAbac(supportPrincipal, { amountPaise: 50001, orderId }, {}),
    ).rejects.toThrow(ForbiddenException);
  });

  // A1: Admin MFA Re-enrollment Protection
  describe('Admin MFA Re-enrollment Protection', () => {
    it('allows initial MFA enrollment for admin without existing enrollment', async () => {
      const { service } = createServiceWithMockAudit();
      const result = await service.enrolAdminMfa(adminWithMfa, {});
      expect(result.status).toBe('PENDING');
      expect(result.otpauthUri).toBeDefined();
      expect(result.recoveryCodes).toHaveLength(8);
    });

    it('blocks re-enrollment when existing MFA is ENABLED and session lacks mfaVerified', async () => {
      // Mock existing ENABLED enrollment
      const mockDbWithEnabledMfa = {
        insert: createInsertMock(),
        select: vi.fn().mockReturnValue({
          from: vi.fn().mockReturnValue({
            where: vi.fn().mockReturnValue({
              limit: vi.fn().mockResolvedValue([{
                id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
                userId: adminWithoutMfa.userId,
                status: 'ENABLED',
                enrolledAt: new Date(),
                verifiedAt: new Date(),
              }]),
            }),
          }),
        }),
        transaction: vi.fn((cb) => cb(mockDbWithEnabledMfa)),
      } as never;

      const audit = new AuditService(mockDbWithEnabledMfa);
      const serviceWithEnabledMfa = new IdentityService(
        mockDbWithEnabledMfa,
        testEnv,
        new ConfiguredOtpProvider(testEnv),
        new PasswordService(),
        new TokenService(testEnv),
        audit,
      );

      await expect(
        serviceWithEnabledMfa.enrolAdminMfa(adminWithoutMfa, {}),
      ).rejects.toThrow(ForbiddenException);
    });

    it('allows re-enrollment when existing MFA is ENABLED and session has mfaVerified=true', async () => {
      const mockDbWithEnabledMfa = {
        insert: createInsertMock(),
        select: vi.fn().mockReturnValue({
          from: vi.fn().mockReturnValue({
            where: vi.fn().mockReturnValue({
              limit: vi.fn().mockResolvedValue([{
                id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
                userId: adminWithMfa.userId,
                status: 'ENABLED',
                enrolledAt: new Date(),
                verifiedAt: new Date(),
              }]),
            }),
          }),
        }),
        transaction: vi.fn((cb) => cb(mockDbWithEnabledMfa)),
      } as never;

      const audit = new AuditService(mockDbWithEnabledMfa);
      const serviceWithEnabledMfa = new IdentityService(
        mockDbWithEnabledMfa,
        testEnv,
        new ConfiguredOtpProvider(testEnv),
        new PasswordService(),
        new TokenService(testEnv),
        audit,
      );

      const result = await serviceWithEnabledMfa.enrolAdminMfa(adminWithMfa, {});
      expect(result.status).toBe('PENDING');
      expect(result.otpauthUri).toBeDefined();
    });

    it('preserves existing enrollment when PENDING and re-enrolls', async () => {
      const mockDbWithPendingMfa = {
        insert: createInsertMock(),
        select: vi.fn().mockReturnValue({
          from: vi.fn().mockReturnValue({
            where: vi.fn().mockReturnValue({
              limit: vi.fn().mockResolvedValue([{
                id: 'ffffffff-ffff-4fff-8ffff-ffffffffffff',
                userId: adminWithMfa.userId,
                status: 'PENDING',
                enrolledAt: new Date(),
                verifiedAt: null,
              }]),
            }),
          }),
        }),
        transaction: vi.fn((cb) => cb(mockDbWithPendingMfa)),
      } as never;

      const audit = new AuditService(mockDbWithPendingMfa);
      const serviceWithPendingMfa = new IdentityService(
        mockDbWithPendingMfa,
        testEnv,
        new ConfiguredOtpProvider(testEnv),
        new PasswordService(),
        new TokenService(testEnv),
        audit,
      );

      const result = await serviceWithPendingMfa.enrolAdminMfa(adminWithMfa, {});
      expect(result.status).toBe('PENDING');
    });
  });
});

// A2: Cross-Tenant Vendor Permission Isolation
describe('Cross-Tenant Vendor Permission Isolation', () => {
  const vendorAPermission: AuthenticatedPrincipal = {
    userId: 'vendorA-user',
    sessionId: 'session-1',
    realm: 'vendor',
    email: 'usera@vendorA.test',
    phone: null,
    fullName: 'User A',
    status: 'ACTIVE',
    mfaVerified: false,
    roles: [
      {
        roleKey: 'vendor_admin',
        scopeType: 'VENDOR',
        scopeId: 'vendor-a-id',
        attributes: null,
        permissions: ['vendor:offer:write', 'vendor:profile:read'],
      },
    ],
    scopedPermissions: [
      { permission: 'vendor:offer:write', sourceRoleKey: 'vendor_admin', scopeType: 'VENDOR', scopeId: 'vendor-a-id' },
      { permission: 'vendor:profile:read', sourceRoleKey: 'vendor_admin', scopeType: 'VENDOR', scopeId: 'vendor-a-id' },
    ],
    globalPermissions: new Set(['me:read', 'me:write']),
    vendorIds: new Set(['vendor-a-id']),
    locationIds: new Set(),
  };

  const _vendorBPermission: AuthenticatedPrincipal = {
    userId: 'vendorB-user',
    sessionId: 'session-2',
    realm: 'vendor',
    email: 'userb@vendorB.test',
    phone: null,
    fullName: 'User B',
    status: 'ACTIVE',
    mfaVerified: false,
    roles: [
      {
        roleKey: 'vendor_admin',
        scopeType: 'VENDOR',
        scopeId: 'vendor-b-id',
        attributes: null,
        permissions: ['vendor:offer:write', 'vendor:profile:read'],
      },
    ],
    scopedPermissions: [
      { permission: 'vendor:offer:write', sourceRoleKey: 'vendor_admin', scopeType: 'VENDOR', scopeId: 'vendor-b-id' },
      { permission: 'vendor:profile:read', sourceRoleKey: 'vendor_admin', scopeType: 'VENDOR', scopeId: 'vendor-b-id' },
    ],
    globalPermissions: new Set(['me:read', 'me:write']),
    vendorIds: new Set(['vendor-b-id']),
    locationIds: new Set(),
  };

  const multiVendorUser: AuthenticatedPrincipal = {
    userId: 'multi-vendor-user',
    sessionId: 'session-3',
    realm: 'vendor',
    email: 'multi@test.test',
    phone: null,
    fullName: 'Multi Vendor User',
    status: 'ACTIVE',
    mfaVerified: false,
    roles: [
      { roleKey: 'vendor_offer_manager', scopeType: 'VENDOR', scopeId: 'vendor-a-id', attributes: null, permissions: ['vendor:offer:write'] },
      { roleKey: 'vendor_readonly', scopeType: 'VENDOR', scopeId: 'vendor-b-id', attributes: null, permissions: ['vendor:offer:read'] },
    ],
    scopedPermissions: [
      { permission: 'vendor:offer:write', sourceRoleKey: 'vendor_offer_manager', scopeType: 'VENDOR', scopeId: 'vendor-a-id' },
      { permission: 'vendor:offer:read', sourceRoleKey: 'vendor_readonly', scopeType: 'VENDOR', scopeId: 'vendor-b-id' },
    ],
    globalPermissions: new Set(['me:read', 'me:write']),
    vendorIds: new Set(['vendor-a-id', 'vendor-b-id']),
    locationIds: new Set(),
  };

  it('allows Vendor A user to access Vendor A resources with scoped permission', () => {
    expect(hasPermissionForVendor(vendorAPermission, 'vendor:offer:write', 'vendor-a-id')).toBe(true);
    expect(hasPermissionForVendor(vendorAPermission, 'vendor:profile:read', 'vendor-a-id')).toBe(true);
  });

  it('denies Vendor A user access to Vendor B resources', () => {
    expect(hasPermissionForVendor(vendorAPermission, 'vendor:offer:write', 'vendor-b-id')).toBe(false);
    expect(hasPermissionForVendor(vendorAPermission, 'vendor:profile:read', 'vendor-b-id')).toBe(false);
  });

  it('allows multi-vendor user to access Vendor A with write permission', () => {
    expect(hasPermissionForVendor(multiVendorUser, 'vendor:offer:write', 'vendor-a-id')).toBe(true);
  });

  it('denies multi-vendor user write access to Vendor B (only has read)', () => {
    expect(hasPermissionForVendor(multiVendorUser, 'vendor:offer:write', 'vendor-b-id')).toBe(false);
    expect(hasPermissionForVendor(multiVendorUser, 'vendor:offer:read', 'vendor-b-id')).toBe(true);
  });

  it('allows global permissions without vendor scope', () => {
    expect(hasPermissionForVendor(vendorAPermission, 'me:read', null)).toBe(true);
    expect(hasPermissionForVendor(vendorAPermission, 'me:write', null)).toBe(true);
  });

  it('denies vendor-scoped permission when vendorId is null', () => {
    expect(hasPermissionForVendor(vendorAPermission, 'vendor:offer:write', null)).toBe(false);
  });

  it('allows location-scoped permissions for matching location', () => {
    const locationUser: AuthenticatedPrincipal = {
      ...vendorAPermission,
      scopedPermissions: [
        { permission: 'operations:location:write', sourceRoleKey: 'store_manager', scopeType: 'STORE', scopeId: 'store-1' },
      ],
      locationIds: new Set(['store-1']),
    };
    expect(hasPermissionForLocation(locationUser, 'operations:location:write', 'store-1')).toBe(true);
  });

  it('denies location-scoped permissions for non-matching location', () => {
    const locationUser: AuthenticatedPrincipal = {
      ...vendorAPermission,
      scopedPermissions: [
        { permission: 'operations:location:write', sourceRoleKey: 'store_manager', scopeType: 'STORE', scopeId: 'store-1' },
      ],
      locationIds: new Set(['store-1']),
    };
    expect(hasPermissionForLocation(locationUser, 'operations:location:write', 'store-2')).toBe(false);
  });

  it('denies permission from one tenant combined with scope of another', () => {
    expect(hasPermissionForVendor(vendorAPermission, 'vendor:offer:write', 'vendor-b-id')).toBe(false);
  });
});

// A5: OTP Brute-Force and Concurrency Protection
describe('OTP Brute-Force and Concurrency Protection', () => {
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

  const otpChallenge: typeof schema.otpChallenges.$inferSelect = {
    id: 'otp-ch-1',
    userId: 'user-1',
    realm: 'customer',
    channel: 'email',
    destination: 'user@example.com',
    purpose: 'verify_contact',
    codeHash: 'hashed-123456',
    attempts: 0,
    maxAttempts: 5,
    expiresAt: new Date(Date.now() + 5 * 60 * 1000),
    consumedAt: null,
    createdAt: new Date(),
  };

  function createMockDb(challenge?: typeof schema.otpChallenges.$inferSelect) {
    const forSpy = vi.fn().mockReturnValue({
      limit: vi.fn().mockResolvedValue(challenge ? [challenge] : []),
    });
    const selectSpy = vi.fn().mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          for: forSpy,
          limit: vi.fn().mockResolvedValue(challenge ? [challenge] : []),
        }),
      }),
    });
    const updateSpy = vi.fn().mockReturnValue({
      set: vi.fn().mockReturnValue({
        where: vi.fn().mockResolvedValue(undefined),
      }),
    });
    const insertSpy = vi.fn().mockReturnValue({
      values: vi.fn().mockResolvedValue(undefined),
    });

    return {
      select: selectSpy,
      update: updateSpy,
      insert: insertSpy,
      forSpy,
      transaction: vi.fn((cb: (tx: unknown) => unknown) =>
        cb({ select: selectSpy, update: updateSpy, insert: insertSpy }),
      ),
    };
  }

  function createMockOtpProvider() {
    return {
      dispatch: vi.fn().mockResolvedValue({ provider: 'local_dev' }),
    } as unknown as ConfiguredOtpProvider;
  }

  function createMockAudit() {
    return {
      record: vi.fn().mockResolvedValue(undefined),
    } as unknown as AuditService;
  }

  function createMockPassword() {
    return {
      hashPassword: vi.fn().mockResolvedValue('hashed'),
      verifyPassword: vi.fn().mockResolvedValue(true),
    } as unknown as PasswordService;
  }

  function createMockToken() {
    return {
      hashToken: vi.fn().mockImplementation((s: string) => `hashed-${s}`),
      verifyAccessToken: vi.fn(),
      signAccessToken: vi.fn().mockReturnValue({ token: 'access-token', expiresInSeconds: 900 }),
      generateOpaqueRefreshToken: vi.fn().mockReturnValue({ rawToken: 'refresh', tokenHash: 'hashed-refresh' }),
      encryptMfaSecret: vi.fn().mockReturnValue('encrypted'),
      decryptMfaSecret: vi.fn().mockReturnValue('secret'),
      generateBase32Secret: vi.fn().mockReturnValue('JBSWY3DPEHPK3PXP'),
      verifyTotpCode: vi.fn().mockReturnValue(true),
      buildOtpAuthUri: vi.fn().mockReturnValue('otpauth://...'),
    } as unknown as TokenService;
  }

  it('rejects OTP verification when challenge already consumed', async () => {
    const consumedChallenge = { ...otpChallenge, consumedAt: new Date() };
    const mockDb = createMockDb(consumedChallenge);
    const service = new IdentityService(
      mockDb as unknown as PhilpzoDatabase,
      baseEnv,
      createMockOtpProvider(),
      createMockPassword(),
      createMockToken(),
      createMockAudit(),
    );

    await expect(
      service.verifyOtp({ challengeId: 'otp-ch-1', code: '123456', realm: 'customer' }, {}),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('rejects OTP verification when challenge expired', async () => {
    const expiredChallenge = { ...otpChallenge, expiresAt: new Date(Date.now() - 1000) };
    const mockDb = createMockDb(expiredChallenge);
    const service = new IdentityService(
      mockDb as unknown as PhilpzoDatabase,
      baseEnv,
      createMockOtpProvider(),
      createMockPassword(),
      createMockToken(),
      createMockAudit(),
    );

    await expect(
      service.verifyOtp({ challengeId: 'otp-ch-1', code: '123456', realm: 'customer' }, {}),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('increments attempts atomically on failed verification', async () => {
    const mockDb = createMockDb(otpChallenge);
    const service = new IdentityService(
      mockDb as unknown as PhilpzoDatabase,
      baseEnv,
      createMockOtpProvider(),
      createMockPassword(),
      createMockToken(),
      createMockAudit(),
    );

    await expect(
      service.verifyOtp({ challengeId: 'otp-ch-1', code: '000000', realm: 'customer' }, {}),
    ).rejects.toThrow(UnauthorizedException);

    expect(mockDb.update).toHaveBeenCalledWith(expect.anything());
  });

  it('rejects after maxAttempts exceeded', async () => {
    const maxedChallenge = { ...otpChallenge, attempts: 5, maxAttempts: 5 };
    const mockDb = createMockDb(maxedChallenge);
    const service = new IdentityService(
      mockDb as unknown as PhilpzoDatabase,
      baseEnv,
      createMockOtpProvider(),
      createMockPassword(),
      createMockToken(),
      createMockAudit(),
    );

    await expect(
      service.verifyOtp({ challengeId: 'otp-ch-1', code: '123456', realm: 'customer' }, {}),
    ).rejects.toThrow(ForbiddenException);
  });

  it('marks challenge consumed atomically on successful verification', async () => {
    const mockDb = createMockDb(otpChallenge);
    const service = new IdentityService(
      mockDb as unknown as PhilpzoDatabase,
      baseEnv,
      createMockOtpProvider(),
      createMockPassword(),
      createMockToken(),
      createMockAudit(),
    );

    const result = await service.verifyOtp({ challengeId: 'otp-ch-1', code: '123456', realm: 'customer' }, {});
    expect(result.verified).toBe(true);
    expect(mockDb.update).toHaveBeenCalledWith(expect.anything());
  });

  it('uses SELECT FOR UPDATE to prevent concurrent consumption', async () => {
    const mockDb = createMockDb(otpChallenge);
    const service = new IdentityService(
      mockDb as unknown as PhilpzoDatabase,
      baseEnv,
      createMockOtpProvider(),
      createMockPassword(),
      createMockToken(),
      createMockAudit(),
    );

    await service.verifyOtp({ challengeId: 'otp-ch-1', code: '123456', realm: 'customer' }, {});

    expect(mockDb.select).toHaveBeenCalledWith();
    expect(mockDb.forSpy).toHaveBeenCalledWith('update');
  });

  it('protects account recovery with same atomic guarantees', async () => {
    const recoveryChallenge = {
      ...otpChallenge,
      purpose: 'password_reset' as const,
      userId: 'user-1',
    };
    const mockDb = createMockDb(recoveryChallenge);
    const service = new IdentityService(
      mockDb as unknown as PhilpzoDatabase,
      baseEnv,
      createMockOtpProvider(),
      createMockPassword(),
      createMockToken(),
      createMockAudit(),
    );

    const result = await service.confirmAccountRecovery(
      { challengeId: 'otp-ch-1', code: '123456', realm: 'customer', newPassword: 'NewPass!2026' },
      {},
    );
    expect(result).toEqual({ recovered: true });
    expect(mockDb.forSpy).toHaveBeenCalledWith('update');
  });
});
