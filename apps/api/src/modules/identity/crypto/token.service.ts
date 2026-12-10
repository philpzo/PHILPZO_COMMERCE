import { Inject, Injectable } from '@nestjs/common';
import type { AuthRealm } from '@philpzo/contracts';
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';
import * as jwt from 'jsonwebtoken';
import type { ApiEnv } from '../../../common/env';
import { API_ENV } from '../../../infra/database.module';

export interface AccessTokenClaims {
  sub: string;
  sid: string;
  realm: AuthRealm;
  mfaVerified: boolean;
  jti: string;
  iss: string;
  iat?: number;
  exp?: number;
}

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

@Injectable()
export class TokenService {
  constructor(@Inject(API_ENV) private readonly env: ApiEnv) {}

  signAccessToken(input: {
    userId: string;
    sessionId: string;
    realm: AuthRealm;
    mfaVerified: boolean;
  }): { token: string; expiresInSeconds: number } {
    const payload: AccessTokenClaims = {
      sub: input.userId,
      sid: input.sessionId,
      realm: input.realm,
      mfaVerified: input.mfaVerified,
      jti: randomUUID(),
      iss: this.env.AUTH_ISSUER,
    };

    const token = jwt.sign(payload, this.env.JWT_ACCESS_SECRET, {
      algorithm: 'HS256',
      expiresIn: this.env.JWT_ACCESS_TTL_SECONDS,
    });

    return { token, expiresInSeconds: this.env.JWT_ACCESS_TTL_SECONDS };
  }

  verifyAccessToken(token: string): AccessTokenClaims | null {
    try {
      const decoded = jwt.verify(token, this.env.JWT_ACCESS_SECRET, {
        algorithms: ['HS256'],
        issuer: this.env.AUTH_ISSUER,
      }) as AccessTokenClaims;
      if (!decoded?.sub || !decoded?.sid || !decoded?.realm) {
        return null;
      }
      return decoded;
    } catch {
      return null;
    }
  }

  generateOpaqueRefreshToken(): { rawToken: string; tokenHash: string } {
    const rawToken = randomBytes(48).toString('base64url');
    return { rawToken, tokenHash: this.hashToken(rawToken) };
  }

  hashToken(rawValue: string): string {
    return createHash('sha256').update(rawValue).digest('hex');
  }

  encryptMfaSecret(plainBase32: string): string {
    const key = Buffer.from(this.env.MFA_ENCRYPTION_KEY, 'hex');
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    const encrypted = Buffer.concat([cipher.update(plainBase32, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
  }

  decryptMfaSecret(ciphertext: string): string {
    const [ivHex, tagHex, dataHex] = ciphertext.split(':');
    if (!ivHex || !tagHex || !dataHex) {
      throw new Error('Malformed encrypted MFA secret');
    }
    const key = Buffer.from(this.env.MFA_ENCRYPTION_KEY, 'hex');
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataHex, 'hex')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  }

  generateBase32Secret(byteLength = 20): string {
    const bytes = randomBytes(byteLength);
    let bits = 0;
    let value = 0;
    let output = '';
    for (const byte of bytes) {
      value = (value << 8) | byte;
      bits += 8;
      while (bits >= 5) {
        output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
        bits -= 5;
      }
    }
    if (bits > 0) {
      output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
    }
    return output;
  }

  generateTotpCode(base32Secret: string, timestampMs = Date.now(), stepSeconds = 30): string {
    const key = decodeBase32(base32Secret);
    const counter = Math.floor(timestampMs / 1000 / stepSeconds);
    const counterBuf = Buffer.alloc(8);
    counterBuf.writeBigUInt64BE(BigInt(counter));
    const hmac = createHmac('sha1', key).update(counterBuf).digest();
    const lastByte = hmac[hmac.length - 1] ?? 0;
    const offset = lastByte & 0x0f;
    const binary =
      (((hmac[offset] ?? 0) & 0x7f) << 24) |
      (((hmac[offset + 1] ?? 0) & 0xff) << 16) |
      (((hmac[offset + 2] ?? 0) & 0xff) << 8) |
      ((hmac[offset + 3] ?? 0) & 0xff);
    return String(binary % 1_000_000).padStart(6, '0');
  }

  verifyTotpCode(base32Secret: string, candidateCode: string, timestampMs = Date.now()): boolean {
    if (!/^\d{6}$/.test(candidateCode)) {
      return false;
    }
    const candidateBuf = Buffer.from(candidateCode, 'utf8');
    for (const offsetSteps of [-1, 0, 1]) {
      const expected = this.generateTotpCode(base32Secret, timestampMs + offsetSteps * 30_000);
      const expectedBuf = Buffer.from(expected, 'utf8');
      if (timingSafeEqual(candidateBuf, expectedBuf)) {
        return true;
      }
    }
    return false;
  }

  buildOtpAuthUri(accountLabel: string, base32Secret: string): string {
    const issuer = encodeURIComponent(this.env.AUTH_ISSUER);
    const label = encodeURIComponent(`${this.env.AUTH_ISSUER}:${accountLabel}`);
    return `otpauth://totp/${label}?secret=${base32Secret}&issuer=${issuer}&algorithm=SHA1&digits=6&period=30`;
  }
}

function decodeBase32(input: string): Buffer {
  const normalized = input.toUpperCase().replace(/=+$/, '').replace(/\s+/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];

  for (const ch of normalized) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) {
      throw new Error('Invalid base32 character');
    }
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}
