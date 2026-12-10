import { ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { loadApiEnv } from '../../common/env';
import { AuditService } from '../audit/audit.service';
import { PasswordService } from './crypto/password.service';
import { TokenService } from './crypto/token.service';
import { IdentityService } from './identity.service';
import type { AuthenticatedPrincipal } from './identity.types';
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

function createServiceWithMockAudit() {
  const mockDb = {
    insert: vi.fn().mockReturnValue({ values: vi.fn().mockResolvedValue(undefined) }),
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
  permissions: new Set(['admin:refund:approve']),
  vendorIds: new Set(),
  locationIds: new Set(),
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
});
