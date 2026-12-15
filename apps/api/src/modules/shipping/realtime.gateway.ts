import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayConnection,
  OnGatewayDisconnect,
  ConnectedSocket,
  MessageBody,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AnalyticsService } from './analytics.service';
import type { WSEventDto, WSChannel, WSSubscriptionDto, RealTimeKpiDto, LiveShipmentDto, CourierLiveStatusDto } from '@philpzo/contracts';

interface AuthenticatedSocket extends Socket {
  userId?: string;
  realms?: string[];
  subscriptions?: Set<WSChannel>;
}

@WebSocketGateway({
  cors: {
    origin: '*',
  },
  namespace: '/shipping/realtime',
})
@Injectable()
export class RealtimeGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  private connectedClients: Map<string, AuthenticatedSocket> = new Map();
  private channelSubscriptions: Map<WSChannel, Set<string>> = new Map();

  constructor(
    private readonly jwtService: JwtService,
    private readonly analyticsService: AnalyticsService,
  ) {
    // Initialize channel subscriptions
    const channels: WSChannel[] = [
      'OPERATIONS_DASHBOARD',
      'SHIPMENT_UPDATES',
      'PICKUP_QUEUE',
      'DELIVERY_QUEUE',
      'EXCEPTIONS',
      'ALERTS',
      'COURIER_STATUS',
      'VENDOR_NOTIFICATIONS',
      'KPI_STREAM',
    ];
    for (const channel of channels) {
      this.channelSubscriptions.set(channel, new Set());
    }
  }

  async handleConnection(client: AuthenticatedSocket): Promise<void> {
    try {
      // Extract token from handshake auth or query
      const token = client.handshake.auth?.token || client.handshake.query?.token;
      if (!token) {
        client.disconnect();
        return;
      }

      // Verify JWT
      const payload = this.jwtService.verify(token);
      client.userId = payload.sub;
      client.realms = payload.realms || [];
      client.subscriptions = new Set();

      this.connectedClients.set(client.id, client);
      console.log(`Client connected: ${client.id} (user: ${client.userId})`);

      // Send welcome message
      client.emit('connected', { clientId: client.id, timestamp: new Date().toISOString() });
    } catch (error) {
      console.error('WebSocket auth failed:', error);
      client.disconnect();
    }
  }

  handleDisconnect(client: AuthenticatedSocket): void {
    // Clean up subscriptions
    if (client.subscriptions) {
      for (const channel of client.subscriptions) {
        const subscribers = this.channelSubscriptions.get(channel);
        if (subscribers) {
          subscribers.delete(client.id);
        }
      }
    }
    this.connectedClients.delete(client.id);
    console.log(`Client disconnected: ${client.id}`);
  }

  @SubscribeMessage('subscribe')
  handleSubscribe(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: WSSubscriptionDto,
  ): { success: boolean; subscribed: WSChannel[] } {
    const subscribed: WSChannel[] = [];

    for (const channel of data.channels) {
      const subscribers = this.channelSubscriptions.get(channel);
      if (subscribers) {
        subscribers.add(client.id);
        client.subscriptions?.add(channel);
        subscribed.push(channel);
      }
    }

    // Apply filters if provided
    if (data.filters) {
      client.data.filters = data.filters;
    }

    return { success: true, subscribed };
  }

  @SubscribeMessage('unsubscribe')
  handleUnsubscribe(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: { channels: WSChannel[] },
  ): { success: boolean; unsubscribed: WSChannel[] } {
    const unsubscribed: WSChannel[] = [];

    for (const channel of data.channels) {
      const subscribers = this.channelSubscriptions.get(channel);
      if (subscribers) {
        subscribers.delete(client.id);
        client.subscriptions?.delete(channel);
        unsubscribed.push(channel);
      }
    }

    return { success: true, unsubscribed };
  }

  @SubscribeMessage('getKpis')
  async handleGetKpis(@ConnectedSocket() client: AuthenticatedSocket): Promise<RealTimeKpiDto> {
    const operationsDashboard = await this.analyticsService.getOperationsDashboard();
    return operationsDashboard.overview;
  }

  @SubscribeMessage('getLiveShipments')
  async handleGetLiveShipments(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: { status?: string; limit?: number },
  ): Promise<LiveShipmentDto[]> {
    // This would fetch live shipments with filters
    return [];
  }

  // ============================================================
  // Broadcast Methods (called from services)
  // ============================================================

  broadcastToChannel(channel: WSChannel, event: WSEventDto): void {
    const subscribers = this.channelSubscriptions.get(channel);
    if (!subscribers || subscribers.size === 0) return;

    const payload = {
      channel,
      event,
    };

    for (const clientId of subscribers) {
      const client = this.connectedClients.get(clientId);
      if (client && client.connected) {
        // Apply filters
        if (this.passesFilters(client, event)) {
          client.emit('event', payload);
        }
      }
    }
  }

  broadcastKpiUpdate(kpi: RealTimeKpiDto): void {
    this.broadcastToChannel('KPI_STREAM', {
      type: 'KPI_UPDATE',
      timestamp: new Date().toISOString(),
      payload: kpi,
    });
  }

  broadcastShipmentUpdate(shipment: LiveShipmentDto, eventType: WSEventDto['type']): void {
    this.broadcastToChannel('SHIPMENT_UPDATES', {
      type: eventType,
      timestamp: new Date().toISOString(),
      payload: shipment,
    });

    // Also send to relevant queue channels
    if (shipment.status === 'PICKUP_SCHEDULED') {
      this.broadcastToChannel('PICKUP_QUEUE', {
        type: 'PICKUP_QUEUE_UPDATE',
        timestamp: new Date().toISOString(),
        payload: shipment,
      });
    } else if (shipment.status === 'IN_TRANSIT' || shipment.status === 'OUT_FOR_DELIVERY') {
      this.broadcastToChannel('DELIVERY_QUEUE', {
        type: 'DELIVERY_QUEUE_UPDATE',
        timestamp: new Date().toISOString(),
        payload: shipment,
      });
    }
  }

  broadcastException(exception: any, eventType: 'EXCEPTION_CREATED' | 'EXCEPTION_RESOLVED'): void {
    this.broadcastToChannel('EXCEPTIONS', {
      type: eventType,
      timestamp: new Date().toISOString(),
      payload: exception,
    });
  }

  broadcastAlert(alert: any, eventType: 'ALERT_TRIGGERED' | 'ALERT_ACKNOWLEDGED' | 'ALERT_RESOLVED'): void {
    this.broadcastToChannel('ALERTS', {
      type: eventType,
      timestamp: new Date().toISOString(),
      payload: alert,
    });
  }

  broadcastCourierStatus(status: CourierLiveStatusDto): void {
    this.broadcastToChannel('COURIER_STATUS', {
      type: 'COURIER_STATUS_CHANGE',
      timestamp: new Date().toISOString(),
      payload: status,
    });
  }

  private passesFilters(client: AuthenticatedSocket, event: WSEventDto): boolean {
    const filters = client.data?.filters;
    if (!filters) return true;

    if (filters.courierTypes && event.metadata?.courierType) {
      if (!filters.courierTypes.includes(event.metadata.courierType)) return false;
    }

    if (filters.zones && event.metadata?.zone) {
      if (!filters.zones.includes(event.metadata.zone)) return false;
    }

    if (filters.vendorIds && event.metadata?.vendorId) {
      if (!filters.vendorIds.includes(event.metadata.vendorId)) return false;
    }

    if (filters.severity && event.metadata?.severity) {
      if (!filters.severity.includes(event.metadata.severity)) return false;
    }

    return true;
  }

  // Get connected clients count
  getConnectedCount(): number {
    return this.connectedClients.size;
  }

  getChannelSubscribers(channel: WSChannel): number {
    return this.channelSubscriptions.get(channel)?.size || 0;
  }
}