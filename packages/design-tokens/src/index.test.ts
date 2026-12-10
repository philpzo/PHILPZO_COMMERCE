import { describe, expect, it } from 'vitest';
import { PHILPZO_BRAND, PHILPZO_COLORS } from './index';

describe('design-tokens', () => {
  it('exposes confirmed PHILPZO palette and identity', () => {
    expect(PHILPZO_COLORS.burgundy).toBe('#55263A');
    expect(PHILPZO_COLORS.antiqueGold).toBe('#D6A84B');
    expect(PHILPZO_COLORS.warmIvory).toBe('#F3EBDD');
    expect(PHILPZO_COLORS.charcoal).toBe('#34302D');
    expect(PHILPZO_COLORS.white).toBe('#FFFFFF');
    expect(PHILPZO_BRAND.tagline).toBe('THINK BEYOND. CREATE BEYOND.');
  });
});
