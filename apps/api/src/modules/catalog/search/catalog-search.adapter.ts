import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { createStructuredLogger } from '@philpzo/observability';
import type { ApiEnv } from '../../../common/env';
import { API_ENV } from '../../../infra/database.module';

export interface IndexedCatalogDocument {
  id: string;
  slug: string;
  name: string;
  description: string;
  categorySlug: string;
  categoryName: string;
  brandSlug: string;
  brandName: string;
  searchKeywords: string;
  isDemo: boolean;
  demoLabel: string | null;
  createdAt: string;
}

export interface SearchQueryResult {
  backend: 'meilisearch' | 'postgres_fallback';
  hitIds: string[] | null;
}

const logger = createStructuredLogger('philpzo-catalog-search');
const INDEX_NAME = 'philpzo_catalog_public';

@Injectable()
export class CatalogSearchAdapter implements OnModuleInit {
  constructor(@Inject(API_ENV) private readonly env: ApiEnv) {}

  async onModuleInit(): Promise<void> {
    if (this.env.SEARCH_PROVIDER === 'meilisearch' && this.env.MEILISEARCH_URL) {
      await this.configureIndexSettings();
    }
  }

  private async configureIndexSettings(): Promise<void> {
    try {
      const res = await fetch(`${this.env.MEILISEARCH_URL}/indexes/${INDEX_NAME}/settings`, {
        method: 'PATCH',
        headers: this.getHeaders(),
        body: JSON.stringify({
          filterableAttributes: ['categorySlug', 'brandSlug', 'isDemo'],
          sortableAttributes: ['createdAt', 'pricePaise'],
          searchableAttributes: ['name', 'description', 'searchKeywords', 'categoryName', 'brandName'],
        }),
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) {
        logger.warn('Failed to configure Meilisearch index settings', {
          status: res.status,
        });
      }
    } catch (err) {
      logger.warn('Meilisearch settings configuration skipped; will retry on next operation', {
        reason: err instanceof Error ? err.message : 'unknown',
      });
    }
  }

  private getHeaders(): Record<string, string> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.env.MEILISEARCH_MASTER_KEY) {
      headers.Authorization = `Bearer ${this.env.MEILISEARCH_MASTER_KEY}`;
    }
    return headers;
  }

  async indexApprovedProduct(doc: IndexedCatalogDocument): Promise<{ synced: boolean }> {
    if (this.env.SEARCH_PROVIDER !== 'meilisearch' || !this.env.MEILISEARCH_URL) {
      return { synced: false };
    }

    try {
      const res = await fetch(`${this.env.MEILISEARCH_URL}/indexes/${INDEX_NAME}/documents`, {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify([doc]),
        signal: AbortSignal.timeout(1200),
      });
      return { synced: res.ok };
    } catch (err) {
      logger.warn('Meilisearch unreachable during index sync; canonical DB remains authoritative', {
        productId: doc.id,
        reason: err instanceof Error ? err.message : 'unknown',
      });
      return { synced: false };
    }
  }

  async removeProduct(productId: string): Promise<{ removed: boolean }> {
    if (this.env.SEARCH_PROVIDER !== 'meilisearch' || !this.env.MEILISEARCH_URL) {
      return { removed: false };
    }

    try {
      const res = await fetch(
        `${this.env.MEILISEARCH_URL}/indexes/${INDEX_NAME}/documents/${encodeURIComponent(productId)}`,
        {
          method: 'DELETE',
          headers: this.getHeaders(),
          signal: AbortSignal.timeout(1200),
        },
      );
      return { removed: res.ok };
    } catch {
      return { removed: false };
    }
  }

  async rebuildIndex(docs: IndexedCatalogDocument[]): Promise<{
    backend: 'meilisearch' | 'postgres_fallback';
    indexedCount: number;
  }> {
    if (this.env.SEARCH_PROVIDER !== 'meilisearch' || !this.env.MEILISEARCH_URL) {
      return { backend: 'postgres_fallback', indexedCount: 0 };
    }

    try {
      await fetch(`${this.env.MEILISEARCH_URL}/indexes/${INDEX_NAME}/documents`, {
        method: 'DELETE',
        headers: this.getHeaders(),
        signal: AbortSignal.timeout(1200),
      });
      if (docs.length === 0) {
        return { backend: 'meilisearch', indexedCount: 0 };
      }
      const res = await fetch(`${this.env.MEILISEARCH_URL}/indexes/${INDEX_NAME}/documents`, {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify(docs),
        signal: AbortSignal.timeout(2500),
      });
      if (!res.ok) {
        return { backend: 'postgres_fallback', indexedCount: 0 };
      }
      return { backend: 'meilisearch', indexedCount: docs.length };
    } catch {
      return { backend: 'postgres_fallback', indexedCount: 0 };
    }
  }

  async searchPublicIds(params: {
    q: string;
    categorySlug?: string;
    brandSlug?: string;
    limit: number;
  }): Promise<SearchQueryResult> {
    if (this.env.SEARCH_PROVIDER !== 'meilisearch' || !this.env.MEILISEARCH_URL) {
      return { backend: 'postgres_fallback', hitIds: null };
    }

    try {
      const filters: string[] = [];
      if (params.categorySlug) {
        filters.push(`categorySlug = "${params.categorySlug.replace(/"/g, '')}"`);
      }
      if (params.brandSlug) {
        filters.push(`brandSlug = "${params.brandSlug.replace(/"/g, '')}"`);
      }

      const res = await fetch(`${this.env.MEILISEARCH_URL}/indexes/${INDEX_NAME}/search`, {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify({
          q: params.q,
          limit: params.limit,
          ...(filters.length > 0 ? { filter: filters.join(' AND ') } : {}),
        }),
        signal: AbortSignal.timeout(1000),
      });

      if (!res.ok) {
        return { backend: 'postgres_fallback', hitIds: null };
      }
      const json = (await res.json()) as { hits?: Array<{ id: string }> };
      return {
        backend: 'meilisearch',
        hitIds: (json.hits ?? []).map((h) => h.id),
      };
    } catch {
      return { backend: 'postgres_fallback', hitIds: null };
    }
  }
}
