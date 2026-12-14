import { Inject, Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { createStructuredLogger } from '@philpzo/observability';
import { schema, type PhilpzoDatabase } from '@philpzo/database';
import { eq, and, lt, isNull } from 'drizzle-orm';
import { DRIZZLE_DB } from '../../infra/database.module';

const logger = createStructuredLogger('philpzo-outbox-publisher');

export interface OutboxEvent {
  id: string;
  aggregateType: string;
  aggregateId: string;
  eventType: string;
  payload: Record<string, unknown>;
  correlationId: string | null;
  attempts: number;
  availableAt: Date;
}

@Injectable()
export class OutboxPublisher implements OnModuleInit, OnModuleDestroy {
  private readonly pollIntervalMs = 2000;
  private readonly maxAttempts = 10;
  private readonly batchSize = 100;
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(@Inject(DRIZZLE_DB) private readonly db: PhilpzoDatabase) {}

  async onModuleInit(): Promise<void> {
    this.startPolling();
  }

  async onModuleDestroy(): Promise<void> {
    this.stopPolling();
  }

  private startPolling(): void {
    if (this.timer) {
      return;
    }
    this.running = true;
    this.timer = setInterval(() => {
      void this.processBatch();
    }, this.pollIntervalMs);
    this.timer.unref?.();
    // Process immediately on startup
    this.processBatch().catch((err) => {
      logger.error('Initial outbox batch processing failed', {
        error: err instanceof Error ? err.message : String(err),
      });
    });
  }

  private stopPolling(): void {
    this.running = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private async processBatch(): Promise<void> {
    if (!this.running) {
      return;
    }

    try {
      const now = new Date();
      const events = await this.db
        .select()
        .from(schema.outboxEvents)
        .where(
          and(
            eq(schema.outboxEvents.status, 'PENDING'),
            lt(schema.outboxEvents.availableAt, now),
            isNull(schema.outboxEvents.publishedAt),
          ),
        )
        .orderBy(schema.outboxEvents.availableAt)
        .limit(this.batchSize);

      if (events.length === 0) {
        return;
      }

      logger.info('Processing outbox batch', { count: events.length });

      for (const event of events) {
        await this.processEvent(event);
      }
    } catch (err) {
      logger.error('Outbox batch processing error', {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  private async processEvent(event: OutboxEvent): Promise<void> {
    // Update status to PROCESSING atomically
    const [claimed] = await this.db
      .update(schema.outboxEvents)
      .set({
        status: 'PROCESSING',
        attempts: event.attempts + 1,
      })
      .where(
        and(
          eq(schema.outboxEvents.id, event.id),
          eq(schema.outboxEvents.status, 'PENDING'),
        ),
      )
      .returning({ id: schema.outboxEvents.id });

    if (!claimed) {
      // Another worker claimed it or status changed
      return;
    }

    try {
      // TODO: Replace with actual event bus / message broker integration
      // For now, log the event as "published" to demonstrate the flow
      logger.info('Outbox event published', {
        eventId: event.id,
        aggregateType: event.aggregateType,
        aggregateId: event.aggregateId,
        eventType: event.eventType,
        correlationId: event.correlationId,
        attempt: event.attempts + 1,
      });

      // Mark as published
      await this.db
        .update(schema.outboxEvents)
        .set({
          status: 'PUBLISHED',
          publishedAt: new Date(),
        })
        .where(eq(schema.outboxEvents.id, event.id));

    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      logger.error('Outbox event processing failed', {
        eventId: event.id,
        error: errorMsg,
        attempt: event.attempts + 1,
      });

      if (event.attempts + 1 >= this.maxAttempts) {
        // Move to dead letter
        await this.db
          .update(schema.outboxEvents)
          .set({
            status: 'DEAD_LETTER',
          })
          .where(eq(schema.outboxEvents.id, event.id));
      } else {
        // Reset to PENDING for retry with backoff
        const backoffMs = Math.min(1000 * Math.pow(2, event.attempts), 60_000);
        const nextAvailable = new Date(Date.now() + backoffMs);
        await this.db
          .update(schema.outboxEvents)
          .set({
            status: 'PENDING',
            availableAt: nextAvailable,
          })
          .where(eq(schema.outboxEvents.id, event.id));
      }
    }
  }
}