import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Query,
  Req,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { CourierAdapterFactory } from './courier-adapter.factory';
import { schema } from '@philpzo/database';
import { eq } from 'drizzle-orm';
import { DRIZZLE_DB } from '../../infra/database.module';

const TrackQuerySchema = z.object({
  awb: z.string().trim().min(1).max(50),
  courier: z.string().optional(),
});

type TrackQueryDto = z.infer<typeof TrackQuerySchema>;

@ApiTags('Public - Tracking')
@Controller('track')
export class PublicTrackingController {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: any,
    @Inject(CourierAdapterFactory) private readonly adapterFactory: CourierAdapterFactory,
  ) {}

  @Get()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Public shipment tracking by AWB' })
  async trackShipment(@Query() query: TrackQueryDto, @Req() req: any) {
    const { awb, courier } = query;

    // Find shipment by AWB
    const [shipment] = await this.db
      .select()
      .from(schema.shipments)
      .where(eq(schema.shipments.awbNumber, awb))
      .limit(1);

    if (!shipment) {
      return {
        success: false,
        error: 'Shipment not found',
        awbNumber: awb,
      };
    }

    let courierType = courier;
    if (!courierType) {
      // Get courier type from account
      const [account] = await this.db
        .select({
          account: schema.courierAccounts,
          courier: schema.couriers,
        })
        .from(schema.courierAccounts)
        .leftJoin(schema.couriers, eq(schema.courierAccounts.courierId, schema.couriers.id))
        .where(eq(schema.courierAccounts.id, shipment.courierAccountId))
        .limit(1);

      courierType = account?.courier?.type;
    }

    if (!courierType) {
      return {
        success: false,
        error: 'Courier type not found',
        awbNumber: awb,
      };
    }

    // Check if adapter exists
    if (!this.adapterFactory.hasAdapter(courierType)) {
      // Return basic tracking from our database
      return this.getBasicTracking(shipment);
    }

    // Get real-time tracking from courier
    try {
      const adapter = await this.adapterFactory.getAdapter(courierType);
      const result = await adapter.trackShipment({ awbNumber: awb });

      if (result.success) {
        return {
          success: true,
          awbNumber: awb,
          courier: courierType,
          shipmentNumber: shipment.shipmentNumber,
          currentStatus: result.currentStatus,
          currentLocation: result.currentLocation,
          estimatedDeliveryDate: result.estimatedDeliveryDate,
          events: result.events,
          deliveredAt: result.deliveredAt,
          isDelivered: result.isDelivered,
          trackingUrl: result.trackingUrl || shipment.trackingUrl,
        };
      }

      // Fallback to basic tracking
      return this.getBasicTracking(shipment);
    } catch (error) {
      console.error(`Tracking error for ${courierType} AWB ${awb}:`, error);
      return this.getBasicTracking(shipment);
    }
  }

  @Get(':awb')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Public shipment tracking by AWB (path param)' })
  async trackShipmentByPath(@Param('awb') awb: string, @Req() req: any) {
    return this.trackShipment({ awb }, req);
  }

  private getBasicTracking(shipment: any) {
    const statusOrder = [
      'CREATED',
      'AWB_ASSIGNED',
      'PICKUP_SCHEDULED',
      'PICKED_UP',
      'IN_TRANSIT',
      'OUT_FOR_DELIVERY',
      'DELIVERED',
      'RTO_INITIATED',
      'RTO_DELIVERED',
      'NDR',
      'CANCELLED',
      'EXCEPTION',
    ];

    const currentIndex = statusOrder.indexOf(shipment.status);
    const progress = currentIndex >= 0 ? ((currentIndex + 1) / statusOrder.length) * 100 : 0;

    return {
      success: true,
      awbNumber: shipment.awbNumber,
      courier: 'Unknown',
      shipmentNumber: shipment.shipmentNumber,
      currentStatus: shipment.status,
      currentLocation: null,
      estimatedDeliveryDate: shipment.estimatedDeliveryDate,
      events: this.generateBasicEvents(shipment),
      deliveredAt: shipment.deliveredAt,
      isDelivered: shipment.status === 'DELIVERED',
      trackingUrl: shipment.trackingUrl,
      progress: Math.round(progress),
      statusOrder,
    };
  }

  private generateBasicEvents(shipment: any) {
    const events = [];
    const now = new Date();

    if (shipment.createdAt) {
      events.push({
        eventType: 'CREATED',
        eventTime: shipment.createdAt,
        location: 'Origin',
        status: 'CREATED',
        description: 'Shipment created',
        isMilestone: true,
      });
    }

    if (shipment.awbAssignedAt) {
      events.push({
        eventType: 'AWB_ASSIGNED',
        eventTime: shipment.awbAssignedAt,
        location: 'Origin Hub',
        status: 'AWB_ASSIGNED',
        description: `AWB ${shipment.awbNumber} assigned`,
        isMilestone: true,
      });
    }

    if (shipment.pickupScheduledAt) {
      events.push({
        eventType: 'PICKUP_SCHEDULED',
        eventTime: shipment.pickupScheduledAt,
        location: 'Origin Hub',
        status: 'PICKUP_SCHEDULED',
        description: 'Pickup scheduled',
        isMilestone: true,
      });
    }

    if (shipment.pickedUpAt) {
      events.push({
        eventType: 'PICKED_UP',
        eventTime: shipment.pickedUpAt,
        location: 'Origin Hub',
        status: 'PICKED_UP',
        description: 'Package picked up',
        isMilestone: true,
      });
    }

    if (shipment.firstScanAt) {
      events.push({
        eventType: 'IN_TRANSIT',
        eventTime: shipment.firstScanAt,
        location: 'Transit Hub',
        status: 'IN_TRANSIT',
        description: 'In transit',
        isMilestone: true,
      });
    }

    if (shipment.outForDeliveryAt) {
      events.push({
        eventType: 'OUT_FOR_DELIVERY',
        eventTime: shipment.outForDeliveryAt,
        location: 'Delivery Hub',
        status: 'OUT_FOR_DELIVERY',
        description: 'Out for delivery',
        isMilestone: true,
      });
    }

    if (shipment.deliveredAt) {
      events.push({
        eventType: 'DELIVERED',
        eventTime: shipment.deliveredAt,
        location: 'Destination',
        status: 'DELIVERED',
        description: 'Delivered',
        isMilestone: true,
      });
    }

    if (shipment.rtoInitiatedAt) {
      events.push({
        eventType: 'RTO_INITIATED',
        eventTime: shipment.rtoInitiatedAt,
        location: 'Return Hub',
        status: 'RTO_INITIATED',
        description: 'Return to origin initiated',
        isMilestone: true,
      });
    }

    if (shipment.rtoDeliveredAt) {
      events.push({
        eventType: 'RTO_DELIVERED',
        eventTime: shipment.rtoDeliveredAt,
        location: 'Origin',
        status: 'RTO_DELIVERED',
        description: 'Returned to origin',
        isMilestone: true,
      });
    }

    if (shipment.cancelledAt) {
      events.push({
        eventType: 'CANCELLED',
        eventTime: shipment.cancelledAt,
        location: null,
        status: 'CANCELLED',
        description: shipment.cancellationReason || 'Cancelled',
        isMilestone: true,
      });
    }

    return events.sort((a, b) => new Date(a.eventTime).getTime() - new Date(b.eventTime).getTime());
  }
}