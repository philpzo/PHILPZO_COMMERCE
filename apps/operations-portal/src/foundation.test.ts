import { describe, expect, it } from 'vitest';
import { AUTH_REALMS } from '@philpzo/contracts';

describe('operations-portal foundation', () => {
  it('recognizes isolated operations realm', () => {
    expect(AUTH_REALMS).toContain('operations');
  });
});
