import { describe, expect, it } from 'vitest';
import { PHILPZO_BRAND } from '@philpzo/design-tokens';

describe('customer-web foundation', () => {
  it('resolves shared design tokens', () => {
    expect(PHILPZO_BRAND.productName).toBe('PHILPZO Commerce');
  });
});
