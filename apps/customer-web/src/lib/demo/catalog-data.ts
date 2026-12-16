import { getProductMeta, type CategoryNode, type PublicProductSummary } from '../catalog-types';
import { DEMO_CATEGORIES, DEMO_PRODUCTS } from './demo-data';

export type Brand = PublicProductSummary['brand'];
export type ProductSummary = PublicProductSummary;

export const DEMO_BRANDS: Brand[] = Array.from(
  new Map(DEMO_PRODUCTS.map((p: PublicProductSummary) => [p.brand.id, p.brand])).values(),
);

// Demo helper functions
export function getCategories(): CategoryNode[] {
  return DEMO_CATEGORIES;
}

export function getBrands(): Brand[] {
  return DEMO_BRANDS;
}

export function getProducts(filters?: {
  category?: string;
  brand?: string;
  query?: string;
  limit?: number;
}): ProductSummary[] {
  let products: ProductSummary[] = DEMO_PRODUCTS;

  if (filters?.category) {
    products = products.filter((p: ProductSummary) => p.category.slug === filters.category);
  }

  if (filters?.brand) {
    products = products.filter((p: ProductSummary) => p.brand.slug === filters.brand);
  }

  if (filters?.query) {
    const query = filters.query.toLowerCase();
    products = products.filter((p: ProductSummary) => {
      const rawTags = Array.isArray(p.attributes?.tags) ? p.attributes.tags : [];
      return (
        p.name.toLowerCase().includes(query) ||
        p.description.toLowerCase().includes(query) ||
        rawTags.some((t: unknown) => typeof t === 'string' && t.toLowerCase().includes(query))
      );
    });
  }

  if (filters?.limit) {
    products = products.slice(0, filters.limit);
  }

  return products;
}

export function getProductBySlug(slug: string): ProductSummary | undefined {
  return DEMO_PRODUCTS.find((p: ProductSummary) => p.slug === slug);
}

export function getProductsByCategory(categorySlug: string, limit?: number): ProductSummary[] {
  return getProducts({ category: categorySlug, limit });
}

export function getProductsByBrand(brandSlug: string, limit?: number): ProductSummary[] {
  return getProducts({ brand: brandSlug, limit });
}

export function getFeaturedProducts(limit = 8): ProductSummary[] {
  return DEMO_PRODUCTS.filter((p: ProductSummary) => getProductMeta(p.attributes).rating >= 4.7)
    .sort(
      (a: ProductSummary, b: ProductSummary) =>
        getProductMeta(b.attributes).reviewCount - getProductMeta(a.attributes).reviewCount,
    )
    .slice(0, limit);
}

export function getNewArrivals(limit = 8): ProductSummary[] {
  return [...DEMO_PRODUCTS]
    .sort((a: ProductSummary, b: ProductSummary) => b.id.localeCompare(a.id))
    .slice(0, limit);
}

export function getBestSellers(limit = 8): ProductSummary[] {
  return [...DEMO_PRODUCTS]
    .sort(
      (a: ProductSummary, b: ProductSummary) =>
        getProductMeta(b.attributes).reviewCount - getProductMeta(a.attributes).reviewCount,
    )
    .slice(0, limit);
}

export function getDeals(limit = 8): ProductSummary[] {
  return DEMO_PRODUCTS.filter((p: ProductSummary) => {
    const price = p.lowestOffer?.pricePaise ?? 0;
    const compareAt = p.lowestOffer?.compareAtPricePaise ?? 0;
    return compareAt > price && price > 0;
  })
    .sort((a: ProductSummary, b: ProductSummary) => {
      const priceA = a.lowestOffer?.pricePaise ?? 0;
      const compareA = a.lowestOffer?.compareAtPricePaise ?? 1;
      const priceB = b.lowestOffer?.pricePaise ?? 0;
      const compareB = b.lowestOffer?.compareAtPricePaise ?? 1;
      const discountA = ((compareA - priceA) / compareA) * 100;
      const discountB = ((compareB - priceB) / compareB) * 100;
      return discountB - discountA;
    })
    .slice(0, limit);
}
