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
export class DelhiveryAdapter extends BaseCourierAdapter {
  readonly courierType = 'DELHIVERY';
  readonly name = 'Delhivery';

  private apiBaseUrl = 'https://track.delhivery.com/api';
  private apiKey = '';

  protected createHttpClient(): any {
    // In real implementation, would return configured axios instance
    return {
      baseURL: this.apiBaseUrl,
      headers: {
        Authorization: `Token ${this.apiKey}`,
        'Content-Type': 'application/json',
      },
    };
  }

  async initialize(config: Record<string, unknown>): Promise<void> {
    await super.initialize(config);
    this.apiKey = config.apiKey as string;
    this.apiBaseUrl = (config.baseUrl as string) || this.apiBaseUrl;
  }

  protected async performTestConnection(): Promise<{ success: boolean; message: string }> {
    try {
      // Test with a simple API call - get account details
      // const response = await this.httpClient.get('/account');
      return { success: true, message: 'Delhivery connection test successful (mock)' };
    } catch (error) {
      return { success: false, message: `Delhivery connection failed: ${error.message}` };
    }
  }

  async createShipment(request: CreateShipmentRequest): Promise<CreateShipmentResponse> {
    try {
      const payload = {
        shipments: [
          {
            name: request.pickupLocation.name,
            add: request.pickupLocation.address,
            pin: request.pickupLocation.pincode,
            city: request.pickupLocation.city,
            state: request.pickupLocation.state,
            country: request.pickupLocation.country,
            phone: request.pickupLocation.phone,
            email: request.pickupLocation.email,
            order: request.orderId,
            reference: request.referenceId,
            payment_mode: request.codAmount > 0 ? 'COD' : 'Prepaid',
            cod_amount: request.codAmount / 100, // Convert paise to rupees
            weight: request.weightGrams / 1000, // Convert grams to kg
            dimensions: request.dimensions
              ? {
                  length: request.dimensions.length_cm,
                  breadth: request.dimensions.breadth_cm,
                  height: request.dimensions.height_cm,
                }
              : undefined,
            items: request.items.map((item) => ({
              name: item.name,
              sku: item.sku,
              units: item.quantity,
              selling_price: item.value / 100,
            })),
          },
        ],
        pickup_location: {
          name: request.pickupLocation.name,
          add: request.pickupLocation.address,
          pin: request.pickupLocation.pincode,
          city: request.pickupLocation.city,
          state: request.pickupLocation.state,
          country: request.pickupLocation.country,
          phone: request.pickupLocation.phone,
        },
      };

      // const response = await this.httpClient.post('/shipments/create', payload);
      // const data = response.data;

      // Mock response for now
      const mockAwb = `DEL${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).substring(2, 8).toUpperCase()}`;

      return {
        success: true,
        awbNumber: mockAwb,
        trackingUrl: `https://track.delhivery.com/track/${mockAwb}`,
        labelUrl: `https://track.delhivery.com/api/shipments/label/${mockAwb}`,
        rawResponse: { mock: true, awb: mockAwb },
      };
    } catch (error) {
      return this.generateErrorResponse(error);
    }
  }

  async schedulePickup(request: SchedulePickupRequest): Promise<SchedulePickupResponse> {
    try {
      const payload = {
        pickup: {
          date: request.pickupDate,
          time_slot: request.pickupTimeSlot,
          address: request.pickupLocation.address,
          pincode: request.pickupLocation.pincode,
          city: request.pickupLocation.city,
          state: request.pickupLocation.state,
          contact: request.pickupLocation.contact,
          phone: request.pickupLocation.phone,
          instructions: request.instructions,
        },
        waybills: [request.awbNumber],
      };

      // const response = await this.httpClient.post('/pickups/create', payload);
      // const data = response.data;

      return {
        success: true,
        pickupToken: `PICKUP-${Date.now()}`,
        pickupCode: `PC${Math.random().toString(36).substring(2, 6).toUpperCase()}`,
        rawResponse: { mock: true },
      };
    } catch (error) {
      return this.generateErrorResponse(error);
    }
  }

  async cancelShipment(request: CancelShipmentRequest): Promise<CancelShipmentResponse> {
    try {
      const payload = {
        waybill: request.awbNumber,
        cancel: true,
        reason: request.reason,
      };

      // const response = await this.httpClient.post('/shipments/cancel', payload);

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
      // const response = await this.httpClient.get(`/track/waybill/${request.awbNumber}`);
      // const data = response.data;

      // Mock tracking data
      const mockEvents: TrackingEvent[] = [
        this.createTrackingEvent('SHIPMENT_CREATED', new Date(Date.now() - 86400000 * 2).toISOString(), 'CREATED', {
          location: 'Origin Hub',
          description: 'Shipment created',
          isMilestone: true,
        }),
        this.createTrackingEvent('PICKUP_SCHEDULED', new Date(Date.now() - 86400000).toISOString(), 'PICKUP_SCHEDULED', {
          location: 'Origin Hub',
          description: 'Pickup scheduled',
          isMilestone: true,
        }),
        this.createTrackingEvent('PICKED_UP', new Date(Date.now() - 43200000).toISOString(), 'PICKED_UP', {
          location: 'Origin Hub',
          description: 'Package picked up',
          isMilestone: true,
        }),
        this.createTrackingEvent('IN_TRANSIT', new Date(Date.now() - 1200000).toISOString(), 'IN_TRANSIT', {
          location: 'Transit Hub',
          description: 'In transit to destination',
          isMilestone: true,
        }),
      ];

      return {
        success: true,
        awbNumber: request.awbNumber,
        currentStatus: 'IN_TRANSIT',
        currentLocation: 'Transit Hub',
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
      // const response = await this.httpClient.get(`/shipments/label/${request.awbNumber}`, {
      //   params: { format: request.format },
      // });

      return {
        success: true,
        labelUrl: `https://track.delhivery.com/api/shipments/label/${request.awbNumber}?format=${request.format}`,
        rawResponse: { mock: true },
      };
    } catch (error) {
      return this.generateErrorResponse(error);
    }
  }

  async generateManifest(request: GenerateManifestRequest): Promise<GenerateManifestResponse> {
    try {
      const payload = {
        date: request.date,
        waybills: request.awbNumbers,
      };

      // const response = await this.httpClient.post('/manifests/create', payload);
      // const data = response.data;

      return {
        success: true,
        manifestUrl: `https://track.delhivery.com/manifests/${request.date}/${request.courierAccountId}`,
        manifestNumber: `MAN-${request.date.replace(/-/g, '')}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`,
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
      // Delhivery webhook format
      const awbNumber = payload.waybill || payload.awb;
      const eventType = payload.event_type || payload.status;
      const eventTime = payload.event_time || payload.timestamp || new Date().toISOString();
      const location = payload.location || payload.scan_location;
      const status = payload.status;
      const description = payload.description || payload.remarks;

      if (!awbNumber || !eventType) return null;

      return {
        awbNumber,
        eventType: this.mapDelhiveryEventType(eventType),
        eventTime,
        location,
        status: this.mapDelhiveryStatus(status),
        description,
        isMilestone: this.isMilestoneEvent(eventType),
        rawPayload: payload,
      };
    } catch {
      return null;
    }
  }

  private mapDelhiveryEventType(eventType: string): string {
    const map: Record<string, string> = {
      'SHIPMENT_CREATED': 'CREATED',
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

  private mapDelhiveryStatus(status: string): string {
    const map: Record<string, string> = {
      'Created': 'CREATED',
      'AWB Assigned': 'AWB_ASSIGNED',
      'Pickup Scheduled': 'PICKUP_SCHEDULED',
      'Picked Up': 'PICKED_UP',
      'In Transit': 'IN_TRANSIT',
      'Out for Delivery': 'OUT_FOR_DELIVERY',
      'Delivered': 'DELIVERED',
      'Delivery Attempted': 'OUT_FOR_DELIVERY',
      'RTO Initiated': 'RTO_INITIATED',
      'RTO Delivered': 'RTO_DELIVERED',
      'NDR': 'NDR',
      'Exception': 'EXCEPTION',
      'Cancelled': 'CANCELLED',
    };
    return map[status] || status;
  }

  private isMilestoneEvent(eventType: string): boolean {
    const milestones = [
      'SHIPMENT_CREATED',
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