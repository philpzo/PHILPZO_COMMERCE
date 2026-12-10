import { describe, expect, it } from 'vitest';
import { loadApiEnv } from '../../common/env';
import { HealthController } from './health.controller';

describe('HealthController & env validation', () => {
  it('returns liveness payload', () => {
    const mockPool = {} as never;
    const mockRedis = {} as never;
    const controller = new HealthController(mockPool, mockRedis);
    const result = controller.getHealth();
    expect(result.status).toBe('ok');
    expect(result.service).toBe('philpzo-api');
  });

  it('blocks simulated adapters in production env', () => {
    expect(() =>
      loadApiEnv({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
        JWT_ACCESS_SECRET: 'a'.repeat(32),
        JWT_REFRESH_SECRET: 'b'.repeat(32),
        MFA_ENCRYPTION_KEY: '0'.repeat(64),
        OTP_PROVIDER: 'local_dev',
        PAYMENT_GATEWAY_PROVIDER: 'simulated_local',
      }),
    ).toThrow(/forbidden in production/);
  });
});
