import { Injectable } from '@nestjs/common';
import * as crypto from 'node:crypto';
import type {
  CreateShipmentRequest,
  CreateShipmentResponse,
  SchedulePickupRequest,
  SchedulePickupResponse,
  CancelShipmentRequest,
  CancelShipmentResponse,
  TrackShipmentRequest,
  TrackShipmentResponse,
  GenerateLabelRequest,
  GenerateLabelResponse,
  GenerateManifestRequest,
  GenerateManifestResponse,
  TrackingEvent,
} from '../courier-adapter.interface';
import { BaseCourierAdapter } from '../courier-adapter.base';

@Injectable()
export class ShadowfaxAdapter extends BaseCourierAdapter {
  readonly courierType = 'SHADOWFAX';
  readonly name = 'Shadowfax';

  private apiBaseUrl = 'https://api.shadowfax.in/v1';
  private apiKey = '';
  private secret = '';

  protected createHttpClient(): any {
    return {
      baseURL: this.apiBaseUrl,
      headers: {
        'Content-Type': 'application/json',
      },
    };
  }

  async initialize(config: Record<string, unknown>): Promise<void> {
    await super.initialize(config);
    this.apiKey = config.apiKey as string;
    this.secret = config.secret as string;
    this.apiBaseUrl = (config.baseUrl as string) || this.apiBaseUrl;
  }

  protected async performTestConnection(): Promise<{ success: boolean; message: string }> {
    try {
      return { success: true, message: 'Shadowfax connection test successful (mock)' };
    } catch (error) {
      return { success: false, message: `Shadowfax connection failed: ${error.message}` };
    }
  }

  private getHeaders(): Record<string, string> {
    return {
      'Authorization': `Bearer ${this.apiKey}`,
      'Content-Type': 'application/json',
    };
  }

  async createShipment(request: CreateShipmentRequest): Promise<CreateShipmentResponse> {
    try {
      const headers = this.getHeaders();
      const payload = {
        order_id: request.orderId,
        reference_id: request.referenceId,
        service_type: request.serviceType,
        payment_mode: request.codAmount > 0 ? 'COD' : 'PREPAID',
        cod_amount: request.codAmount / 100,
        weight: request.weightGrams / 1000,
        dimensions: request.dimensions
          ? {
              length: request.dimensions.length_cm,
              breadth: request.dimensions.breadth_cm,
              height: request.dimensions.height_cm,
            }
          : undefined,
        pickup: {
          name: request.pickupLocation.name,
          address: request.pickupLocation.address,
          pincode: request.pickupLocation.pincode,
          city: request.pickupLocation.city,
          state: request.pickupLocation.state,
          contact: request.pickupLocation.contact,
          phone: request.pickupLocation.phone,
        },
        delivery: {
          name: request.deliveryLocation.name,
          address: request.deliveryLocation.address,
          pincode: request.deliveryLocation.pincode,
          city: request.deliveryLocation.city,
          state: request.deliveryLocation.state,
          contact: request.deliveryLocation.contact,
          phone: request.deliveryLocation.phone,
        },
        items: request.items.map((item) => ({
          name: item.name,
          sku: item.sku,
          quantity: item.quantity,
          price: item.value / 100,
        })),
      };

      // const response = await this.httpClient.post('/orders', payload, { headers });

      const mockAwb = `SFX${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).substring(2, 8).toUpperCase()}`;

      return {
        success: true,
        awbNumber: mockAwb,
        trackingUrl: `https://track.shadowfax.in/${mockAwb}`,
        labelUrl: `https://api.shadowfax.in/v1/orders/${mockAwb}/label`,
        rawResponse: { mock: true, awb: mockAwb },
      };
    } catch (error) {
      return this.generateErrorResponse(error);
    }
  }

  async schedulePickup(request: SchedulePickupRequest): Promise<SchedulePickupResponse> {
    try {
      const headers = this.getHeaders();
      const payload = {
        order_id: request.awbNumber,
        pickup_date: request.pickupDate,
        pickup_slot: {
          start: request.pickupTimeSlot.start,
          end: request.pickupTimeSlot.end,
        },
        instructions: request.instructions,
      };

      // const response = await this.httpClient.post('/pickups', payload, { headers });

      return {
        success: true,
        pickupToken: `SFX-PICKUP-${Date.now()}`,
        pickupCode: `SFX${Math.random().toString(36).substring(2, 6).toUpperCase()}`,
        rawResponse: { mock: true },
      };
    } catch (error) {
      return this.generateErrorResponse(error);
    }
  }

  async cancelShipment(request: CancelShipmentRequest): Promise<CancelShipmentResponse> {
    try {
      const headers = this.getHeaders();
      // const response = await this.httpClient.delete(`/orders/${request.awbNumber}`, { headers });

      return {
        success: true,
        rawResponse: { mock: true },
      };
    } catch (error) {
      return this.generateErrorResponse(error);
    }
  }

  async trackShipment(request: TrackShipmentRequest): Promise<TrackShipmentResponse> {
    try {
      const headers = this.getHeaders();
      // const response = await this.httpClient.get(`/orders/${request.awbNumber}/track`, { headers });

      const mockEvents: TrackingEvent[] = [
        this.createTrackingEvent('ORDER_PLACED', new Date(Date.now() - 86400000 * 2).toISOString(), 'CREATED', {
          location: 'Seller Warehouse',
          description: 'Order placed',
          isMilestone: true,
        }),
        this.createTrackingEvent('PICKUP_SCHEDULED', new Date(Date.now() - 86400000).toISOString(), 'PICKUP_SCHEDULED', {
          location: 'Seller Warehouse',
          description: 'Pickup scheduled',
          isMilestone: true,
        }),
        this.createTrackingEvent('PICKED_UP', new Date(Date.now() - 43200000).toISOString(), 'PICKED_UP', {
          location: 'Seller Warehouse',
          description: 'Package picked up',
          isMilestone: true,
        }),
        this.createTrackingEvent('IN_TRANSIT', new Date(Date.now() - 1200000).toISOString(), 'IN_TRANSIT', {
          location: 'Shadowfax Hub',
          description: 'In transit',
          isMilestone: true,
        }),
      ];

      return {
        success: true,
        awbNumber: request.awbNumber,
        currentStatus: 'IN_TRANSIT',
        currentLocation: 'Shadowfax Hub',
        estimatedDeliveryDate: new Date(Date.now() + 86400000).toISOString().split('T')[0],
        events: mockEvents,
        isDelivered: false,
        rawResponse: { mock: true },
      };
    } catch (error) {
      return this.generateErrorResponse(error);
    }
  }

  async generateLabel(request: GenerateLabelRequest): Promise<GenerateLabelResponse> {
    try {
      const headers = this.getHeaders();
      // const response = await this.httpClient.get(`/orders/${request.awbNumber}/label`, {
      //   headers,
      //   params: { format: request.format },
      // });

      return {
        success: true,
        labelUrl: `https://api.shadowfax.in/v1/orders/${request.awbNumber}/label?format=${request.format}`,
        rawResponse: { mock: true },
      };
    } catch (error) {
      return this.generateErrorResponse(error);
    }
  }

  async generateManifest(request: GenerateManifestRequest): Promise<GenerateManifestResponse> {
    try {
      const headers = this.getHeaders();
      const payload = {
        date: request.date,
        order_ids: request.awbNumbers,
      };

      // const response = await this.httpClient.post('/manifests', payload, { headers });

      return {
        success: true,
        manifestUrl: `https://api.shadowfax.in/v1/manifests/${request.date}/${request.courierAccountId}`,
        manifestNumber: `SFX-MAN-${request.date.replace(/-/g, '')}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`,
        rawResponse: { mock: true },
      };
    } catch (error) {
      return this.generateErrorResponse(error);
    }
  }

  verifyWebhookSignature(payload: string, signature: string, secret: string): boolean {
    const expectedSignature = crypto
      .createHmac('sha256', secret)
      .update(payload)
      .digest('hex');
    return crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expectedSignature));
  }

  parseWebhookEvent(payload: any): {
    awbNumber: string;
    eventType: string;
    eventTime: string;
    location?: string;
    status: string;
    description?: string;
    isMilestone: boolean;
    rawPayload: any;
  } | null {
    try {
      const awbNumber = payload.order_id || payload.awb || payload.tracking_number;
      const eventType = payload.event || payload.status;
      const eventTime = payload.timestamp || payload.event_time || new Date().toISOString();
      const location = payload.location || payload.hub;
      const status = payload.status;
      const description = payload.description || payload.reason;

      if (!awbNumber || !eventType) return null;

      return {
        awbNumber,
        eventType: this.mapShadowfaxEventType(eventType),
        eventTime,
        location,
        status: this.mapShadowfaxStatus(status),
        description,
        isMilestone: this.isMilestoneEvent(eventType),
        rawPayload: payload,
      };
    } catch {
      return null;
    }
  }

  private mapShadowfaxEventType(eventType: string): string {
    const map: Record<string, string> = {
      'ORDER_PLACED': 'CREATED',
      'AWB_ASSIGNED': 'AWB_ASSIGNED',
      'PICKUP_SCHEDULED': 'PICKUP_SCHEDULED',
      'PICKED_UP': 'PICKED_UP',
      'IN_TRANSIT': 'IN_TRANSIT',
      'OUT_FOR_DELIVERY': 'OUT_FOR_DELIVERY',
      'DELIVERED': 'DELIVERED',
      'DELIVERY_ATTEMPTED': 'DELIVERY_ATTEMPTED',
      'RTO_INITIATED': 'RTO_INITIATED',
      'RTO_DELIVERED': 'RTO_DELIVERED',
      'NDR': 'NDR',
      'EXCEPTION': 'EXCEPTION',
      'CANCELLED': 'CANCELLED',
    };
    return map[eventType] || eventType;
  }

  private mapShadowfaxStatus(status: string): string {
    return this.mapShadowfaxEventType(status);
  }

  private isMilestoneEvent(eventType: string): boolean {
    const milestones = [
      'ORDER_PLACED',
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
    ];
    return milestones.includes(eventType);
  }
}