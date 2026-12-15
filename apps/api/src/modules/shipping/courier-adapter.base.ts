import { Injectable } from '@nestjs/common';
import * as crypto from 'node:crypto';
import type { CourierAdapter } from './courier-adapter.interface';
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
} from './courier-adapter.interface';

@Injectable()
export abstract class BaseCourierAdapter implements CourierAdapter {
  protected config: Record<string, unknown> = {};
  protected httpClient: any; // Would be axios or fetch wrapper

  abstract readonly courierType: string;
  abstract readonly name: string;

  async initialize(config: Record<string, unknown>): Promise<void> {
    this.config = config;
    // Initialize HTTP client with base URL, headers, auth
    this.httpClient = this.createHttpClient();
  }

  protected abstract createHttpClient(): any;

  async testConnection(): Promise<{ success: boolean; message: string }> {
    try {
      // Each adapter implements its own test
      return await this.performTestConnection();
    } catch (error) {
      return { success: false, message: error.message };
    }
  }

  protected abstract performTestConnection(): Promise<{ success: boolean; message: string }>;

  abstract createShipment(request: CreateShipmentRequest): Promise<CreateShipmentResponse>;

  abstract schedulePickup(request: SchedulePickupRequest): Promise<SchedulePickupResponse>;

  abstract cancelShipment(request: CancelShipmentRequest): Promise<CancelShipmentResponse>;

  abstract trackShipment(request: TrackShipmentRequest): Promise<TrackShipmentResponse>;

  abstract generateLabel(request: GenerateLabelRequest): Promise<GenerateLabelResponse>;

  abstract generateManifest(request: GenerateManifestRequest): Promise<GenerateManifestResponse>;

  verifyWebhookSignature(payload: string, signature: string, secret: string): boolean {
    const expectedSignature = crypto
      .createHmac('sha256', secret)
      .update(payload)
      .digest('hex');
    return crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expectedSignature));
  }

  abstract parseWebhookEvent(payload: any): {
    awbNumber: string;
    eventType: string;
    eventTime: string;
    location?: string;
    status: string;
    description?: string;
    isMilestone: boolean;
    rawPayload: any;
  } | null;

  // Helper methods for normalization
  protected normalizeStatus(courierStatus: string): string {
    // Map courier-specific statuses to our standard statuses
    const statusMap: Record<string, string> = {
      // Override in subclasses
    };
    return statusMap[courierStatus] || courierStatus;
  }

  protected normalizeEventType(courierEventType: string): string {
    const eventMap: Record<string, string> = {
      // Override in subclasses
    };
    return eventMap[courierEventType] || courierEventType;
  }

  protected createTrackingEvent(
    eventType: string,
    eventTime: string,
    status: string,
    options: { location?: string; description?: string; isMilestone?: boolean } = {},
  ): TrackingEvent {
    return {
      eventType: this.normalizeEventType(eventType),
      eventTime,
      location: options.location,
      status: this.normalizeStatus(status),
      description: options.description,
      isMilestone: options.isMilestone ?? false,
    };
  }

  protected generateErrorResponse(error: Error, rawResponse?: any): any {
    return {
      success: false,
      error: error.message,
      rawResponse,
    };
  }

  protected async makeRequest(method: string, url: string, data?: any, headers?: Record<string, string>): Promise<any> {
    // This would use the HTTP client
    // For now, throw not implemented
    throw new Error('HTTP client not implemented in base adapter');
  }
}