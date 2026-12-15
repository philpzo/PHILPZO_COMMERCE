import { Injectable } from '@nestjs/common';
import type {
  VendorDashboardDto,
  VendorShipmentDetailDto,
} from '@philpzo/contracts';
import { schema } from '@philpzo/database';
import { and, eq, gte, lt, sql, count, sum, avg, desc, inArray } from 'drizzle-orm';
import { DRIZZLE_DB } from '../../infra/database.module';

@Injectable()
export class VendorAnalyticsService {
  constructor(@Inject(DRIZZLE_DB) private readonly db: any) {}

  async getVendorDashboard(
    vendorId: string,
    dateRange: { from: string; to: string },
  ): Promise<VendorDashboardDto> {
    const from = new Date(dateRange.from);
    const to = new Date(dateRange.to);
    to.setHours(23, 59, 59, 999);

    // Get vendor's shipments via vendor_orders
    const vendorOrders = await this.db
      .select({ id: schema.vendorOrders.id })
      .from(schema.vendorOrders)
      .where(eq(schema.vendorOrders.vendorId, vendorId));

    const vendorOrderIds = vendorOrders.map((o) => o.id);

    if (vendorOrderIds.length === 0) {
      return this.getEmptyDashboard(vendorId, dateRange);
    }

    // Get shipments for these vendor orders
    const shipments = await this.db
      .select()
      .from(schema.shipments)
      .where(
        and(
          inArray(schema.shipments.vendorOrderId, vendorOrderIds),
          gte(schema.shipments.createdAt, from),
          lt(schema.shipments.createdAt, to),
        ),
      );

    // Get courier accounts for these shipments
    const accountIds = [...new Set(shipments.map((s) => s.courierAccountId))];
    const accounts = await this.db
      .select({
        account: schema.courierAccounts,
        courier: schema.couriers,
      })
      .from(schema.courierAccounts)
      .leftJoin(schema.couriers, eq(schema.courierAccounts.courierId, schema.couriers.id))
      .where(inArray(schema.courierAccounts.id, accountIds));

    const accountMap = new Map(accounts.map((a) => [a.account.id, a.courier]));

    // Calculate metrics
    const totalShipments = shipments.length;
    const deliveredShipments = shipments.filter((s) => s.status === 'DELIVERED').length;
    const cancelledShipments = shipments.filter((s) => s.status === 'CANCELLED').length;
    const returnedShipments = shipments.filter((s) => s.status === 'RTO_DELIVERED').length;

    const totalCod = shipments.reduce((sum, s) => sum + (s.codAmountPaise || 0), 0);
    const collectedCod = shipments.reduce((sum, s) => sum + (s.codCollectedPaise || 0), 0);

    // Estimate shipping costs
    const shippingCosts = shipments.reduce((sum, s) => {
      const baseCost = 5000;
      const weight = s.weightGrams || 500;
      const weightCost = weight > 500 ? Math.ceil((weight - 500) / 1000) * 1000 : 0;
      const codCost = (s.codAmountPaise || 0) * 0.02;
      const insuranceCost = s.insurancePaise || 0;
      const fuelCost = Math.round((baseCost + weightCost) * 0.05);
      const subtotal = baseCost + weightCost + codCost + insuranceCost + fuelCost;
      const gstCost = Math.round(subtotal * 0.18);
      return sum + subtotal + gstCost;
    }, 0);

    const revenue = totalCod; // Simplified - would be order value
    const netRevenue = revenue - shippingCosts;

    // On-time delivery rate
    const deliveredWithEta = shipments.filter(
      (s) => s.status === 'DELIVERED' && s.deliveredAt && s.estimatedDeliveryDate,
    );
    const onTimeDeliveries = deliveredWithEta.filter(
      (s) => new Date(s.deliveredAt!) <= new Date(s.estimatedDeliveryDate!),
    ).length;
    const onTimeRate = deliveredWithEta.length > 0 ? (onTimeDeliveries / deliveredWithEta.length) * 100 : 0;

    // Avg delivery days
    const deliveryDays = shipments
      .filter((s) => s.status === 'DELIVERED' && s.createdAt && s.deliveredAt)
      .map((s) => (new Date(s.deliveredAt!).getTime() - new Date(s.createdAt!).getTime()) / 86400000);
    const avgDeliveryDays = deliveryDays.length > 0
      ? deliveryDays.reduce((a, b) => a + b, 0) / deliveryDays.length
      : 0;

    // NDR rate
    const ndrShipments = shipments.filter((s) => s.status === 'NDR').length;
    const ndrRate = totalShipments > 0 ? (ndrShipments / totalShipments) * 100 : 0;

    // RTO rate
    const rtoShipments = shipments.filter((s) => s.status === 'RTO_INITIATED' || s.status === 'RTO_DELIVERED').length;
    const rtoRate = totalShipments > 0 ? (rtoShipments / totalShipments) * 100 : 0;

    // First attempt rate
    const firstAttemptDeliveries = shipments.filter(
      (s) => s.status === 'DELIVERED' && !shipments.some((other) =>
        other.shipmentId === s.id && other.eventType === 'NDR'
      )
    ).length;
    // Simplified
    const firstAttemptRate = deliveredShipments > 0 ? (firstAttemptDeliveries / deliveredShipments) * 100 : 0;

    // Courier breakdown
    const courierStats = new Map<string, any>();
    for (const shipment of shipments) {
      const courier = accountMap.get(shipment.courierAccountId);
      if (!courier) continue;

      if (!courierStats.has(courier.type)) {
        courierStats.set(courier.type, {
          courierType: courier.type,
          shipments: 0,
          delivered: 0,
          onTime: 0,
          costs: [],
          ndr: 0,
        });
      }
      const stats = courierStats.get(courier.type);
      stats.shipments++;
      if (shipment.status === 'DELIVERED') {
        stats.delivered++;
        if (shipment.deliveredAt && shipment.estimatedDeliveryDate) {
          if (new Date(shipment.deliveredAt) <= new Date(shipment.estimatedDeliveryDate)) stats.onTime++;
        }
      }
      if (shipment.status === 'NDR') stats.ndr++;
      // Cost estimate
      const baseCost = 5000;
      const weight = shipment.weightGrams || 500;
      const weightCost = weight > 500 ? Math.ceil((weight - 500) / 1000) * 1000 : 0;
      stats.costs.push(baseCost + weightCost);
    }

    const courierBreakdown = Array.from(courierStats.values()).map((stats) => ({
      courierType: stats.courierType,
      shipments: stats.shipments,
      delivered: stats.delivered,
      onTimeRate: stats.delivered > 0 ? (stats.onTime / stats.delivered) * 100 : 0,
      avgCost: stats.costs.length > 0 ? stats.costs.reduce((a, b) => a + b, 0) / stats.costs.length : 0,
      ndrRate: stats.shipments > 0 ? (stats.ndr / stats.shipments) * 100 : 0,
    }));

    // Zone performance
    const zoneStats = new Map<string, any>();
    for (const shipment of shipments) {
      const deliveryLoc = shipment.deliveryLocation as any;
      const pincode = deliveryLoc?.pincode;
      if (!pincode) continue;

      const zone = pincode.substring(0, 3);
      if (!zoneStats.has(zone)) {
        zoneStats.set(zone, { zone, shipments: 0, delivered: 0, onTime: 0, costs: [] });
      }
      const stats = zoneStats.get(zone);
      stats.shipments++;
      if (shipment.status === 'DELIVERED') {
        stats.delivered++;
        if (shipment.deliveredAt && shipment.estimatedDeliveryDate) {
          if (new Date(shipment.deliveredAt) <= new Date(shipment.estimatedDeliveryDate)) stats.onTime++;
        }
      }
      // Cost
      const baseCost = 5000;
      const weight = shipment.weightGrams || 500;
      const weightCost = weight > 500 ? Math.ceil((weight - 500) / 1000) * 1000 : 0;
      stats.costs.push(baseCost + weightCost);
    }

    const zonePerformance = Array.from(zoneStats.values()).map((stats) => ({
      zone: stats.zone,
      shipments: stats.shipments,
      onTimeRate: stats.delivered > 0 ? (stats.onTime / stats.delivered) * 100 : 0,
      avgCost: stats.costs.length > 0 ? stats.costs.reduce((a, b) => a + b, 0) / stats.costs.length : 0,
    }));

    // Cost trends (daily)
    const costTrends = await this.getVendorCostTrends(vendorOrderIds, from, to);

    // Top products - would need order_items join
    const topProducts: any[] = [];

    // Alerts
    const alerts = this.generateVendorAlerts({
      onTimeRate,
      ndrRate,
      rtoRate,
      shippingCosts,
      totalShipments,
    });

    return {
      vendorId,
      period: { from: dateRange.from, to: dateRange.to },
      overview: {
        totalOrders: vendorOrderIds.length,
        totalShipments,
        deliveredOrders: deliveredShipments,
        cancelledOrders: cancelledShipments,
        returnedOrders: returnedShipments,
        revenue,
        shippingCosts,
        netRevenue,
      },
      shippingPerformance: {
        onTimeDeliveryRate: onTimeRate,
        avgDeliveryDays,
        ndrRate,
        rtoRate,
        firstAttemptRate,
      },
      courierBreakdown,
      zonePerformance,
      costTrends,
      topProducts,
      alerts,
    };
  }

  async getVendorShipments(
    vendorId: string,
    query: {
      status?: string;
      courierType?: string;
      page: number;
      limit: number;
      from?: string;
      to?: string;
    },
  ): Promise<VendorShipmentDetailDto> {
    const vendorOrders = await this.db
      .select({ id: schema.vendorOrders.id })
      .from(schema.vendorOrders)
      .where(eq(schema.vendorOrders.vendorId, vendorId));

    const vendorOrderIds = vendorOrders.map((o) => o.id);

    if (vendorOrderIds.length === 0) {
      return { shipments: [], pagination: { page: query.page, limit: query.limit, total: 0, totalPages: 0 } };
    }

    const conditions = [inArray(schema.shipments.vendorOrderId, vendorOrderIds)];

    if (query.status) conditions.push(eq(schema.shipments.status, query.status));
    if (query.from) conditions.push(gte(schema.shipments.createdAt, new Date(query.from)));
    if (query.to) {
      const to = new Date(query.to);
      to.setHours(23, 59, 59, 999);
      conditions.push(lt(schema.shipments.createdAt, to));
    }

    // Get courier accounts for filter
    let courierAccountIds: string[] = [];
    if (query.courierType) {
      const accounts = await this.db
        .select({ id: schema.courierAccounts.id })
        .from(schema.courierAccounts)
        .leftJoin(schema.couriers, eq(schema.courierAccounts.courierId, schema.couriers.id))
        .where(eq(schema.couriers.type, query.courierType));
      courierAccountIds = accounts.map((a) => a.id);
      if (courierAccountIds.length > 0) {
        conditions.push(inArray(schema.shipments.courierAccountId, courierAccountIds));
      } else {
        return { shipments: [], pagination: { page: query.page, limit: query.limit, total: 0, totalPages: 0 } };
      }
    }

    const offset = (query.page - 1) * query.limit;

    const [shipments, totalResult] = await Promise.all([
      this.db
        .select()
        .from(schema.shipments)
        .where(conditions.length ? 1 : 0)
        .orderBy(desc(schema.shipments.createdAt))
        .limit(query.limit)
        .offset(offset),
      this.db
        .select({ count: count() })
        .from(schema.shipments)
        .where(conditions.length ? 1 : 0),
    ]);

    // Get courier info
    const accountIds = [...new Set(shipments.map((s) => s.courierAccountId))];
    const accounts = await this.db
      .select({
        account: schema.courierAccounts,
        courier: schema.couriers,
      })
      .from(schema.courierAccounts)
      .leftJoin(schema.couriers, eq(schema.courierAccounts.courierId, schema.couriers.id))
      .where(inArray(schema.courierAccounts.id, accountIds));

    const accountMap = new Map(accounts.map((a) => [a.account.id, a.courier]));

    // Get NDR info for each shipment
    const shipmentIds = shipments.map((s) => s.id);
    const ndrCases = shipmentIds.length > 0
      ? await this.db
          .select()
          .from(schema.ndrCases)
          .where(inArray(schema.ndrCases.shipmentId, shipmentIds))
      : [];

    const ndrMap = new Map(ndrCases.map((n) => [n.shipmentId, n]));

    const shipmentDetails = shipments.map((s) => {
      const courier = accountMap.get(s.courierAccountId);
      const ndr = ndrMap.get(s.id);

      // Estimate shipping cost
      const baseCost = 5000;
      const weight = s.weightGrams || 500;
      const weightCost = weight > 500 ? Math.ceil((weight - 500) / 1000) * 1000 : 0;
      const codCost = (s.codAmountPaise || 0) * 0.02;
      const insuranceCost = s.insurancePaise || 0;
      const fuelCost = Math.round((baseCost + weightCost) * 0.05);
      const subtotal = baseCost + weightCost + codCost + insuranceCost + fuelCost;
      const gstCost = Math.round(subtotal * 0.18);
      const shippingCost = subtotal + gstCost;

      return {
        id: s.id,
        shipmentNumber: s.shipmentNumber,
        awbNumber: s.awbNumber,
        orderId: s.vendorOrderId,
        status: s.status,
        courierType: courier?.type || 'UNKNOWN',
        createdAt: s.createdAt.toISOString(),
        estimatedDelivery: s.estimatedDeliveryDate?.toISOString().split('T')[0],
        actualDelivery: s.deliveredAt?.toISOString(),
        shippingCost,
        codAmount: s.codAmountPaise,
        isDelayed: s.estimatedDeliveryDate && s.deliveredAt
          ? new Date(s.deliveredAt) > new Date(s.estimatedDeliveryDate)
          : s.estimatedDeliveryDate && !s.deliveredAt && new Date() > new Date(s.estimatedDeliveryDate),
        ndrInfo: ndr
          ? {
              reason: ndr.ndrReason,
              action: ndr.actionTaken,
              resolvedAt: ndr.resolvedAt?.toISOString(),
            }
          : null,
      };
    });

    const total = Number(totalResult[0]?.count) || 0;

    return {
      shipments: shipmentDetails,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  }

  private async getVendorCostTrends(
    vendorOrderIds: string[],
    from: Date,
    to: Date,
  ): Promise<Array<{ date: string; shippingCost: number; revenue: number; margin: number }>> {
    const trends: Array<{ date: string; shippingCost: number; revenue: number; margin: number }> = [];
    const current = new Date(from);
    current.setHours(0, 0, 0, 0);

    while (current <= to) {
      const dayStart = new Date(current);
      const dayEnd = new Date(current);
      dayEnd.setHours(23, 59, 59, 999);

      const dayShipments = await this.db
        .select()
        .from(schema.shipments)
        .where(
          and(
            inArray(schema.shipments.vendorOrderId, vendorOrderIds),
            gte(schema.shipments.createdAt, dayStart),
            lt(schema.shipments.createdAt, dayEnd),
          ),
        );

      let shippingCost = 0;
      let revenue = 0;

      for (const s of dayShipments) {
        const baseCost = 5000;
        const weight = s.weightGrams || 500;
        const weightCost = weight > 500 ? Math.ceil((weight - 500) / 1000) * 1000 : 0;
        const codCost = (s.codAmountPaise || 0) * 0.02;
        const insuranceCost = s.insurancePaise || 0;
        const fuelCost = Math.round((baseCost + weightCost) * 0.05);
        const subtotal = baseCost + weightCost + codCost + insuranceCost + fuelCost;
        const gstCost = Math.round(subtotal * 0.18);
        shippingCost += subtotal + gstCost;
        revenue += s.codAmountPaise || 0;
      }

      trends.push({
        date: current.toISOString().split('T')[0],
        shippingCost,
        revenue,
        margin: revenue > 0 ? ((revenue - shippingCost) / revenue) * 100 : 0,
      });

      current.setDate(current.getDate() + 1);
    }

    return trends;
  }

  private generateVendorAlerts(metrics: {
    onTimeRate: number;
    ndrRate: number;
    rtoRate: number;
    shippingCosts: number;
    totalShipments: number;
  }): Array<{
    type: 'HIGH_NDR' | 'HIGH_RTO' | 'DELAYED_SHIPMENTS' | 'COST_SPIKE' | 'PICKUP_FAILURES';
    message: string;
    severity: 'WARNING' | 'CRITICAL';
    count: number;
  }> {
    const alerts = [];

    if (metrics.ndrRate > 15) {
      alerts.push({
        type: 'HIGH_NDR' as const,
        message: `NDR rate is ${metrics.ndrRate.toFixed(1)}% (threshold: 15%)`,
        severity: metrics.ndrRate > 25 ? 'CRITICAL' as const : 'WARNING' as const,
        count: Math.round(metrics.totalShipments * metrics.ndrRate / 100),
      });
    }

    if (metrics.rtoRate > 10) {
      alerts.push({
        type: 'HIGH_RTO' as const,
        message: `RTO rate is ${metrics.rtoRate.toFixed(1)}% (threshold: 10%)`,
        severity: metrics.rtoRate > 20 ? 'CRITICAL' as const : 'WARNING' as const,
        count: Math.round(metrics.totalShipments * metrics.rtoRate / 100),
      });
    }

    if (metrics.onTimeRate < 80) {
      alerts.push({
        type: 'DELAYED_SHIPMENTS' as const,
        message: `On-time delivery rate is ${metrics.onTimeRate.toFixed(1)}% (threshold: 80%)`,
        severity: metrics.onTimeRate < 60 ? 'CRITICAL' as const : 'WARNING' as const,
        count: Math.round(metrics.totalShipments * (100 - metrics.onTimeRate) / 100),
      });
    }

    // Cost spike would compare with previous period
    if (metrics.shippingCosts > 0 && metrics.totalShipments > 0) {
      const avgCost = metrics.shippingCosts / metrics.totalShipments;
      if (avgCost > 15000) { // ₹150 per shipment
        alerts.push({
          type: 'COST_SPIKE' as const,
          message: `Average shipping cost is ₹${(avgCost / 100).toFixed(0)} per shipment`,
          severity: avgCost > 25000 ? 'CRITICAL' as const : 'WARNING' as const,
          count: metrics.totalShipments,
        });
      }
    }

    return alerts;
  }

  private getEmptyDashboard(vendorId: string, dateRange: { from: string; to: string }): VendorDashboardDto {
    return {
      vendorId,
      period: dateRange,
      overview: {
        totalOrders: 0,
        totalShipments: 0,
        deliveredOrders: 0,
        cancelledOrders: 0,
        returnedOrders: 0,
        revenue: 0,
        shippingCosts: 0,
        netRevenue: 0,
      },
      shippingPerformance: {
        onTimeDeliveryRate: 0,
        avgDeliveryDays: 0,
        ndrRate: 0,
        rtoRate: 0,
        firstAttemptRate: 0,
      },
      courierBreakdown: [],
      zonePerformance: [],
      costTrends: [],
      topProducts: [],
      alerts: [],
    };
  }
}