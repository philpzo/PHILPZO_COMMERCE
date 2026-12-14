import React from 'react';
import { CatalogGridClient } from '../../components/CatalogGridClient';
import type { FulfillmentMode, PublicProductSummary } from '../../lib/catalog-types';

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000/api/v1';

export default async function CatalogListingPage(props: {
  searchParams: Promise<{
    q?: string;
    category?: string;
    brand?: string;
    sort?: string;
    mode?: string;
  }>;
}) {
  const sp = await props.searchParams;
  const q = sp.q?.trim() ?? '';
  const category = sp.category?.trim() ?? '';
  const brand = sp.brand?.trim() ?? '';
  const sort = sp.sort?.trim() || 'newest';
  const rawMode = sp.mode?.trim().toUpperCase();
  const initialMode: 'ALL' | FulfillmentMode =
    rawMode === 'QUICK' || rawMode === 'MARKETPLACE' ? rawMode : 'ALL';

  let categories: Array<{ id: string; slug: string; name: string; isDemo?: boolean }> = [];
  let brands: Array<{ id: string; slug: string; name: string; isDemo?: boolean }> = [];
  let products: PublicProductSummary[] = [];
  let errorMsg: string | null = null;

  try {
    const qs = new URLSearchParams();
    if (q) qs.set('q', q);
    if (category) qs.set('category', category);
    if (brand) qs.set('brand', brand);
    qs.set('sort', sort === 'name_asc' || sort === 'name_desc' ? sort : 'newest');
    qs.set('limit', '48');

    const [catRes, brandRes, prodRes] = await Promise.all([
      fetch(`${API_BASE}/categories`, { cache: 'no-store' }),
      fetch(`${API_BASE}/brands`, { cache: 'no-store' }),
      fetch(`${API_BASE}/products?${qs.toString()}`, { cache: 'no-store' }),
    ]);

    if (!catRes.ok || !brandRes.ok || !prodRes.ok) {
      errorMsg = 'Failed to retrieve catalog listings from API.';
    } else {
      const catJson = (await catRes.json()) as {
        data?: { flat?: Array<{ id: string; slug: string; name: string; isDemo?: boolean }> };
      };
      const brandJson = (await brandRes.json()) as {
        data?: { items?: Array<{ id: string; slug: string; name: string; isDemo?: boolean }> };
      };
      const prodJson = (await prodRes.json()) as {
        data?: { items?: PublicProductSummary[] };
      };

      const allCats = catJson.data?.flat ?? [];
      const allBrands = brandJson.data?.items ?? [];
      const allProds = prodJson.data?.items ?? [];

      const nonDemoCats = allCats.filter((c) => !c.isDemo);
      const nonDemoBrands = allBrands.filter((b) => !b.isDemo);
      const nonDemoProds = q ? allProds : allProds.filter((p) => !p.isDemo);

      categories = nonDemoCats.length > 0 && !category ? nonDemoCats : allCats;
      brands = nonDemoBrands.length > 0 && !brand ? nonDemoBrands : allBrands;
      products = nonDemoProds.length > 0 ? nonDemoProds : allProds;
    }
  } catch {
    errorMsg = 'Catalog service is unreachable.';
  }

  return (
    <CatalogGridClient
      initialProducts={products}
      categories={categories}
      brands={brands}
      initialQuery={q}
      initialCategory={category}
      initialBrand={brand}
      initialMode={initialMode}
      initialSort={sort}
      errorMsg={errorMsg}
    />
  );
}
