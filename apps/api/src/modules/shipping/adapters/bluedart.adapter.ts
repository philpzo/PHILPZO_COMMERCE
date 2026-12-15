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
export class BlueDartAdapter extends BaseCourierAdapter {
  readonly courierType = 'BLUEDART';
  readonly name = 'Blue Dart';

  private apiBaseUrl = 'https://netconnect.bluedart.com/NetConnect/API';
  private username = '';
  private password = '';
  private licenseKey = '';
  private version = '1.3';

  protected createHttpClient(): any {
    return {
      baseURL: this.apiBaseUrl,
      headers: {
        'Content-Type': 'application/xml',
      },
    };
  }

  async initialize(config: Record<string, unknown>): Promise<void> {
    await super.initialize(config);
    this.username = config.username as string;
    this.password = config.password as string;
    this.licenseKey = config.licenseKey as string;
    this.apiBaseUrl = (config.baseUrl as string) || this.apiBaseUrl;
  }

  protected async performTestConnection(): Promise<{ success: boolean; message: string }> {
    try {
      // Blue Dart uses SOAP/XML - test with GetVersion or similar
      return { success: true, message: 'Blue Dart connection test successful (mock)' };
    } catch (error) {
      return { success: false, message: `Blue Dart connection failed: ${error.message}` };
    }
  }

  async createShipment(request: CreateShipmentRequest): Promise<CreateShipmentResponse> {
    try {
      // Blue Dart uses XML/SOAP API
      const xmlPayload = this.buildCreateShipmentXML(request);

      // const response = await this.httpClient.post('/WayBillGeneration', xmlPayload);
      // const data = this.parseXMLResponse(response.data);

      const mockAwb = `BD${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).substring(2, 8).toUpperCase()}`;

      return {
        success: true,
        awbNumber: mockAwb,
        trackingUrl: `https://www.bluedart.com/trackdartresultthirdparty?trackfor=${mockAwb}`,
        labelUrl: `https://netconnect.bluedart.com/label/${mockAwb}`,
        rawResponse: { mock: true, awb: mockAwb },
      };
    } catch (error) {
      return this.generateErrorResponse(error);
    }
  }

  async schedulePickup(request: SchedulePickupRequest): Promise<SchedulePickupResponse> {
    try {
      // Blue Dart pickup scheduling via XML
      const xmlPayload = this.buildSchedulePickupXML(request);

      // const response = await this.httpClient.post('/PickupRequest', xmlPayload);

      return {
        success: true,
        pickupToken: `BD-PICKUP-${Date.now()}`,
        pickupCode: `BD${Math.random().toString(36).substring(2, 6).toUpperCase()}`,
        rawResponse: { mock: true },
      };
    } catch (error) {
      return this.generateErrorResponse(error);
    }
  }

  async cancelShipment(request: CancelShipmentRequest): Promise<CancelShipmentResponse> {
    try {
      // Blue Dart cancellation
      // const response = await this.httpClient.post('/CancelWaybill', { waybill: request.awbNumber });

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
      // Blue Dart tracking
      // const response = await this.httpClient.get('/TrackDart', { params: { waybill: request.awbNumber } });

      const mockEvents: TrackingEvent[] = [
        this.createTrackingEvent('SHIPMENT_CREATED', new Date(Date.now() - 86400000 * 2).toISOString(), 'CREATED', {
          location: 'Origin Center',
          description: 'Shipment booked',
          isMilestone: true,
        }),
        this.createTrackingEvent('PICKED_UP', new Date(Date.now() - 43200000).toISOString(), 'PICKED_UP', {
          location: 'Origin Center',
          description: 'Package collected',
          isMilestone: true,
        }),
        this.createTrackingEvent('IN_TRANSIT', new Date(Date.now() - 1200000).toISOString(), 'IN_TRANSIT', {
          location: 'Transit Hub',
          description: 'In transit',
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
      // Blue Dart label generation
      return {
        success: true,
        labelUrl: `https://netconnect.bluedart.com/label/${request.awbNumber}?format=${request.format}`,
        rawResponse: { mock: true },
      };
    } catch (error) {
      return this.generateErrorResponse(error);
    }
  }

  async generateManifest(request: GenerateManifestRequest): Promise<GenerateManifestResponse> {
    try {
      return {
        success: true,
        manifestUrl: `https://netconnect.bluedart.com/manifests/${request.date}/${request.courierAccountId}`,
        manifestNumber: `BD-MAN-${request.date.replace(/-/g, '')}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`,
        rawResponse: { mock: true },
      };
    } catch (error) {
      return this.generateErrorResponse(error);
    }
  }

  verifyWebhookSignature(payload: string, signature: string, secret: string): boolean {
    // Blue Dart typically uses IP whitelisting + basic auth rather than HMAC
    // If they provide signature, verify it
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
      // Blue Dart webhook format (if they send webhooks)
      const awbNumber = payload.WaybillNo || payload.waybill;
      const eventType = payload.Status || payload.event;
      const eventTime = payload.DateTime || payload.timestamp || new Date().toISOString();
      const location = payload.Location || payload.Station;
      const status = payload.Status;
      const description = payload.Remarks || payload.Description;

      if (!awbNumber || !eventType) return null;

      return {
        awbNumber,
        eventType: this.mapBlueDartEventType(eventType),
        eventTime,
        location,
        status: this.mapBlueDartStatus(status),
        description,
        isMilestone: this.isMilestoneEvent(eventType),
        rawPayload: payload,
      };
    } catch {
      return null;
    }
  }

  private buildCreateShipmentXML(request: CreateShipmentRequest): string {
    // Blue Dart SOAP XML structure
    return `<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
  <soap:Body>
    <GenerateWayBill xmlns="http://tempuri.org/">
      <UserName>${this.username}</UserName>
      <Password>${this.password}</Password>
      <LicenseKey>${this.licenseKey}</LicenseKey>
      <Version>${this.version}</Version>
      <WayBillData>
        <ShipperName>${this.escapeXML(request.pickupLocation.name)}</ShipperName>
        <ShipperAddress>${this.escapeXML(request.pickupLocation.address)}</ShipperAddress>
        <ShipperPinCode>${request.pickupLocation.pincode}</ShipperPinCode>
        <ShipperCity>${this.escapeXML(request.pickupLocation.city || '')}</ShipperCity>
        <ShipperState>${this.escapeXML(request.pickupLocation.state || '')}</ShipperState>
        <ShipperContact>${this.escapeXML(request.pickupLocation.contact)}</ShipperContact>
        <ShipperPhone>${this.escapeXML(request.pickupLocation.phone || '')}</ShipperPhone>
        <ConsigneeName>${this.escapeXML(request.deliveryLocation.name)}</ConsigneeName>
        <ConsigneeAddress>${this.escapeXML(request.deliveryLocation.address)}</ConsigneeAddress>
        <ConsigneePinCode>${request.deliveryLocation.pincode}</ConsigneePinCode>
        <ConsigneeCity>${this.escapeXML(request.deliveryLocation.city || '')}</ConsigneeCity>
        <ConsigneeState>${this.escapeXML(request.deliveryLocation.state || '')}</ConsigneeState>
        <ConsigneeContact>${this.escapeXML(request.deliveryLocation.contact)}</ConsigneeContact>
        <ConsigneePhone>${this.escapeXML(request.deliveryLocation.phone || '')}</ConsigneePhone>
        <ReferenceNo>${request.referenceId}</ReferenceNo>
        <OrderNo>${request.orderId}</OrderNo>
        <Weight>${(request.weightGrams / 1000).toFixed(3)}</Weight>
        <CODAmount>${(request.codAmount / 100).toFixed(2)}</CODAmount>
        <PaymentMode>${request.codAmount > 0 ? 'COD' : 'PREPAID'}</PaymentMode>
        <ProductCode>${request.serviceType}</ProductCode>
      </WayBillData>
    </GenerateWayBill>
  </soap:Body>
</soap:Envelope>`;
  }

  private buildSchedulePickupXML(request: SchedulePickupRequest): string {
    return `<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
  <soap:Body>
    <SchedulePickup xmlns="http://tempuri.org/">
      <UserName>${this.username}</UserName>
      <Password>${this.password}</Password>
      <LicenseKey>${this.licenseKey}</LicenseKey>
      <Version>${this.version}</Version>
      <PickupData>
        <WaybillNo>${request.awbNumber}</WaybillNo>
        <PickupDate>${request.pickupDate}</PickupDate>
        <PickupTimeFrom>${request.pickupTimeSlot.start}</PickupTimeFrom>
        <PickupTimeTo>${request.pickupTimeSlot.end}</PickupTimeTo>
        <Instructions>${this.escapeXML(request.instructions || '')}</Instructions>
      </PickupData>
    </SchedulePickup>
  </soap:Body>
</soap:Envelope>`;
  }

  private escapeXML(str: string): string {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  private parseXMLResponse(xml: string): any {
    // Would use xml2js or similar
    return {};
  }

  private mapBlueDartEventType(eventType: string): string {
    const map: Record<string, string> = {
      'Booked': 'CREATED',
      'Pickup Scheduled': 'PICKUP_SCHEDULED',
      'Picked Up': 'PICKED_UP',
      'In Transit': 'IN_TRANSIT',
      'Out for Delivery': 'OUT_FOR_DELIVERY',
      'Delivered': 'DELIVERED',
      'Delivery Attempted': 'DELIVERY_ATTEMPTED',
      'RTO Initiated': 'RTO_INITIATED',
      'RTO Delivered': 'RTO_DELIVERED',
      'NDR': 'NDR',
      'Exception': 'EXCEPTION',
      'Cancelled': 'CANCELLED',
    };
    return map[eventType] || eventType;
  }

  private mapBlueDartStatus(status: string): string {
    return this.mapBlueDartEventType(status);
  }

  private isMilestoneEvent(eventType: string): boolean {
    const milestones = [
      'Booked',
      'Pickup Scheduled',
      'Picked Up',
      'In Transit',
      'Out for Delivery',
      'Delivered',
      'RTO Initiated',
      'RTO Delivered',
      'NDR',
      'Cancelled',
    ];
    return milestones.includes(eventType);
  }
}