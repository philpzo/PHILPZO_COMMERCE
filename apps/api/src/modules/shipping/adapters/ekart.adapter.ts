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
export class EkartAdapter extends BaseCourierAdapter {
  readonly courierType = 'EKART';
  readonly name = 'Ekart Logistics';

  private apiBaseUrl = 'https://api.ekart.com/v1';
  private clientId = '';
  private clientSecret = '';
  private accessToken = '';
  private tokenExpiry = 0;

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
    this.clientId = config.clientId as string;
    this.clientSecret = config.clientSecret as string;
    this.apiBaseUrl = (config.baseUrl as string) || this.apiBaseUrl;
    await this.refreshAccessToken();
  }

  private async refreshAccessToken(): Promise<void> {
    try {
      // Ekart uses OAuth2 client credentials flow
      // const response = await this.httpClient.post('/oauth/token', {
      //   grant_type: 'client_credentials',
      //   client_id: this.clientId,
      //   client_secret: this.clientSecret,
      // });
      // this.accessToken = response.data.access_token;
      // this.tokenExpiry = Date.now() + (response.data.expires_in * 1000) - 60000;
      this.accessToken = 'mock-access-token';
      this.tokenExpiry = Date.now() + 3600000;
    } catch (error) {
      throw new Error(`Failed to refresh Ekart access token: ${error.message}`);
    }
  }

  protected async performTestConnection(): Promise<{ success: boolean; message: string }> {
    try {
      await this.refreshAccessToken();
      return { success: true, message: 'Ekart connection test successful (mock)' };
    } catch (error) {
      return { success: false, message: `Ekart connection failed: ${error.message}` };
    }
  }

  private async getAuthHeaders(): Promise<Record<string, string>> {
    if (Date.now() >= this.tokenExpiry) {
      await this.refreshAccessToken();
    }
    return {
      Authorization: `Bearer ${this.accessToken}`,
      'Content-Type': 'application/json',
    };
  }

  async createShipment(request: CreateShipmentRequest): Promise<CreateShipmentResponse> {
    try {
      const headers = await this.getAuthHeaders();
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
          email: request.pickupLocation.email,
        },
        delivery: {
          name: request.deliveryLocation.name,
          address: request.deliveryLocation.address,
          pincode: request.deliveryLocation.pincode,
          city: request.deliveryLocation.city,
          state: request.deliveryLocation.state,
          contact: request.deliveryLocation.contact,
          phone: request.deliveryLocation.phone,
          email: request.deliveryLocation.email,
        },
        items: request.items.map((item) => ({
          name: item.name,
          sku: item.sku,
          quantity: item.quantity,
          value: item.value / 100,
        })),
      };

      // const response = await this.httpClient.post('/shipments', payload, { headers });
      // const data = response.data;

      const mockAwb = `EK${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).substring(2, 8).toUpperCase()}`;

      return {
        success: true,
        awbNumber: mockAwb,
        trackingUrl: `https://track.ekart.com/${mockAwb}`,
        labelUrl: `https://api.ekart.com/v1/shipments/${mockAwb}/label`,
        rawResponse: { mock: true, awb: mockAwb },
      };
    } catch (error) {
      return this.generateErrorResponse(error);
    }
  }

  async schedulePickup(request: SchedulePickupRequest): Promise<SchedulePickupResponse> {
    try {
      const headers = await this.getAuthHeaders();
      const payload = {
        awb: request.awbNumber,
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
        pickupToken: `EK-PICKUP-${Date.now()}`,
        pickupCode: `EK${Math.random().toString(36).substring(2, 6).toUpperCase()}`,
        rawResponse: { mock: true },
      };
    } catch (error) {
      return this.generateErrorResponse(error);
    }
  }

  async cancelShipment(request: CancelShipmentRequest): Promise<CancelShipmentResponse> {
    try {
      const headers = await this.getAuthHeaders();
      // const response = await this.httpClient.delete(`/shipments/${request.awbNumber}`, { headers });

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
      const headers = await this.getAuthHeaders();
      // const response = await this.httpClient.get(`/shipments/${request.awbNumber}/track`, { headers });

      const mockEvents: TrackingEvent[] = [
        this.createTrackingEvent('ORDER_PLACED', new Date(Date.now() - 86400000 * 2).toISOString(), 'CREATED', {
          location: 'Seller Location',
          description: 'Order placed',
          isMilestone: true,
        }),
        this.createTrackingEvent('PICKUP_SCHEDULED', new Date(Date.now() - 86400000).toISOString(), 'PICKUP_SCHEDULED', {
          location: 'Seller Location',
          description: 'Pickup scheduled',
          isMilestone: true,
        }),
        this.createTrackingEvent('PICKED_UP', new Date(Date.now() - 43200000).toISOString(), 'PICKED_UP', {
          location: 'Seller Location',
          description: 'Package picked up',
          isMilestone: true,
        }),
        this.createTrackingEvent('IN_TRANSIT', new Date(Date.now() - 1200000).toISOString(), 'IN_TRANSIT', {
          location: 'Ekart Hub',
          description: 'In transit',
          isMilestone: true,
        }),
      ];

      return {
        success: true,
        awbNumber: request.awbNumber,
        currentStatus: 'IN_TRANSIT',
        currentLocation: 'Ekart Hub',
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
      const headers = await this.getAuthHeaders();
      // const response = await this.httpClient.get(`/shipments/${request.awbNumber}/label`, {
      //   headers,
      //   params: { format: request.format },
      // });

      return {
        success: true,
        labelUrl: `https://api.ekart.com/v1/shipments/${request.awbNumber}/label?format=${request.format}`,
        rawResponse: { mock: true },
      };
    } catch (error) {
      return this.generateErrorResponse(error);
    }
  }

  async generateManifest(request: GenerateManifestRequest): Promise<GenerateManifestResponse> {
    try {
      const headers = await this.getAuthHeaders();
      const payload = {
        date: request.date,
        awbs: request.awbNumbers,
      };

      // const response = await this.httpClient.post('/manifests', payload, { headers });

      return {
        success: true,
        manifestUrl: `https://api.ekart.com/v1/manifests/${request.date}/${request.courierAccountId}`,
        manifestNumber: `EK-MAN-${request.date.replace(/-/g, '')}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`,
        rawResponse: { mock: true },
      };
    } catch (error) {
      return this.generateErrorResponse(error);
    }
  }

  verifyWebhookSignature(payload: string, signature: string, secret: string): boolean {
    // Ekart uses HMAC-SHA256 with client secret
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
      const awbNumber = payload.awb || payload.tracking_number || payload.shipment_id;
      const eventType = payload.event_type || payload.status;
      const eventTime = payload.event_time || payload.timestamp || new Date().toISOString();
      const location = payload.location || payload.hub;
      const status = payload.status;
      const description = payload.description || payload.remarks;

      if (!awbNumber || !eventType) return null;

      return {
        awbNumber,
        eventType: this.mapEkartEventType(eventType),
        eventTime,
        location,
        status: this.mapEkartStatus(status),
        description,
        isMilestone: this.isMilestoneEvent(eventType),
        rawPayload: payload,
      };
    } catch {
      return null;
    }
  }

  private mapEkartEventType(eventType: string): string {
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

  private mapEkartStatus(status: string): string {
    return this.mapEkartEventType(status);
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