import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  GenerateLabelDto,
  BulkGenerateLabelsDto,
  VoidLabelDto,
  GetLabelsDto,
  ShippingLabelDto,
} from '@philpzo/contracts';
import { schema, type PhilpzoDatabase } from '@philpzo/database';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { DRIZZLE_DB } from '../../infra/database.module';
import { AuditService } from '../audit/audit.service';
import type { ShippingPrincipal } from './shipping.types';
import type { ShippingRequestMeta } from './shipping.types';

@Injectable()
export class ShippingLabelService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: any,
    @Inject(AuditService) private readonly auditService: any,
  ) {}

  async getLabels(query: GetLabelsDto): Promise<{ items: ShippingLabelDto[]; pagination: any }> {
    const conditions = [];
    if (query.shipmentId) conditions.push(eq(schema.shippingLabels.shipmentId, query.shipmentId));
    if (query.labelType) conditions.push(eq(schema.shippingLabels.labelType, query.labelType));
    if (query.format) conditions.push(eq(schema.shippingLabels.format, query.format));

    const offset = (query.page - 1) * query.limit;
    const rows = await this.db
      .select()
      .from(schema.shippingLabels)
      .where(conditions.length ? 1 : 0)
      .orderBy(desc(schema.shippingLabels.generatedAt))
      .limit(query.limit)
      .offset(offset);

    const items = rows.map((row) => ({
      id: row.id,
      shipmentId: row.shipmentId,
      labelType: row.labelType,
      format: row.format,
      fileUrl: row.fileUrl,
      fileSizeBytes: row.fileSizeBytes,
      generatedAt: row.generatedAt.toISOString(),
      generatedBy: row.generatedBy,
      printCount: row.printCount,
      lastPrintedAt: row.lastPrintedAt?.toISOString() ?? null,
      isVoid: row.isVoid,
      voidedAt: row.voidedAt?.toISOString() ?? null,
      voidedReason: row.voidedReason,
    }));

    return { items, pagination: { page: query.page, limit: query.limit, total: 0, totalPages: 0 } };
  }

  async getLabel(id: string): Promise<ShippingLabelDto> {
    const [row] = await this.db
      .select()
      .from(schema.shippingLabels)
      .where(eq(schema.shippingLabels.id, id))
      .limit(1);

    if (!row) {
      throw new NotFoundException({ code: 'LABEL_NOT_FOUND', message: 'Shipping label not found' });
    }

    return {
      id: row.id,
      shipmentId: row.shipmentId,
      labelType: row.labelType,
      format: row.format,
      fileUrl: row.fileUrl,
      fileSizeBytes: row.fileSizeBytes,
      generatedAt: row.generatedAt.toISOString(),
      generatedBy: row.generatedBy,
      printCount: row.printCount,
      lastPrintedAt: row.lastPrintedAt?.toISOString() ?? null,
      isVoid: row.isVoid,
      voidedAt: row.voidedAt?.toISOString() ?? null,
      voidedReason: row.voidedReason,
    };
  }

  async generateLabel(
    principal: ShippingPrincipal,
    dto: GenerateLabelDto,
    meta: ShippingRequestMeta,
  ): Promise<ShippingLabelDto> {
    const [shipment] = await this.db
      .select()
      .from(schema.shipments)
      .where(eq(schema.shipments.id, dto.shipmentId))
      .limit(1);

    if (!shipment) {
      throw new NotFoundException({ code: 'SHIPMENT_NOT_FOUND', message: 'Shipment not found' });
    }

    if (!shipment.awbNumber) {
      throw new BadRequestException({
        code: 'AWB_NOT_ASSIGNED',
        message: 'Cannot generate label without AWB number',
      });
    }

    // In real implementation, this would call the courier's label generation API
    // For now, return a mock label
    const mockFileUrl = `https://labels.philpzo.com/${dto.shipmentId}/${dto.labelType.toLowerCase()}.${dto.format.toLowerCase()}`;

    const now = new Date();
    const [created] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .insert(schema.shippingLabels)
        .values({
          shipmentId: dto.shipmentId,
          labelType: dto.labelType,
          format: dto.format,
          fileUrl: mockFileUrl,
          fileSizeBytes: null,
          generatedAt: now,
          generatedBy: principal.userId,
          printCount: 0,
          isVoid: false,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      await this.auditService.record(
        {
          actorUserId: principal.userId,
          actorRealm: principal.realm,
          action: 'SHIPPING_LABEL_GENERATED',
          targetType: 'shipping_label',
          targetId: rows[0]?.id ?? null,
          realm: principal.realm,
          correlationId: meta.correlationId,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          metadata: { shipmentId: dto.shipmentId, labelType: dto.labelType, format: dto.format },
        },
        tx,
      );

      return rows;
    });

    return this.getLabel(created.id);
  }

  async bulkGenerateLabels(
    principal: ShippingPrincipal,
    dto: BulkGenerateLabelsDto,
    meta: ShippingRequestMeta,
  ): Promise<ShippingLabelDto[]> {
    const shipments = await this.db
      .select()
      .from(schema.shipments)
      .where(inArray(schema.shipments.id, dto.shipmentIds));

    const results: ShippingLabelDto[] = [];

    for (const shipment of shipments) {
      if (!shipment.awbNumber) continue;

      const mockFileUrl = `https://labels.philpzo.com/${shipment.id}/${dto.labelType.toLowerCase()}.${dto.format.toLowerCase()}`;

      const now = new Date();
      const [created] = await this.db
        .insert(schema.shippingLabels)
        .values({
          shipmentId: shipment.id,
          labelType: dto.labelType,
          format: dto.format,
          fileUrl: mockFileUrl,
          fileSizeBytes: null,
          generatedAt: now,
          generatedBy: principal.userId,
          printCount: 0,
          isVoid: false,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      results.push({
        id: created.id,
        shipmentId: created.shipmentId,
        labelType: created.labelType,
        format: created.format,
        fileUrl: created.fileUrl,
        fileSizeBytes: created.fileSizeBytes,
        generatedAt: created.generatedAt.toISOString(),
        generatedBy: created.generatedBy,
        printCount: created.printCount,
        lastPrintedAt: created.lastPrintedAt?.toISOString() ?? null,
        isVoid: created.isVoid,
        voidedAt: created.voidedAt?.toISOString() ?? null,
        voidedReason: created.voidedReason,
      });
    }

    await this.auditService.record({
      actorUserId: principal.userId,
      actorRealm: principal.realm,
      action: 'SHIPPING_LABELS_BULK_GENERATED',
      targetType: 'shipping_label',
      targetId: null,
      realm: principal.realm,
      correlationId: meta.correlationId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      metadata: { shipmentIds: dto.shipmentIds, labelType: dto.labelType, format: dto.format, count: results.length },
    });

    return results;
  }

  async voidLabel(
    principal: ShippingPrincipal,
    id: string,
    dto: VoidLabelDto,
    meta: ShippingRequestMeta,
  ): Promise<ShippingLabelDto> {
    const [existing] = await this.db
      .select()
      .from(schema.shippingLabels)
      .where(eq(schema.shippingLabels.id, id))
      .limit(1);

    if (!existing) {
      throw new NotFoundException({ code: 'LABEL_NOT_FOUND', message: 'Shipping label not found' });
    }

    if (existing.isVoid) {
      throw new ConflictException({ code: 'LABEL_ALREADY_VOID', message: 'Label already voided' });
    }

    const now = new Date();
    const [updated] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .update(schema.shippingLabels)
        .set({
          isVoid: true,
          voidedAt: now,
          voidedReason: dto.reason,
          updatedAt: now,
        })
        .where(eq(schema.shippingLabels.id, id))
        .returning();

      await this.auditService.record(
        {
          actorUserId: principal.userId,
          actorRealm: principal.realm,
          action: 'SHIPPING_LABEL_VOIDED',
          targetType: 'shipping_label',
          targetId: id,
          realm: principal.realm,
          correlationId: meta.correlationId,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          metadata: { reason: dto.reason },
        },
        tx,
      );

      return rows;
    });

    return this.getLabel(id);
  }

  async recordPrint(id: string): Promise<void> {
    await this.db
      .update(schema.shippingLabels)
      .set({
        printCount: sql`${schema.shippingLabels.printCount} + 1`,
        lastPrintedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(schema.shippingLabels.id, id));
  }
}

// Need to import sql and BadRequestException, ConflictException
import { sql } from 'drizzle-orm';
import { BadRequestException, ConflictException } from '@nestjs/common';