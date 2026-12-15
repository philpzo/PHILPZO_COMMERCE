import type { LocationDto, DimensionsDto } from '@philpzo/contracts';

export interface CreateShipmentRequest {
  referenceId: string; // our shipment ID
  orderId: string; // vendor order ID
  serviceType: string;
  codAmount: number; // in paise
  weightGrams: number;
  dimensions?: DimensionsDto;
  pickupLocation: LocationDto;
  deliveryLocation: LocationDto;
  items: Array<{
    name: string;
    sku: string;
    quantity: number;
    value: number; // in paise
  }>;
}

export interface CreateShipmentResponse {
  success: boolean;
  awbNumber?: string;
  trackingUrl?: string;
  pickupToken?: string;
  labelUrl?: string;
  error?: string;
  rawResponse?: any;
}

export interface SchedulePickupRequest {
  awbNumber: string;
  pickupDate: string; // YYYY-MM-DD
  pickupTimeSlot: { start: string; end: string }; // HH:mm
  pickupLocation: LocationDto;
  instructions?: string;
}

export interface SchedulePickupResponse {
  success: boolean;
  pickupToken?: string;
  pickupCode?: string;
  error?: string;
  rawResponse?: any;
}

export interface CancelShipmentRequest {
  awbNumber: string;
  reason: string;
}

export interface CancelShipmentResponse {
  success: boolean;
  error?: string;
  rawResponse?: any;
}

export interface TrackShipmentRequest {
  awbNumber: string;
}

export interface TrackingEvent {
  eventType: string;
  eventTime: string; // ISO 8601
  location?: string;
  status: string;
  description?: string;
  isMilestone: boolean;
}

export interface TrackShipmentResponse {
  success: boolean;
  awbNumber: string;
  currentStatus: string;
  currentLocation?: string;
  estimatedDeliveryDate?: string; // YYYY-MM-DD
  events: TrackingEvent[];
  deliveredAt?: string;
  isDelivered: boolean;
  error?: string;
  rawResponse?: any;
}

export interface GenerateLabelRequest {
  awbNumber: string;
  format: 'PDF' | 'ZPL' | 'PNG';
  labelType: 'SHIPPING' | 'RETURN' | 'MANIFEST';
}

export interface GenerateLabelResponse {
  success: boolean;
  labelUrl?: string;
  error?: string;
  rawResponse?: any;
}

export interface GenerateManifestRequest {
  courierAccountId: string;
  date: string; // YYYY-MM-DD
  awbNumbers: string[];
}

export interface GenerateManifestResponse {
  success: boolean;
  manifestUrl?: string;
  manifestNumber?: string;
  error?: string;
  rawResponse?: any;
}

export interface CourierAdapter {
  readonly courierType: string;
  readonly name: string;

  /**
   * Initialize the adapter with account credentials
   */
  initialize(config: Record<string, unknown>): Promise<void>;

  /**
   * Test connection to courier API
   */
  testConnection(): Promise<{ success: boolean; message: string }>;

  /**
   * Create a shipment and get AWB
   */
  createShipment(request: CreateShipmentRequest): Promise<CreateShipmentResponse>;

  /**
   * Schedule pickup for an AWB
   */
  schedulePickup(request: SchedulePickupRequest): Promise<SchedulePickupResponse>;

  /**
   * Cancel a shipment
   */
  cancelShipment(request: CancelShipmentRequest): Promise<CancelShipmentResponse>;

  /**
   * Track a shipment by AWB
   */
  trackShipment(request: TrackShipmentRequest): Promise<TrackShipmentResponse>;

  /**
   * Generate shipping label
   */
  generateLabel(request: GenerateLabelRequest): Promise<GenerateLabelResponse>;

  /**
   * Generate daily pickup manifest
   */
  generateManifest(request: GenerateManifestRequest): Promise<GenerateManifestResponse>;

  /**
   * Verify webhook signature
   */
  verifyWebhookSignature(payload: string, signature: string, secret: string): boolean;

  /**
   * Parse webhook payload into normalized tracking event
   */
  parseWebhookEvent(payload: any): {
    awbNumber: string;
    eventType: string;
    eventTime: string;
    location?: string;
    status: string;
    description?: string;
    isMilestone: boolean;
    rawPayload: any;
  } | null;
}