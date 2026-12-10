import { describe, expect, it } from 'vitest';
import { AUTH_REALMS } from '@philpzo/contracts';

describe('admin-console foundation', () => {
  it('recognizes isolated admin realm', () => {
    expect(AUTH_REALMS).toContain('admin');
  });
});
