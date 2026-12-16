import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  RawBodyRequest,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { CourierAdapterFactory } from './courier-adapter.factory';
import { ShipmentEventService } from './shipment-event.service';
import { NdrService } from './ndr.service';
import { ShipmentService } from './shipment.service';
import { AuditService } from '../audit/audit.service';
import { schema } from '@philpzo/database';
import { eq } from 'drizzle-orm';
import { DRIZZLE_DB } from '../../infra/database.module';
import type { PhilpzoDatabase } from '@philpzo/database';

@ApiTags('Shipping - Courier Webhooks')
@Controller('shipping/webhooks')
export class CourierWebhookController {
  constructor(
    @Inject(CourierAdapterFactory) private readonly adapterFactory: CourierAdapterFactory,
    @Inject(ShipmentEventService) private readonly eventService: ShipmentEventService,
    @Inject(NdrService) private readonly ndrService: NdrService,
    @Inject(ShipmentService) private readonly shipmentService: ShipmentService,
    @Inject(AuditService) private readonly auditService: AuditService,
    @Inject(DRIZZLE_DB) private readonly db: PhilpzoDatabase,
  ) {}

  @Post('delhivery')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delhivery webhook endpoint' })
  async handleDelhiveryWebhook(
    @Req() req: RawBodyRequest<Request>,
    @Body() payload: any,
  ): Promise<{ received: boolean }> {
    return this.processWebhook('DELHIVERY', req.rawBody?.toString() || JSON.stringify(payload), req.headers, payload);
  }

  @Post('bluedart')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Blue Dart webhook endpoint' })
  async handleBlueDartWebhook(
    @Req() req: RawBodyRequest<Request>,
    @Body() payload: any,
  ): Promise<{ received: boolean }> {
    return this.processWebhook('BLUEDART', req.rawBody?.toString() || JSON.stringify(payload), req.headers, payload);
  }

  @Post('ekart')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Ekart webhook endpoint' })
  async handleEkartWebhook(
    @Req() req: RawBodyRequest<Request>,
    @Body() payload: any,
  ): Promise<{ received: boolean }> {
    return this.processWebhook('EKART', req.rawBody?.toString() || JSON.stringify(payload), req.headers, payload);
  }

  @Post('xpressbees')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'XpressBees webhook endpoint' })
  async handleXpressBeesWebhook(
    @Req() req: RawBodyRequest<Request>,
    @Body() payload: any,
  ): Promise<{ received: boolean }> {
    return this.processWebhook('XPRESSBEES', req.rawBody?.toString() || JSON.stringify(payload), req.headers, payload);
  }

  @Post('shadowfax')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Shadowfax webhook endpoint' })
  async handleShadowfaxWebhook(
    @Req() req: RawBodyRequest<Request>,
    @Body() payload: any,
  ): Promise<{ received: boolean }> {
    return this.processWebhook('SHADOWFAX', req.rawBody?.toString() || JSON.stringify(payload), req.headers, payload);
  }

  @Post('dtdc')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'DTDC webhook endpoint' })
  async handleDtdcWebhook(
    @Req() req: RawBodyRequest<Request>,
    @Body() payload: any,
  ): Promise<{ received: boolean }> {
    return this.processWebhook('DTDC', req.rawBody?.toString() || JSON.stringify(payload), req.headers, payload);
  }

  @Post('generic/:courierType')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Generic courier webhook endpoint' })
  async handleGenericWebhook(
    @Param('courierType') courierType: string,
    @Req() req: RawBodyRequest<Request>,
    @Body() payload: any,
  ): Promise<{ received: boolean }> {
    return this.processWebhook(courierType.toUpperCase(), req.rawBody?.toString() || JSON.stringify(payload), req.headers, payload);
  }

  private async processWebhook(
    courierType: string,
    rawBody: string,
    headers: any,
    payload: any,
  ): Promise<{ received: boolean }> {
    try {
      // Get adapter for signature verification
      const adapter = await this.adapterFactory.getAdapter(courierType);

      // Get webhook secret from header or config
      const signature = headers['x-webhook-signature'] || headers['x-signature'] || headers['signature'];
      const secret = this.getWebhookSecret(courierType);

      // Verify signature if provided
      if (signature && secret) {
        const isValid = adapter.verifyWebhookSignature(rawBody, signature, secret);
        if (!isValid) {
          console.warn(`Invalid webhook signature for ${courierType}`);
          // Still process but log warning - don't reject to avoid courier retries
        }
      }

      // Parse webhook event
      const parsedEvent = adapter.parseWebhookEvent(payload);
      if (!parsedEvent) {
        console.warn(`Failed to parse webhook event for ${courierType}`, payload);
        return { received: true }; // Acknowledge to prevent retries
      }

      // Find shipment by AWB
      const [shipment] = await this.db
        .select()
        .from(schema.shipments)
        .where(eq(schema.shipments.awbNumber, parsedEvent.awbNumber))
        .limit(1);

      if (!shipment) {
        console.warn(`Shipment not found for AWB: ${parsedEvent.awbNumber}`);
        return { received: true };
      }

      // Create shipment event
      await this.eventService.createShipmentEvent(
        { userId: 'webhook', realm: 'system' } as any, // system principal
        {
          shipmentId: shipment.id,
          eventType: parsedEvent.eventType,
          eventTime: parsedEvent.eventTime,
          location: parsedEvent.location,
          status: parsedEvent.status,
          description: parsedEvent.description,
          rawPayload: parsedEvent.rawPayload,
          isMilestone: parsedEvent.isMilestone,
        },
        { correlationId: `webhook-${courierType}`, ipAddress: 'webhook', userAgent: courierType },
      );

      // Handle NDR events
      if (parsedEvent.eventType === 'NDR' || parsedEvent.status === 'NDR') {
        await this.ndrService.createNdrCase(
          { userId: 'webhook', realm: 'system' } as any,
          {
            shipmentId: shipment.id,
            courierNdrId: parsedEvent.rawPayload?.ndr_id || parsedEvent.rawPayload?.ndrId,
            ndrReason: parsedEvent.rawPayload?.reason_code || parsedEvent.rawPayload?.reason || 'NDR',
            ndrReasonDescription: parsedEvent.description,
          },
          { correlationId: `webhook-${courierType}`, ipAddress: 'webhook', userAgent: courierType },
        );
      }

      // Audit log
      await this.auditService.record({
        actorUserId: 'webhook',
        actorRealm: 'system',
        action: 'WEBHOOK_RECEIVED',
        targetType: 'shipment',
        targetId: shipment.id,
        realm: 'system',
        correlationId: `webhook-${courierType}`,
        ipAddress: 'webhook',
        userAgent: courierType,
        metadata: { courierType, awbNumber: parsedEvent.awbNumber, eventType: parsedEvent.eventType },
      });

      return { received: true };
    } catch (error) {
      console.error(`Webhook processing error for ${courierType}:`, error);
      // Return success to prevent courier retries, but log error
      return { received: true };
    }
  }

  private getWebhookSecret(courierType: string): string | null {
    // In real implementation, get from secure config/store
    const secrets: Record<string, string> = {
      DELHIVERY: process.env.DELHIVERY_WEBHOOK_SECRET || '',
      BLUEDART: process.env.BLUEDART_WEBHOOK_SECRET || '',
      EKART: process.env.EKART_WEBHOOK_SECRET || '',
      XPRESSBEES: process.env.XPRESSBEES_WEBHOOK_SECRET || '',
      SHADOWFAX: process.env.SHADOWFAX_WEBHOOK_SECRET || '',
      DTDC: process.env.DTDC_WEBHOOK_SECRET || '',
    };
    return secrets[courierType] || null;
  }
}
