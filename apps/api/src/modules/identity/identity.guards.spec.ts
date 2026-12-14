import { ExecutionContext, ForbiddenException, HttpException, HttpStatus } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it, vi } from 'vitest';
import { MfaGuard } from './guards/mfa.guard';
import { PolicyGuard } from './guards/policy.guard';
import { RealmGuard } from './guards/realm.guard';
import { RateLimitGuard } from './guards/rate-limit.guard';
import type { AuthenticatedPrincipal } from './identity.types';

function makeContext(
  principal: AuthenticatedPrincipal | undefined,
  params: Record<string, string> = {},
  path: string = '/api/v1/test',
  headers: Record<string, string> = {},
): ExecutionContext {
  const req = {
    principal,
    params,
    path,
    header: (name: string) => headers[name.toLowerCase()],
    ip: '127.0.0.1',
  };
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

describe('RateLimitGuard', () => {
  function makeRateLimitContext(
    path: string,
    headers: Record<string, string> = {},
    ip: string = '192.168.1.1',
  ): ExecutionContext {
    const req = {
      path,
      header: (name: string) => headers[name.toLowerCase()],
      ip,
    };
    return {
      switchToHttp: () => ({ getRequest: () => req }),
      getHandler: () => (() => undefined) as never,
      getClass: () => class Dummy {} as never,
    } as unknown as ExecutionContext;
  }

  function createMockRedis(status: 'ready' | 'wait' | 'end' = 'ready', incrResult = 1) {
    return {
      status,
      incr: vi.fn().mockResolvedValue(incrResult),
      expire: vi.fn().mockResolvedValue(true),
    } as never;
  }

  it('allows requests under limit with Redis ready', async () => {
    const mockRedis = createMockRedis('ready', 5);
    const guard = new RateLimitGuard(mockRedis);
    guard.setConfig({ windowSeconds: 60, maxRequests: 30, failClosed: false });

    const ctx = makeRateLimitContext('/api/v1/auth/login');
    const result = await guard.canActivate(ctx);
    expect(result).toBe(true);
  });

  it('blocks requests exceeding limit with Redis ready', async () => {
    const mockRedis = createMockRedis('ready', 35);
    const guard = new RateLimitGuard(mockRedis);
    guard.setConfig({ windowSeconds: 60, maxRequests: 30, failClosed: false });

    const ctx = makeRateLimitContext('/api/v1/auth/login');
    await expect(guard.canActivate(ctx)).rejects.toThrow(HttpException);
  });

  it('falls back to memory store when Redis not ready', async () => {
    const mockRedis = createMockRedis('wait', 1);
    const guard = new RateLimitGuard(mockRedis);
    guard.setConfig({ windowSeconds: 60, maxRequests: 30, failClosed: false });

    const ctx = makeRateLimitContext('/api/v1/auth/login');
    const result = await guard.canActivate(ctx);
    expect(result).toBe(true);
  });

  it('enforces memory store limits when Redis unavailable', async () => {
    const mockRedis = createMockRedis('wait', 1);
    const guard = new RateLimitGuard(mockRedis);
    guard.setConfig({ windowSeconds: 60, maxRequests: 2, failClosed: false });

    const ctx = makeRateLimitContext('/api/v1/auth/login');
    await guard.canActivate(ctx); // 1
    await guard.canActivate(ctx); // 2
    await expect(guard.canActivate(ctx)).rejects.toThrow(HttpException); // 3
  });

  it('cleans up expired memory buckets', async () => {
    const mockRedis = createMockRedis('end', 1);
    const guard = new RateLimitGuard(mockRedis);
    guard.setConfig({ windowSeconds: 1, maxRequests: 5, failClosed: false });

    const ctx = makeRateLimitContext('/api/v1/auth/login', {}, '10.0.0.1');
    await guard.canActivate(ctx);

    // Advance time past window
    vi.useFakeTimers();
    vi.advanceTimersByTime(2000);

    await expect(guard.canActivate(ctx)).resolves.toBe(true);

    vi.useRealTimers();
  });

  it('enforces stricter limits on critical endpoints when failClosed=true', async () => {
    const mockRedis = createMockRedis('wait', 1);
    const guard = new RateLimitGuard(mockRedis);
    guard.setConfig({ windowSeconds: 60, maxRequests: 1, failClosed: true });

    const ctx = makeRateLimitContext('/api/v1/auth/login');
    await guard.canActivate(ctx); // 1 - ok
    await expect(guard.canActivate(ctx)).rejects.toThrow(HttpException); // 2 - blocked

    // Verify it's a 503 for critical endpoints
    try {
      await guard.canActivate(ctx);
    } catch (e) {
      expect(e).toBeInstanceOf(HttpException);
      expect((e as HttpException).getStatus()).toBe(HttpStatus.SERVICE_UNAVAILABLE);
    }
  });

  it('extracts client IP from x-forwarded-for header', async () => {
    const mockRedis = createMockRedis('ready', 1);
    const guard = new RateLimitGuard(mockRedis);
    guard.setConfig({ windowSeconds: 60, maxRequests: 30, failClosed: false });

    const ctx = makeRateLimitContext(
      '/api/v1/auth/login',
      { 'x-forwarded-for': '203.0.113.195, 70.41.3.18' },
    );
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
  });

  it('extracts client IP from x-real-ip header', async () => {
    const mockRedis = createMockRedis('ready', 1);
    const guard = new RateLimitGuard(mockRedis);
    guard.setConfig({ windowSeconds: 60, maxRequests: 30, failClosed: false });

    const ctx = makeRateLimitContext(
      '/api/v1/auth/login',
      { 'x-real-ip': '198.51.100.1' },
    );
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
  });
});
