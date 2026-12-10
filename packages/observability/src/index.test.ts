import { describe, expect, it } from 'vitest';
import { redactSensitiveData } from './index.js';

describe('observability redaction', () => {
  it('redacts sensitive auth, OTP, secret, and KYC keys recursively', () => {
    const sanitized = redactSensitiveData({
      authorization: 'Bearer secret-jwt',
      password: 'Password123!',
      nested: {
        otp_code: '123456',
        refreshToken: 'tok-xyz',
        totpSecret: 'BASE32SECRET',
        kycNumber: 'ABCDE1234F',
        safeField: 'visible',
      },
    }) as Record<string, unknown>;

    expect(sanitized.authorization).toBe('[REDACTED]');
    expect(sanitized.password).toBe('[REDACTED]');
    const nested = sanitized.nested as Record<string, unknown>;
    expect(nested.otp_code).toBe('[REDACTED]');
    expect(nested.refreshToken).toBe('[REDACTED]');
    expect(nested.totpSecret).toBe('[REDACTED]');
    expect(nested.kycNumber).toBe('[REDACTED]');
    expect(nested.safeField).toBe('visible');
  });
});
