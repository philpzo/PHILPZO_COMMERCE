export type FulfillmentMode = 'QUICK' | 'MARKETPLACE';

export interface DeliveryHub {
  id: string;
  city: string;
  pincode: string;
  hubName: string;
  etaMins: number;
  capacityLabel: string;
}

export const DELIVERY_HUBS: DeliveryHub[] = [
  {
    id: 'blr-indiranagar',
    city: 'Bengaluru',
    pincode: '560001',
    hubName: 'Indiranagar Dark Store',
    etaMins: 12,
    capacityLabel: 'High Availability · 4 Slots Open',
  },
  {
    id: 'bom-fort',
    city: 'Mumbai',
    pincode: '400001',
    hubName: 'Fort Express Hub',
    etaMins: 15,
    capacityLabel: 'Normal Capacity · Express Active',
  },
  {
    id: 'del-cp',
    city: 'New Delhi',
    pincode: '110001',
    hubName: 'Connaught Place Pod',
    etaMins: 14,
    capacityLabel: 'High Availability · Chilled Active',
  },
  {
    id: 'hyd-banjara',
    city: 'Hyderabad',
    pincode: '500001',
    hubName: 'Banjara Hills Hub',
    etaMins: 16,
    capacityLabel: 'Normal Capacity · Express Active',
  },
];

export interface CategoryNode {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  isDemo: boolean;
  children: CategoryNode[];
}

export interface ProductOfferSummary {
  offerId: string;
  variantId: string;
  pricePaise: number;
  formattedPriceInr: string;
  compareAtPricePaise: number | null;
  formattedCompareAtInr: string | null;
  savingsPaise: number;
  discountPercent: number;
  vendorName: string;
  dispatchHandlingDays: number | null;
}

export interface PublicProductSummary {
  id: string;
  slug: string;
  name: string;
  description: string;
  attributes?: Record<string, unknown>;
  isDemo: boolean;
  demoLabel: string | null;
  category: { id: string; slug: string; name: string };
  brand: { id: string; slug: string; name: string; isDemo: boolean };
  variantCount: number;
  defaultVariant?: {
    id: string;
    sku: string;
    title: string;
    attributes: Record<string, unknown>;
  } | null;
  offerCount?: number;
  lowestOffer?: ProductOfferSummary | null;
  primaryMedia: { id: string; altText: string; url?: string } | null;
}

export interface CartItem {
  key: string; // `${variantId}:${offerId}`
  productId: string;
  productSlug: string;
  productName: string;
  brandName: string;
  variantId: string;
  variantTitle: string;
  offerId: string;
  vendorName: string;
  pricePaise: number;
  compareAtPricePaise: number | null;
  fulfillmentMode: FulfillmentMode;
  mediaId: string | null;
  quantity: number;
}

export const QUICK_CATEGORY_SLUGS = new Set([
  'groceries-fresh',
  'dairy-breakfast',
  'snacks-beverages',
]);

export function formatInr(paise: number): string {
  const rupees = Math.round(paise / 100);
  return `₹${rupees.toLocaleString('en-IN')}`;
}

export function getProductFulfillmentMode(product: {
  attributes?: Record<string, unknown>;
  category?: { slug: string };
}): FulfillmentMode {
  const raw = product.attributes?.fulfillmentMode;
  if (raw === 'QUICK' || raw === 'MARKETPLACE') {
    return raw;
  }
  if (product.category && QUICK_CATEGORY_SLUGS.has(product.category.slug)) {
    return 'QUICK';
  }
  return 'MARKETPLACE';
}

export function getProductMeta(attributes?: Record<string, unknown>) {
  const attrs = attributes ?? {};
  const rating = typeof attrs.rating === 'number' ? attrs.rating : 4.6;
  const reviewCount = typeof attrs.reviewCount === 'number' ? attrs.reviewCount : 420;
  const badge = typeof attrs.badge === 'string' ? attrs.badge : null;
  const etaText = typeof attrs.etaText === 'string' ? attrs.etaText : null;
  const highlights = Array.isArray(attrs.highlights)
    ? attrs.highlights.filter((h): h is string => typeof h === 'string')
    : [];

  return { rating, reviewCount, badge, etaText, highlights };
}

export const INTERNAL_ATTRIBUTE_KEYS = new Set([
  'fulfillmentMode',
  'etaText',
  'rating',
  'reviewCount',
  'highlights',
  'badge',
]);
