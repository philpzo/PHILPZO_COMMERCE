import { Inject, Injectable } from '@nestjs/common';
import type { AuthRealm } from '@philpzo/contracts';
import { schema, type PhilpzoDatabase } from '@philpzo/database';
import { redactSensitiveData } from '@philpzo/observability';
import { and, desc, eq } from 'drizzle-orm';
import { DRIZZLE_DB } from '../../infra/database.module';

export interface AuditEventInput {
  actorUserId?: string | null;
  actorRealm?: AuthRealm | null;
  action: string;
  targetType: string;
  targetId?: string | null;
  realm?: AuthRealm | null;
  vendorId?: string | null;
  correlationId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  metadata?: Record<string, unknown>;
}

@Injectable()
export class AuditService {
  constructor(@Inject(DRIZZLE_DB) private readonly db: PhilpzoDatabase) {}

  async record(input: AuditEventInput, tx?: PhilpzoDatabase): Promise<void> {
    const executor = tx ?? this.db;
    const sanitized = input.metadata
      ? (redactSensitiveData(input.metadata) as Record<string, unknown>)
      : null;

    await executor.insert(schema.auditLogs).values({
      actorUserId: input.actorUserId ?? null,
      actorRealm: input.actorRealm ?? null,
      action: input.action,
      targetType: input.targetType,
      targetId: input.targetId ?? null,
      realm: input.realm ?? null,
      vendorId: input.vendorId ?? null,
      correlationId: input.correlationId ?? null,
      ipAddress: input.ipAddress ?? null,
      userAgent: input.userAgent ?? null,
      metadataRedacted: sanitized,
    });
  }

  async list(params: {
    action?: string;
    actorUserId?: string;
    vendorId?: string;
    limit?: number;
    offset?: number;
  }) {
    const conditions = [];
    if (params.action) {
      conditions.push(eq(schema.auditLogs.action, params.action));
    }
    if (params.actorUserId) {
      conditions.push(eq(schema.auditLogs.actorUserId, params.actorUserId));
    }
    if (params.vendorId) {
      conditions.push(eq(schema.auditLogs.vendorId, params.vendorId));
    }

    const limit = Math.min(Math.max(params.limit ?? 50, 1), 100);
    const offset = Math.max(params.offset ?? 0, 0);

    const rows = await this.db
      .select()
      .from(schema.auditLogs)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(schema.auditLogs.createdAt))
      .limit(limit)
      .offset(offset);

    return { items: rows, limit, offset };
  }
}
