import { Injectable } from '@nestjs/common';
import type { GenerateManifestRequest, GenerateManifestResponse } from './courier-adapter.interface';
import { CourierAdapterFactory } from './courier-adapter.factory';
import { schema } from '@philpzo/database';
import { and, eq, gte, lt } from 'drizzle-orm';
import { DRIZZLE_DB } from '../../infra/database.module';
import { AuditService } from '../audit/audit.service';

@Injectable()
export class ManifestService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: any,
    @Inject(CourierAdapterFactory) private readonly adapterFactory: CourierAdapterFactory,
    @Inject(AuditService) private readonly auditService: AuditService,
  ) {}

  async generateDailyManifest(
    principal: any,
    courierAccountId: string,
    date: string, // YYYY-MM-DD
  ): Promise<GenerateManifestResponse> {
    // Get all shipments for this courier account scheduled for pickup on this date
    const startOfDay = new Date(`${date}T00:00:00.000Z`);
    const endOfDay = new Date(`${date}T23:59:59.999Z`);

    const shipments = await this.db
      .select()
      .from(schema.shipments)
      .where(
        and(
          eq(schema.shipments.courierAccountId, courierAccountId),
          eq(schema.shipments.status, 'PICKUP_SCHEDULED'),
          gte(schema.shipments.pickupScheduledAt, startOfDay),
          lt(schema.shipments.pickupScheduledAt, endOfDay),
        ),
      );

    const awbNumbers = shipments.map((s) => s.awbNumber).filter((a) => a);

    if (awbNumbers.length === 0) {
      return {
        success: false,
        error: 'No shipments found for manifest generation',
      };
    }

    // Get adapter for this courier account
    const adapter = await this.adapterFactory.getAdapterForAccount(courierAccountId);

    const request: GenerateManifestRequest = {
      courierAccountId,
      date,
      awbNumbers,
    };

    const result = await adapter.generateManifest(request);

    // Audit log
    await this.auditService.record({
      actorUserId: principal.userId,
      actorRealm: principal.realm,
      action: 'MANIFEST_GENERATED',
      targetType: 'manifest',
      targetId: null,
      realm: principal.realm,
      correlationId: `manifest-${courierAccountId}-${date}`,
      ipAddress: principal.ipAddress,
      userAgent: principal.userAgent,
      metadata: { courierAccountId, date, awbCount: awbNumbers.length, success: result.success },
    });

    return result;
  }

  async generateManifestForAwbs(
    principal: any,
    courierAccountId: string,
    date: string,
    awbNumbers: string[],
  ): Promise<GenerateManifestResponse> {
    const adapter = await this.adapterFactory.getAdapterForAccount(courierAccountId);

    const request: GenerateManifestRequest = {
      courierAccountId,
      date,
      awbNumbers,
    };

    const result = await adapter.generateManifest(request);

    await this.auditService.record({
      actorUserId: principal.userId,
      actorRealm: principal.realm,
      action: 'MANIFEST_GENERATED',
      targetType: 'manifest',
      targetId: null,
      realm: principal.realm,
      correlationId: `manifest-${courierAccountId}-${date}`,
      ipAddress: principal.ipAddress,
      userAgent: principal.userAgent,
      metadata: { courierAccountId, date, awbCount: awbNumbers.length, success: result.success },
    });

    return result;
  }

  async getPendingPickups(courierAccountId: string, date: string): Promise<any[]> {
    const startOfDay = new Date(`${date}T00:00:00.000Z`);
    const endOfDay = new Date(`${date}T23:59:59.999Z`);

    return this.db
      .select()
      .from(schema.shipments)
      .where(
        and(
          eq(schema.shipments.courierAccountId, courierAccountId),
          eq(schema.shipments.status, 'PICKUP_SCHEDULED'),
          gte(schema.shipments.pickupScheduledAt, startOfDay),
          lt(schema.shipments.pickupScheduledAt, endOfDay),
        ),
      );
  }
}