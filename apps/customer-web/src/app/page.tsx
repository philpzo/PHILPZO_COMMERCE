import React from 'react';
import { HomeShowcaseClient } from '../components/HomeShowcaseClient';
import type { CategoryNode, PublicProductSummary } from '../lib/catalog-types';

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000/api/v1';

export default async function CustomerHomePage() {
  let categories: CategoryNode[] = [];
  let products: PublicProductSummary[] = [];
  let apiError: string | null = null;

  try {
    const [catRes, prodRes] = await Promise.all([
      fetch(`${API_BASE}/categories`, { cache: 'no-store' }),
      fetch(`${API_BASE}/products?limit=48&sort=newest`, { cache: 'no-store' }),
    ]);

    if (!catRes.ok || !prodRes.ok) {
      apiError = 'Unable to load catalog from API.';
    } else {
      const catJson = (await catRes.json()) as { data?: { items?: CategoryNode[] } };
      const prodJson = (await prodRes.json()) as { data?: { items?: PublicProductSummary[] } };

      const allCategories = catJson.data?.items ?? [];
      const allProducts = prodJson.data?.items ?? [];

      const showcaseCategories = allCategories.filter((c) => !c.isDemo);
      const showcaseProducts = allProducts.filter((p) => !p.isDemo);

      categories = showcaseCategories.length > 0 ? showcaseCategories : allCategories;
      products = showcaseProducts.length > 0 ? showcaseProducts : allProducts;
    }
  } catch {
    apiError = 'Catalog service is currently unreachable.';
  }

  return <HomeShowcaseClient categories={categories} products={products} apiError={apiError} />;
}
