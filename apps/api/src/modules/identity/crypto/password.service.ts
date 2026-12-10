import { Injectable } from '@nestjs/common';
import { hash, verify } from '@node-rs/argon2';

// Argon2id enum value is 2 in @node-rs/argon2 (kept literal to satisfy isolatedModules)
const ARGON2ID_ALGORITHM = 2 as const;

// Precomputed dummy Argon2id hash used when an account does not exist to mitigate timing side-channels
const DUMMY_HASH_PROMISE = hash('philpzo-dummy-timing-guard', {
  algorithm: ARGON2ID_ALGORITHM,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
});

@Injectable()
export class PasswordService {
  async hashPassword(plainPassword: string): Promise<string> {
    return hash(plainPassword, {
      algorithm: ARGON2ID_ALGORITHM,
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
    });
  }

  async verifyPassword(
    passwordHash: string | null | undefined,
    plainPassword: string,
  ): Promise<boolean> {
    if (!passwordHash) {
      const dummy = await DUMMY_HASH_PROMISE;
      await verify(dummy, plainPassword).catch(() => false);
      return false;
    }
    try {
      return await verify(passwordHash, plainPassword);
    } catch {
      return false;
    }
  }
}
