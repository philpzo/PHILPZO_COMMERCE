import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it } from 'vitest';
import { MfaGuard } from './guards/mfa.guard';
import { PolicyGuard } from './guards/policy.guard';
import { RealmGuard } from './guards/realm.guard';
import type { AuthenticatedPrincipal } from './identity.types';

function makeContext(
  principal: AuthenticatedPrincipal | undefined,
  params: Record<string, string> = {},
): ExecutionContext {
  const req = { principal, params };
  return {
    switchToHttp: () => ({ getRequest: () => req }),
    getHandler: () => (() => undefined) as never,
    getClass: () => class Dummy {} as never,
  } as unknown as ExecutionContext;
}

const baseCustomer: AuthenticatedPrincipal = {
  userId: 'u-1',
  sessionId: 's-1',
  realm: 'customer',
  email: 'cust@example.com',
  phone: null,
  fullName: 'Cust',
  status: 'ACTIVE',
  mfaVerified: false,
  roles: [],
  scopedPermissions: [],
  globalPermissions: new Set(['me:read']),
  vendorIds: new Set(),
  locationIds: new Set(),
};

describe('Identity Guards (Realm, MFA, Policy)', () => {
  it('RealmGuard blocks cross-realm access', () => {
    const reflector = { getAllAndOverride: () => ['vendor'] } as unknown as Reflector;
    const guard = new RealmGuard(reflector);
    expect(() => guard.canActivate(makeContext(baseCustomer))).toThrow(ForbiddenException);
  });

  it('MfaGuard blocks admin operations without mfaVerified=true', () => {
    const reflector = { getAllAndOverride: () => true } as unknown as Reflector;
    const guard = new MfaGuard(reflector);
    expect(() => guard.canActivate(makeContext({ ...baseCustomer, realm: 'admin' }))).toThrow(
      ForbiddenException,
    );
    expect(
      guard.canActivate(makeContext({ ...baseCustomer, realm: 'admin', mfaVerified: true })),
    ).toBe(true);
  });

  it('PolicyGuard enforces RBAC permissions and vendor/location tenant isolation', () => {
    const reflector = {
      getAllAndOverride: (key: string) => {
        if (key === 'philpzo:permissions') return ['vendor:profile:read'];
        if (key === 'philpzo:vendor_scope_param') return 'vendorId';
        return undefined;
      },
    } as unknown as Reflector;

    const guard = new PolicyGuard(reflector);
    const vendorA: AuthenticatedPrincipal = {
      ...baseCustomer,
      realm: 'vendor',
      globalPermissions: new Set(),
      scopedPermissions: [
        {
          permission: 'vendor:profile:read',
          sourceRoleKey: 'vendor_owner',
          scopeType: 'VENDOR',
          scopeId: 'vendor-a',
        },
      ],
      vendorIds: new Set(['vendor-a']),
    };

    expect(guard.canActivate(makeContext(vendorA, { vendorId: 'vendor-a' }))).toBe(true);
    expect(() => guard.canActivate(makeContext(vendorA, { vendorId: 'vendor-b' }))).toThrow(
      ForbiddenException,
    );
  });
});
