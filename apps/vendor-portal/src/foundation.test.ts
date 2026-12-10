import { describe, expect, it } from 'vitest';
import { PHILPZO_COLORS } from '@philpzo/design-tokens';

describe('vendor-portal foundation', () => {
  it('uses official burgundy anchor token', () => {
    expect(PHILPZO_COLORS.burgundy).toBe('#55263A');
  });
});
