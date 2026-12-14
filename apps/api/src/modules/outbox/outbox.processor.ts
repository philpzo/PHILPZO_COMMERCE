import { Injectable } from '@nestjs/common';
import { createStructuredLogger } from '@philpzo/observability';
import { type PhilpzoDatabase } from '@philpzo/database';

const logger = createStructuredLogger('philpzo-outbox-processor');

export interface OutboxEventHandler {
  eventType: string;
  handle(event: { id: string; payload: Record<string, unknown>; aggregateType: string; aggregateId: string }): Promise<void>;
}

@Injectable()
export class OutboxProcessor {
  private handlers = new Map<string, OutboxEventHandler[]>();

  registerHandler(handler: OutboxEventHandler): void {
    const existing = this.handlers.get(handler.eventType) ?? [];
    existing.push(handler);
    this.handlers.set(handler.eventType, existing);
  }

  async processEvent(
    event: { id: string; eventType: string; payload: Record<string, unknown>; aggregateType: string; aggregateId: string },
    _db?: PhilpzoDatabase,
  ): Promise<void> {
    const handlers = this.handlers.get(event.eventType) ?? [];
    if (handlers.length === 0) {
      logger.info('No handlers registered for outbox event type', { eventType: event.eventType });
      return;
    }

    for (const handler of handlers) {
      try {
        await handler.handle({
          id: event.id,
          payload: event.payload,
          aggregateType: event.aggregateType,
          aggregateId: event.aggregateId,
        });
      } catch (err) {
        logger.error('Outbox event handler failed', {
          eventId: event.id,
          eventType: event.eventType,
          handler: handler.constructor?.name ?? 'anonymous',
          error: err instanceof Error ? err.message : String(err),
        });
        throw err;
      }
    }
  }
}

// ============================================================
// Built-in handlers for core domain events
// ============================================================

@Injectable()
export class CatalogEventHandler implements OutboxEventHandler {
  eventType = 'CATALOG_PRODUCT_APPROVED';

  async handle(event: { payload: Record<string, unknown> }): Promise<void> {
    // Meilisearch indexing would happen here via CatalogSearchAdapter
    logger.info('Catalog product approved event processed', { productId: event.payload.productId });
  }
}

@Injectable()
export class VendorEventHandler implements OutboxEventHandler {
  eventType = 'VENDOR_APPLICATION_APPROVED';

  async handle(event: { payload: Record<string, unknown> }): Promise<void> {
    logger.info('Vendor application approved event processed', { vendorId: event.payload.vendorId });
  }
}

@Injectable()
export class OfferEventHandler implements OutboxEventHandler {
  eventType = 'VENDOR_OFFER_APPROVED';

  async handle(event: { payload: Record<string, unknown> }): Promise<void> {
    logger.info('Vendor offer approved event processed', { offerId: event.payload.offerId });
  }
}

@Injectable()
export class AuditEventHandler implements OutboxEventHandler {
  eventType = 'AUTH_REGISTER';

  async handle(event: { payload: Record<string, unknown> }): Promise<void> {
    logger.info('User registration audit event processed', { userId: event.payload.userId });
  }
}