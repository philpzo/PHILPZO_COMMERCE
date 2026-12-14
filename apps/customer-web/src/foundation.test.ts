import { describe, expect, it } from 'vitest';
import { PHILPZO_BRAND } from '@philpzo/design-tokens';
import {
  DELIVERY_HUBS,
  formatInr,
  getProductFulfillmentMode,
  getProductMeta,
} from './lib/catalog-types';

describe('customer-web foundation', () => {
  it('resolves shared design tokens', () => {
    expect(PHILPZO_BRAND.productName).toBe('PHILPZO Commerce');
  });

  it('formats paise into Indian Rupee strings cleanly', () => {
    expect(formatInr(3499900)).toBe('₹34,999');
    expect(formatInr(7500)).toBe('₹75');
  });

  it('classifies quick-commerce and marketplace items deterministically', () => {
    expect(
      getProductFulfillmentMode({
        attributes: { fulfillmentMode: 'QUICK' },
        category: { slug: 'groceries-fresh' },
      }),
    ).toBe('QUICK');

    expect(
      getProductFulfillmentMode({
        attributes: {},
        category: { slug: 'dairy-breakfast' },
      }),
    ).toBe('QUICK');

    expect(
      getProductFulfillmentMode({
        attributes: {},
        category: { slug: 'smartphones-5g' },
      }),
    ).toBe('MARKETPLACE');
  });

  it('provides delivery hubs and product metadata defaults', () => {
    expect(DELIVERY_HUBS.length).toBeGreaterThanOrEqual(3);
    const meta = getProductMeta({ rating: 4.9, reviewCount: 1200, highlights: ['Fresh'] });
    expect(meta.rating).toBe(4.9);
    expect(meta.highlights).toEqual(['Fresh']);
  });
});
