import { describe, expect, it } from 'vitest';
import { loadApiEnv } from '../../common/env';
import { PasswordService } from './crypto/password.service';
import { TokenService } from './crypto/token.service';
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

describe('Identity cryptography & adapters', () => {
  it('hashes and verifies passwords with Argon2id', async () => {
    const pw = new PasswordService();
    const hashed = await pw.hashPassword('StrongPass!2026');
    expect(hashed.startsWith('$argon2id$')).toBe(true);
    expect(await pw.verifyPassword(hashed, 'StrongPass!2026')).toBe(true);
    expect(await pw.verifyPassword(hashed, 'WrongPass!2026')).toBe(false);
    expect(await pw.verifyPassword(null, 'StrongPass!2026')).toBe(false);
  });

  it('signs and verifies short-lived realm-scoped access JWTs', () => {
    const tokens = new TokenService(testEnv);
    const { token } = tokens.signAccessToken({
      userId: '11111111-1111-1111-1111-111111111111',
      sessionId: '22222222-2222-2222-2222-222222222222',
      realm: 'vendor',
      mfaVerified: false,
    });

    const claims = tokens.verifyAccessToken(token);
    expect(claims?.realm).toBe('vendor');
    expect(claims?.mfaVerified).toBe(false);
    expect(tokens.verifyAccessToken(token + 'tampered')).toBeNull();
  });

  it('encrypts/decrypts TOTP secrets with AES-256-GCM and verifies RFC 6238 TOTP', () => {
    const tokens = new TokenService(testEnv);
    const secret = tokens.generateBase32Secret();
    const encrypted = tokens.encryptMfaSecret(secret);
    expect(encrypted).not.toContain(secret);
    expect(tokens.decryptMfaSecret(encrypted)).toBe(secret);

    const nowMs = 1_700_000_000_000;
    const code = tokens.generateTotpCode(secret, nowMs);
    expect(tokens.verifyTotpCode(secret, code, nowMs)).toBe(true);
    expect(tokens.verifyTotpCode(secret, '000000', nowMs)).toBe(false);
  });

  it('blocks local_dev OTP provider in production', async () => {
    const prodLikeEnv = { ...testEnv, NODE_ENV: 'production' as const };
    const provider = new ConfiguredOtpProvider(prodLikeEnv);
    await expect(
      provider.dispatch({
        challengeId: 'ch-1',
        channel: 'email',
        destination: 'user@example.com',
        realm: 'customer',
        purpose: 'login',
        code: '123456',
      }),
    ).rejects.toThrow();
  });
});
