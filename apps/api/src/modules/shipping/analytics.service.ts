import { Injectable } from '@nestjs/common';
import type {
  GetAnalyticsDto,
  ShippingKpiDto,
  CourierPerformanceDto,
  ZonePerformanceDto,
  DailyTrendDto,
  NdrAnalyticsDto,
  PickupAnalyticsDto,
  CostAnalyticsDto,
  AnalyticsResponse,
  OperationsOverviewDto,
  ShipmentQueueItemDto,
  ShipmentExceptionDto,
  AlertInstanceDto,
  OperationsDashboardResponse,
  GetExceptionsDto,
  GetAlertsDto,
  AlertRuleDto,
  ScheduledReportDto,
  GenerateReportDto,
  ReportResultDto,
  DateRangeDto,
} from '@philpzo/contracts';
import { schema } from '@philpzo/database';
import { and, desc, eq, gte, lt, sql, count, sum, avg } from 'drizzle-orm';
import { DRIZZLE_DB } from '../../infra/database.module';

@Injectable()
export class AnalyticsService {
  constructor(@Inject(DRIZZLE_DB) private readonly db: any) {}

  // ============================================================
  // Date Range Helpers
  // ============================================================

  private getDateRange(query: GetAnalyticsDto): { from: Date; to: Date } {
    let from: Date;
    let to: Date;

    if (query.dateRange) {
      from = new Date(query.dateRange.from);
      to = new Date(query.dateRange.to);
      to.setHours(23, 59, 59, 999);
    } else if (query.preset) {
      const now = new Date();
      to = new Date(now);
      to.setHours(23, 59, 59, 999);

      switch (query.preset) {
        case 'TODAY':
          from = new Date(now);
          from.setHours(0, 0, 0, 0);
          break;
        case 'YESTERDAY':
          from = new Date(now);
          from.setDate(from.getDate() - 1);
          from.setHours(0, 0, 0, 0);
          to.setDate(to.getDate() - 1);
          break;
        case 'LAST_7_DAYS':
          from = new Date(now);
          from.setDate(from.getDate() - 7);
          from.setHours(0, 0, 0, 0);
          break;
        case 'LAST_30_DAYS':
          from = new Date(now);
          from.setDate(from.getDate() - 30);
          from.setHours(0, 0, 0, 0);
          break;
        case 'THIS_MONTH':
          from = new Date(now.getFullYear(), now.getMonth(), 1);
          break;
        case 'LAST_MONTH':
          from = new Date(now.getFullYear(), now.getMonth() - 1, 1);
          to = new Date(now.getFullYear(), now.getMonth(), 0);
          to.setHours(23, 59, 59, 999);
          break;
        case 'THIS_QUARTER':
          from = new Date(now.getFullYear(), Math.floor(now.getMonth() / 3) * 3, 1);
          break;
        case 'LAST_QUARTER': {
          const lastQuarterEnd = new Date(now.getFullYear(), Math.floor(now.getMonth() / 3) * 3, 0);
          from = new Date(lastQuarterEnd.getFullYear(), lastQuarterEnd.getMonth() - 2, 1);
          to = lastQuarterEnd;
          break;
        }
        case 'THIS_YEAR':
          from = new Date(now.getFullYear(), 0, 1);
          break;
        default:
          from = new Date(now);
          from.setDate(from.getDate() - 30);
          from.setHours(0, 0, 0, 0);
      }
    } else {
      // Default: last 30 days
      const now = new Date();
      to = new Date(now);
      to.setHours(23, 59, 59, 999);
      from = new Date(now);
      from.setDate(from.getDate() - 30);
      from.setHours(0, 0, 0, 0);
    }

    return { from, to };
  }

  private buildBaseConditions(query: GetAnalyticsDto, dateFrom: Date, dateTo: Date) {
    const conditions = [
      gte(schema.shipments.createdAt, dateFrom),
      lt(schema.shipments.createdAt, dateTo),
    ];

    if (query.courierTypes && query.courierTypes.length > 0) {
      // Need to join with courier_accounts -> couriers
      // For now, skip
    }

    if (query.zones && query.zones.length > 0) {
      // Filter by destination pincode prefix
      // Would need JSON extraction
    }

    return conditions;
  }

  // ============================================================
  // Main Analytics
  // ============================================================

  async getAnalytics(query: GetAnalyticsDto): Promise<AnalyticsResponse> {
    const { from, to } = this.getDateRange(query);
    const conditions = this.buildBaseConditions(query, from, to);

    // Run all queries in parallel
    const [
      kpis,
      courierPerformance,
      zonePerformance,
      dailyTrends,
      ndrAnalytics,
      pickupAnalytics,
      costAnalytics,
    ] = await Promise.all([
      this.getKpis(conditions),
      this.getCourierPerformance(conditions),
      this.getZonePerformance(conditions),
      this.getDailyTrends(from, to, conditions),
      this.getNdrAnalytics(conditions),
      this.getPickupAnalytics(conditions),
      this.getCostAnalytics(conditions),
    ]);

    return {
      kpis,
      courierPerformance,
      zonePerformance,
      dailyTrends,
      ndrAnalytics,
      pickupAnalytics,
      costAnalytics,
      generatedAt: new Date().toISOString(),
    };
  }

  // ============================================================
  // KPIs
  // ============================================================

  private async getKpis(conditions: any[]): Promise<ShippingKpiDto> {
    const baseQuery = this.db
      .select({
        total: count(),
        delivered: count().filter(eq(schema.shipments.status, 'DELIVERED')),
        inTransit: count().filter(sql`${schema.shipments.status} IN ('IN_TRANSIT', 'OUT_FOR_DELIVERY', 'PICKED_UP')`),
        ndr: count().filter(eq(schema.shipments.status, 'NDR')),
        rto: count().filter(sql`${schema.shipments.status} IN ('RTO_INITIATED', 'RTO_DELIVERED')`),
        cancelled: count().filter(eq(schema.shipments.status, 'CANCELLED')),
        onTime: count().filter(
          and(
            eq(schema.shipments.status, 'DELIVERED'),
            sql`${schema.shipments.deliveredAt} <= ${schema.shipments.estimatedDeliveryDate}`,
          ),
        ),
        late: count().filter(
          and(
            eq(schema.shipments.status, 'DELIVERED'),
            sql`${schema.shipments.deliveredAt} > ${schema.shipments.estimatedDeliveryDate}`,
          ),
        ),
        avgDeliveryDays: avg(
          sql`EXTRACT(EPOCH FROM (${schema.shipments.deliveredAt} - ${schema.shipments.createdAt})) / 86400`,
        ).filter(eq(schema.shipments.status, 'DELIVERED')),
        totalCod: sum(schema.shipments.codAmountPaise),
        collectedCod: sum(schema.shipments.codCollectedPaise),
        totalCost: sum(schema.shipments.codAmountPaise), // Would need cost tracking
      })
      .from(schema.shipments)
      .where(conditions.length ? 1 : 0);

    const result = await baseQuery;
    const row = result[0] || {};

    const total = Number(row.total) || 0;
    const delivered = Number(row.delivered) || 0;
    const onTime = Number(row.onTime) || 0;
    const late = Number(row.late) || 0;

    return {
      totalShipments: total,
      deliveredShipments: delivered,
      inTransitShipments: Number(row.inTransit) || 0,
      ndrShipments: Number(row.ndr) || 0,
      rtoShipments: Number(row.rto) || 0,
      cancelledShipments: Number(row.cancelled) || 0,
      onTimeDeliveries: onTime,
      lateDeliveries: late,
      onTimeDeliveryRate: delivered > 0 ? (onTime / delivered) * 100 : 0,
      rtoRate: total > 0 ? (Number(row.rto) / total) * 100 : 0,
      ndrRate: total > 0 ? (Number(row.ndr) / total) * 100 : 0,
      cancellationRate: total > 0 ? (Number(row.cancelled) / total) * 100 : 0,
      avgDeliveryDays: Number(row.avgDeliveryDays) || 0,
      totalCodAmount: Number(row.totalCod) || 0,
      collectedCodAmount: Number(row.collectedCod) || 0,
      codCollectionRate: Number(row.totalCod) > 0 ? (Number(row.collectedCod) / Number(row.totalCod)) * 100 : 0,
      totalShippingCost: Number(row.totalCost) || 0,
      avgCostPerShipment: total > 0 ? Number(row.totalCost) / total : 0,
    };
  }

  // ============================================================
  // Courier Performance
  // ============================================================

  private async getCourierPerformance(conditions: any[]): Promise<CourierPerformanceDto[]> {
    // Get shipments with courier info
    const shipments = await this.db
      .select({
        id: schema.shipments.id,
        status: schema.shipments.status,
        courierAccountId: schema.shipments.courierAccountId,
        createdAt: schema.shipments.createdAt,
        deliveredAt: schema.shipments.deliveredAt,
        estimatedDeliveryDate: schema.shipments.estimatedDeliveryDate,
        codAmountPaise: schema.shipments.codAmountPaise,
        codCollectedPaise: schema.shipments.codCollectedPaise,
        pickupScheduledAt: schema.shipments.pickupScheduledAt,
        pickedUpAt: schema.shipments.pickedUpAt,
      })
      .from(schema.shipments)
      .where(conditions.length ? 1 : 0);

    // Get courier accounts with courier type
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

    // Aggregate by courier type
    const courierStats = new Map<string, any>();

    for (const shipment of shipments) {
      const courier = accountMap.get(shipment.courierAccountId);
      if (!courier) continue;

      const type = courier.type;
      if (!courierStats.has(type)) {
        courierStats.set(type, {
          courierType: type,
          courierName: courier.displayName,
          total: 0,
          delivered: 0,
          onTime: 0,
          deliveryDays: [],
          ndr: 0,
          rto: 0,
          cancelled: 0,
          totalCost: 0,
          totalCod: 0,
          collectedCod: 0,
          pickupsScheduled: 0,
          pickupsCompleted: 0,
          firstAttemptDeliveries: 0,
          totalDeliveries: 0,
        });
      }

      const stats = courierStats.get(type);
      stats.total++;

      if (shipment.status === 'DELIVERED') {
        stats.delivered++;
        stats.totalDeliveries++;
        if (shipment.deliveredAt && shipment.estimatedDeliveryDate) {
          const deliveredDate = new Date(shipment.deliveredAt);
          const estimatedDate = new Date(shipment.estimatedDeliveryDate);
          if (deliveredDate <= estimatedDate) {
            stats.onTime++;
          }
        }
        if (shipment.createdAt && shipment.deliveredAt) {
          const days = (new Date(shipment.deliveredAt).getTime() - new Date(shipment.createdAt).getTime()) / 86400000;
          stats.deliveryDays.push(days);
        }
        // First attempt delivery = delivered without NDR/attempt
        if (shipment.pickedUpAt && shipment.deliveredAt) {
          // Simplified: assume first attempt if no NDR events
          stats.firstAttemptDeliveries++;
        }
      } else if (shipment.status === 'NDR') {
        stats.ndr++;
      } else if (shipment.status === 'RTO_INITIATED' || shipment.status === 'RTO_DELIVERED') {
        stats.rto++;
      } else if (shipment.status === 'CANCELLED') {
        stats.cancelled++;
      }

      stats.totalCost += Number(shipment.codAmountPaise) || 0; // Placeholder
      stats.totalCod += Number(shipment.codAmountPaise) || 0;
      stats.collectedCod += Number(shipment.codCollectedPaise) || 0;

      if (shipment.pickupScheduledAt) stats.pickupsScheduled++;
      if (shipment.pickedUpAt) stats.pickupsCompleted++;
    }

    return Array.from(courierStats.values()).map((stats) => ({
      courierType: stats.courierType,
      courierName: stats.courierName,
      totalShipments: stats.total,
      deliveredShipments: stats.delivered,
      onTimeDeliveries: stats.onTime,
      onTimeDeliveryRate: stats.delivered > 0 ? (stats.onTime / stats.delivered) * 100 : 0,
      avgDeliveryDays: stats.deliveryDays.length > 0
        ? stats.deliveryDays.reduce((a, b) => a + b, 0) / stats.deliveryDays.length
        : 0,
      ndrCount: stats.ndr,
      ndrRate: stats.total > 0 ? (stats.ndr / stats.total) * 100 : 0,
      rtoCount: stats.rto,
      rtoRate: stats.total > 0 ? (stats.rto / stats.total) * 100 : 0,
      cancelledCount: stats.cancelled,
      totalCost: stats.totalCost,
      avgCostPerShipment: stats.total > 0 ? stats.totalCost / stats.total : 0,
      totalCodAmount: stats.totalCod,
      collectedCodAmount: stats.collectedCod,
      codCollectionRate: stats.totalCod > 0 ? (stats.collectedCod / stats.totalCod) * 100 : 0,
      pickupSuccessRate: stats.pickupsScheduled > 0 ? (stats.pickupsCompleted / stats.pickupsScheduled) * 100 : 0,
      firstAttemptDeliveryRate: stats.totalDeliveries > 0 ? (stats.firstAttemptDeliveries / stats.totalDeliveries) * 100 : 0,
    }));
  }

  // ============================================================
  // Zone Performance
  // ============================================================

  private async getZonePerformance(conditions: any[]): Promise<ZonePerformanceDto[]> {
    // Group by destination pincode prefix (first 3 digits)
    const shipments = await this.db
      .select({
        id: schema.shipments.id,
        status: schema.shipments.status,
        deliveryLocation: schema.shipments.deliveryLocation,
        courierAccountId: schema.shipments.courierAccountId,
        createdAt: schema.shipments.createdAt,
        deliveredAt: schema.shipments.deliveredAt,
        estimatedDeliveryDate: schema.shipments.estimatedDeliveryDate,
      })
      .from(schema.shipments)
      .where(conditions.length ? 1 : 0);

    // Get courier accounts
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

    const zoneStats = new Map<string, any>();

    for (const shipment of shipments) {
      const deliveryLoc = shipment.deliveryLocation as any;
      const pincode = deliveryLoc?.pincode;
      if (!pincode) continue;

      const zone = pincode.substring(0, 3); // First 3 digits = zone
      if (!zoneStats.has(zone)) {
        zoneStats.set(zone, {
          zone,
          pincodePrefix: zone,
          total: 0,
          delivered: 0,
          onTime: 0,
          deliveryDays: [],
          ndr: 0,
          rto: 0,
          costs: [],
          courierCounts: new Map<string, number>(),
        });
      }

      const stats = zoneStats.get(zone);
      stats.total++;

      if (shipment.status === 'DELIVERED') {
        stats.delivered++;
        if (shipment.deliveredAt && shipment.estimatedDeliveryDate) {
          const deliveredDate = new Date(shipment.deliveredAt);
          const estimatedDate = new Date(shipment.estimatedDeliveryDate);
          if (deliveredDate <= estimatedDate) stats.onTime++;
        }
        if (shipment.createdAt && shipment.deliveredAt) {
          const days = (new Date(shipment.deliveredAt).getTime() - new Date(shipment.createdAt).getTime()) / 86400000;
          stats.deliveryDays.push(days);
        }
      } else if (shipment.status === 'NDR') {
        stats.ndr++;
      } else if (shipment.status === 'RTO_INITIATED' || shipment.status === 'RTO_DELIVERED') {
        stats.rto++;
      }

      const courier = accountMap.get(shipment.courierAccountId);
      if (courier) {
        const count = stats.courierCounts.get(courier.type) || 0;
        stats.courierCounts.set(courier.type, count + 1);
      }
    }

    return Array.from(zoneStats.values()).map((stats) => ({
      zone: stats.zone,
      pincodePrefix: stats.pincodePrefix,
      totalShipments: stats.total,
      deliveredShipments: stats.delivered,
      onTimeDeliveryRate: stats.delivered > 0 ? (stats.onTime / stats.delivered) * 100 : 0,
      avgDeliveryDays: stats.deliveryDays.length > 0
        ? stats.deliveryDays.reduce((a, b) => a + b, 0) / stats.deliveryDays.length
        : 0,
      ndrRate: stats.total > 0 ? (stats.ndr / stats.total) * 100 : 0,
      rtoRate: stats.total > 0 ? (stats.rto / stats.total) * 100 : 0,
      avgCostPerShipment: 0, // Would calculate from costs
      topCouriers: Array.from(stats.courierCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([courierType, shipments]) => ({ courierType, shipments })),
    }));
  }

  // ============================================================
  // Daily Trends
  // ============================================================

  private async getDailyTrends(from: Date, to: Date, conditions: any[]): Promise<DailyTrendDto[]> {
    const trends: DailyTrendDto[] = [];
    const current = new Date(from);
    current.setHours(0, 0, 0, 0);

    while (current <= to) {
      const dayStart = new Date(current);
      const dayEnd = new Date(current);
      dayEnd.setHours(23, 59, 59, 999);

      const dayConditions = [
        ...conditions,
        gte(schema.shipments.createdAt, dayStart),
        lt(schema.shipments.createdAt, dayEnd),
      ];

      const dayStats = await this.db
        .select({
          created: count().filter(gte(schema.shipments.createdAt, dayStart)),
          delivered: count().filter(
            and(eq(schema.shipments.status, 'DELIVERED'), gte(schema.shipments.deliveredAt, dayStart)),
          ),
          inTransit: count().filter(
            sql`${schema.shipments.status} IN ('IN_TRANSIT', 'OUT_FOR_DELIVERY', 'PICKED_UP')`,
          ),
          ndr: count().filter(eq(schema.shipments.status, 'NDR')),
          rto: count().filter(sql`${schema.shipments.status} IN ('RTO_INITIATED', 'RTO_DELIVERED')`),
          onTime: count().filter(
            and(
              eq(schema.shipments.status, 'DELIVERED'),
              sql`${schema.shipments.deliveredAt} <= ${schema.shipments.estimatedDeliveryDate}`,
            ),
          ),
          avgDays: avg(
            sql`EXTRACT(EPOCH FROM (${schema.shipments.deliveredAt} - ${schema.shipments.createdAt})) / 86400`,
          ).filter(eq(schema.shipments.status, 'DELIVERED')),
          totalCost: sum(schema.shipments.codAmountPaise),
          totalCod: sum(schema.shipments.codAmountPaise),
        })
        .from(schema.shipments)
        .where(dayConditions.length ? 1 : 0);

      const row = dayStats[0] || {};
      const delivered = Number(row.delivered) || 0;
      const onTime = Number(row.onTime) || 0;

      trends.push({
        date: current.toISOString().split('T')[0],
        shipmentsCreated: Number(row.created) || 0,
        shipmentsDelivered: delivered,
        shipmentsInTransit: Number(row.inTransit) || 0,
        ndrCount: Number(row.ndr) || 0,
        rtoCount: Number(row.rto) || 0,
        onTimeDeliveryRate: delivered > 0 ? (onTime / delivered) * 100 : 0,
        avgDeliveryDays: Number(row.avgDays) || 0,
        totalCost: Number(row.totalCost) || 0,
        totalCodAmount: Number(row.totalCod) || 0,
      });

      current.setDate(current.getDate() + 1);
    }

    return trends;
  }

  // ============================================================
  // NDR Analytics
  // ============================================================

  private async getNdrAnalytics(conditions: any[]): Promise<NdrAnalyticsDto> {
    // Get NDR cases in date range
    const ndrCases = await this.db
      .select({
        id: schema.ndrCases.id,
        actionTaken: schema.ndrCases.actionTaken,
        ndrReason: schema.ndrCases.ndrReason,
        reattemptCount: schema.ndrCases.reattemptCount,
        resolvedAt: schema.ndrCases.resolvedAt,
        createdAt: schema.ndrCases.createdAt,
        shipmentId: schema.ndrCases.shipmentId,
      })
      .from(schema.ndrCases)
      .where(conditions.length ? 1 : 0);

    // Get courier for each
    const shipmentIds = [...new Set(ndrCases.map((n) => n.shipmentId))];
    const shipments = await this.db
      .select({
        id: schema.shipments.id,
        courierAccountId: schema.shipments.courierAccountId,
      })
      .from(schema.shipments)
      .where(inArray(schema.shipments.id, shipmentIds));

    const shipmentMap = new Map(shipments.map((s) => [s.id, s.courierAccountId]));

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

    const byAction: Record<string, number> = {};
    const byReason: Record<string, number> = {};
    const courierNdr: Record<string, { ndr: number; total: number }> = {};
    let resolvedCount = 0;
    let totalResolutionHours = 0;
    let reattemptSuccess = 0;
    let reattemptTotal = 0;

    for (const ndr of ndrCases) {
      if (ndr.actionTaken) {
        byAction[ndr.actionTaken] = (byAction[ndr.actionTaken] || 0) + 1;
        if (ndr.actionTaken === 'REATTEMPT') {
          reattemptTotal++;
          if (ndr.resolvedAt) reattemptSuccess++;
        }
      }
      byReason[ndr.ndrReason] = (byReason[ndr.ndrReason] || 0) + 1;

      if (ndr.resolvedAt) {
        resolvedCount++;
        const hours = (new Date(ndr.resolvedAt).getTime() - new Date(ndr.createdAt).getTime()) / 3600000;
        totalResolutionHours += hours;
      }

      const accountId = shipmentMap.get(ndr.shipmentId);
      if (accountId) {
        const courier = accountMap.get(accountId);
        if (courier) {
          if (!courierNdr[courier.type]) courierNdr[courier.type] = { ndr: 0, total: 0 };
          courierNdr[courier.type].ndr++;
        }
      }
    }

    // Get total shipments per courier for rate calculation
    const totalByCourier: Record<string, number> = {};
    const allShipments = await this.db
      .select({ courierAccountId: schema.shipments.courierAccountId })
      .from(schema.shipments)
      .where(conditions.length ? 1 : 0);

    for (const s of allShipments) {
      const courier = accountMap.get(s.courierAccountId);
      if (courier) {
        totalByCourier[courier.type] = (totalByCourier[courier.type] || 0) + 1;
      }
    }

    const topReasons = Object.entries(byReason)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([reason, count]) => ({
        reason,
        count,
        percentage: ndrCases.length > 0 ? (count / ndrCases.length) * 100 : 0,
      }));

    const ndrByCourier = Object.entries(courierNdr).map(([courierType, data]) => ({
      courierType,
      ndrCount: data.ndr,
      ndrRate: totalByCourier[courierType] > 0 ? (data.ndr / totalByCourier[courierType]) * 100 : 0,
    }));

    return {
      totalNdrCases: ndrCases.length,
      openNdrCases: ndrCases.filter((n) => !n.resolvedAt).length,
      resolvedNdrCases: resolvedCount,
      resolutionRate: ndrCases.length > 0 ? (resolvedCount / ndrCases.length) * 100 : 0,
      avgResolutionHours: resolvedCount > 0 ? totalResolutionHours / resolvedCount : 0,
      byAction,
      byReason,
      reattemptSuccessRate: reattemptTotal > 0 ? (reattemptSuccess / reattemptTotal) * 100 : 0,
      topNdrReasons: topReasons,
      ndrByCourier,
    };
  }

  // ============================================================
  // Pickup Analytics
  // ============================================================

  private async getPickupAnalytics(conditions: any[]): Promise<PickupAnalyticsDto> {
    const pickups = await this.db
      .select({
        id: schema.shipments.id,
        status: schema.shipments.status,
        pickupScheduledAt: schema.shipments.pickupScheduledAt,
        pickedUpAt: schema.shipments.pickedUpAt,
        courierAccountId: schema.shipments.courierAccountId,
      })
      .from(schema.shipments)
      .where(
        and(...conditions, sql`${schema.shipments.pickupScheduledAt} IS NOT NULL`),
      );

    // Get courier accounts
    const accountIds = [...new Set(pickups.map((p) => p.courierAccountId))];
    const accounts = await this.db
      .select({
        account: schema.courierAccounts,
        courier: schema.couriers,
      })
      .from(schema.courierAccounts)
      .leftJoin(schema.couriers, eq(schema.courierAccounts.courierId, schema.couriers.id))
      .where(inArray(schema.courierAccounts.id, accountIds));

    const accountMap = new Map(accounts.map((a) => [a.account.id, a.courier]));

    const byCourier: Record<string, { scheduled: number; completed: number; missed: number }> = {};
    const byTimeSlot: Record<string, { scheduled: number; completed: number }> = {};

    let scheduled = 0;
    let completed = 0;

    for (const pickup of pickups) {
      scheduled++;
      if (pickup.pickedUpAt) {
        completed++;
      }

      const courier = accountMap.get(pickup.courierAccountId);
      const courierType = courier?.type || 'UNKNOWN';

      if (!byCourier[courierType]) {
        byCourier[courierType] = { scheduled: 0, completed: 0, missed: 0 };
      }
      byCourier[courierType].scheduled++;
      if (pickup.pickedUpAt) {
        byCourier[courierType].completed++;
      } else {
        byCourier[courierType].missed++;
      }

      // Time slot analysis
      if (pickup.pickupScheduledAt) {
        const hour = new Date(pickup.pickupScheduledAt).getHours();
        const slot = `${hour.toString().padStart(2, '0')}:00-${hour.toString().padStart(2, '0')}:59`;
        if (!byTimeSlot[slot]) byTimeSlot[slot] = { scheduled: 0, completed: 0 };
        byTimeSlot[slot].scheduled++;
        if (pickup.pickedUpAt) byTimeSlot[slot].completed++;
      }
    }

    const missed = scheduled - completed;

    return {
      scheduledPickups: scheduled,
      completedPickups: completed,
      missedPickups: missed,
      pickupSuccessRate: scheduled > 0 ? (completed / scheduled) * 100 : 0,
      avgPickupLeadTimeHours: 0, // Would calculate from scheduled vs actual
      byCourier: Object.entries(byCourier).map(([courierType, data]) => ({
        courierType,
        scheduled: data.scheduled,
        completed: data.completed,
        missed: data.missed,
        successRate: data.scheduled > 0 ? (data.completed / data.scheduled) * 100 : 0,
      })),
      byTimeSlot: Object.entries(byTimeSlot).map(([timeSlot, data]) => ({
        timeSlot,
        scheduled: data.scheduled,
        completed: data.completed,
        successRate: data.scheduled > 0 ? (data.completed / data.scheduled) * 100 : 0,
      })),
    };
  }

  // ============================================================
  // Cost Analytics
  // ============================================================

  private async getCostAnalytics(conditions: any[]): Promise<CostAnalyticsDto> {
    const shipments = await this.db
      .select({
        courierAccountId: schema.shipments.courierAccountId,
        weightGrams: schema.shipments.weightGrams,
        codAmountPaise: schema.shipments.codAmountPaise,
        insurancePaise: schema.shipments.insurancePaise,
        createdAt: schema.shipments.createdAt,
      })
      .from(schema.shipments)
      .where(conditions.length ? 1 : 0);

    // Get courier accounts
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

    const byCourier: Record<string, { totalCost: number; count: number }> = {};
    const byZone: Record<string, { totalCost: number; count: number }> = {};
    const byWeightSlab: Record<string, { totalCost: number; count: number }> = {};

    let totalCost = 0;
    let totalCod = 0;
    let totalInsurance = 0;
    let totalFuel = 0;
    let totalGst = 0;

    for (const shipment of shipments) {
      // Simplified cost calculation
      const baseCost = 5000; // Base rate in paise
      const weight = shipment.weightGrams || 500;
      const weightCost = weight > 500 ? Math.ceil((weight - 500) / 1000) * 1000 : 0;
      const codCost = (shipment.codAmountPaise || 0) * 0.02; // 2% COD fee
      const insuranceCost = shipment.insurancePaise || 0;
      const fuelCost = Math.round((baseCost + weightCost) * 0.05); // 5% fuel
      const subtotal = baseCost + weightCost + codCost + insuranceCost + fuelCost;
      const gstCost = Math.round(subtotal * 0.18);
      const total = subtotal + gstCost;

      totalCost += total;
      totalCod += codCost;
      totalInsurance += insuranceCost;
      totalFuel += fuelCost;
      totalGst += gstCost;

      const courier = accountMap.get(shipment.courierAccountId);
      if (courier) {
        if (!byCourier[courier.type]) byCourier[courier.type] = { totalCost: 0, count: 0 };
        byCourier[courier.type].totalCost += total;
        byCourier[courier.type].count++;
      }

      // Zone (from delivery location - simplified)
      const zone = 'DEFAULT';
      if (!byZone[zone]) byZone[zone] = { totalCost: 0, count: 0 };
      byZone[zone].totalCost += total;
      byZone[zone].count++;

      // Weight slab
      const slab = weight <= 500 ? '0-500g' : weight <= 1000 ? '500g-1kg' : weight <= 5000 ? '1-5kg' : '5kg+';
      if (!byWeightSlab[slab]) byWeightSlab[slab] = { totalCost: 0, count: 0 };
      byWeightSlab[slab].totalCost += total;
      byWeightSlab[slab].count++;
    }

    const costByCourier = Object.entries(byCourier).map(([courierType, data]) => ({
      courierType,
      totalCost: data.totalCost,
      shipmentCount: data.count,
      avgCost: data.count > 0 ? data.totalCost / data.count : 0,
      percentageOfTotal: totalCost > 0 ? (data.totalCost / totalCost) * 100 : 0,
    }));

    const costByZone = Object.entries(byZone).map(([zone, data]) => ({
      zone,
      totalCost: data.totalCost,
      shipmentCount: data.count,
      avgCost: data.count > 0 ? data.totalCost / data.count : 0,
    }));

    const costByWeightSlab = Object.entries(byWeightSlab).map(([weightSlab, data]) => ({
      weightSlab,
      totalCost: data.totalCost,
      shipmentCount: data.count,
      avgCost: data.count > 0 ? data.totalCost / data.count : 0,
    }));

    // Cost trend (last 30 days)
    const costTrend = await this.getCostTrend(conditions);

    return {
      totalShippingCost: totalCost,
      avgCostPerShipment: shipments.length > 0 ? totalCost / shipments.length : 0,
      costByCourier,
      costByZone,
      costByWeightSlab,
      codCosts: totalCod,
      insuranceCosts: totalInsurance,
      fuelSurchargeCosts: totalFuel,
      gstCosts: totalGst,
      costTrend,
    };
  }

  private async getCostTrend(conditions: any[]): Promise<any[]> {
    // Simplified - would group by day
    return [];
  }

  // ============================================================
  // Operations Dashboard
  // ============================================================

  async getOperationsDashboard(): Promise<OperationsDashboardResponse> {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    const [
      shipmentsToday,
      pickupsScheduledToday,
      pickupsCompletedToday,
      deliveriesToday,
      ndrToday,
      exceptionsOpen,
      alertsActive,
      avgDeliveryDaysToday,
      pickupQueue,
      deliveryQueue,
      exceptions,
      activeAlerts,
    ] = await Promise.all([
      this.getCountToday(schema.shipments.createdAt),
      this.getCountToday(schema.shipments.pickupScheduledAt),
      this.getCountToday(schema.shipments.pickedUpAt),
      this.getCountToday(schema.shipments.deliveredAt, 'DELIVERED'),
      this.getCountToday(schema.ndrCases.createdAt),
      this.getOpenExceptionsCount(),
      this.getActiveAlertsCount(),
      this.getAvgDeliveryDaysToday(),
      this.getPickupQueue(),
      this.getDeliveryQueue(),
      this.getOpenExceptions(),
      this.getActiveAlerts(),
    ]);

    return {
      overview: {
        shipmentsToday,
        pickupsScheduledToday,
        pickupsCompletedToday,
        deliveriesToday,
        ndrToday,
        exceptionsOpen,
        alertsActive,
        avgDeliveryDaysToday,
      },
      pickupQueue,
      deliveryQueue,
      exceptions,
      activeAlerts,
    };
  }

  private async getCountToday(dateColumn: any, status?: string): Promise<number> {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    const conditions = [
      gte(dateColumn, today),
      lt(dateColumn, tomorrow),
    ];

    if (status) {
      conditions.push(eq(schema.shipments.status, status));
    }

    const result = await this.db
      .select({ count: count() })
      .from(schema.shipments)
      .where(conditions.length ? 1 : 0);

    return Number(result[0]?.count) || 0;
  }

  private async getAvgDeliveryDaysToday(): Promise<number> {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    const result = await this.db
      .select({
        avgDays: avg(
          sql`EXTRACT(EPOCH FROM (${schema.shipments.deliveredAt} - ${schema.shipments.createdAt})) / 86400`,
        ),
      })
      .from(schema.shipments)
      .where(
        and(
          eq(schema.shipments.status, 'DELIVERED'),
          gte(schema.shipments.deliveredAt, today),
          lt(schema.shipments.deliveredAt, tomorrow),
        ),
      );

    return Number(result[0]?.avgDays) || 0;
  }

  private async getPickupQueue(): Promise<ShipmentQueueItemDto[]> {
    const shipments = await this.db
      .select({
        id: schema.shipments.id,
        shipmentNumber: schema.shipments.shipmentNumber,
        awbNumber: schema.shipments.awbNumber,
        status: schema.shipments.status,
        pickupScheduledAt: schema.shipments.pickupScheduledAt,
        estimatedDeliveryDate: schema.shipments.estimatedDeliveryDate,
        courierAccountId: schema.shipments.courierAccountId,
      })
      .from(schema.shipments)
      .where(
        and(
          eq(schema.shipments.status, 'PICKUP_SCHEDULED'),
          sql`${schema.shipments.pickupScheduledAt} IS NOT NULL`,
        ),
      )
      .orderBy(schema.shipments.pickupScheduledAt)
      .limit(50);

    // Get courier types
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

    return shipments.map((s) => {
      const courier = accountMap.get(s.courierAccountId);
      const daysInStatus = s.pickupScheduledAt
        ? Math.floor((Date.now() - new Date(s.pickupScheduledAt).getTime()) / 86400000)
        : 0;

      return {
        id: s.id,
        shipmentNumber: s.shipmentNumber,
        awbNumber: s.awbNumber,
        courierType: courier?.type || 'UNKNOWN',
        status: s.status,
        pickupScheduledAt: s.pickupScheduledAt?.toISOString() || null,
        estimatedDeliveryDate: s.estimatedDeliveryDate?.toISOString().split('T')[0] || null,
        priority: daysInStatus > 1 ? 'HIGH' : 'NORMAL',
        daysInCurrentStatus: daysInStatus,
        exceptionType: null,
      };
    });
  }

  private async getDeliveryQueue(): Promise<ShipmentQueueItemDto[]> {
    const shipments = await this.db
      .select({
        id: schema.shipments.id,
        shipmentNumber: schema.shipments.shipmentNumber,
        awbNumber: schema.shipments.awbNumber,
        status: schema.shipments.status,
        pickupScheduledAt: schema.shipments.pickupScheduledAt,
        estimatedDeliveryDate: schema.shipments.estimatedDeliveryDate,
        courierAccountId: schema.shipments.courierAccountId,
      })
      .from(schema.shipments)
      .where(
        sql`${schema.shipments.status} IN ('IN_TRANSIT', 'OUT_FOR_DELIVERY')`,
      )
      .orderBy(schema.shipments.estimatedDeliveryDate)
      .limit(50);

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

    return shipments.map((s) => {
      const courier = accountMap.get(s.courierAccountId);
      return {
        id: s.id,
        shipmentNumber: s.shipmentNumber,
        awbNumber: s.awbNumber,
        courierType: courier?.type || 'UNKNOWN',
        status: s.status,
        pickupScheduledAt: s.pickupScheduledAt?.toISOString() || null,
        estimatedDeliveryDate: s.estimatedDeliveryDate?.toISOString().split('T')[0] || null,
        priority: s.status === 'OUT_FOR_DELIVERY' ? 'HIGH' : 'NORMAL',
        daysInCurrentStatus: 0,
        exceptionType: null,
      };
    });
  }

  private async getOpenExceptionsCount(): Promise<number> {
    // Would query exceptions table
    return 0;
  }

  private async getActiveAlertsCount(): Promise<number> {
    // Would query alerts table
    return 0;
  }

  private async getOpenExceptions(): Promise<ShipmentExceptionDto[]> {
    // Would query exceptions table
    return [];
  }

  private async getActiveAlerts(): Promise<AlertInstanceDto[]> {
    // Would query alerts table
    return [];
  }

  // ============================================================
  // Exceptions & Alerts (placeholder implementations)
  // ============================================================

  async getExceptions(query: GetExceptionsDto): Promise<{ items: ShipmentExceptionDto[]; pagination: any }> {
    return { items: [], pagination: { page: query.page, limit: query.limit, total: 0, totalPages: 0 } };
  }

  async getAlerts(query: GetAlertsDto): Promise<{ items: AlertInstanceDto[]; pagination: any }> {
    return { items: [], pagination: { page: query.page, limit: query.limit, total: 0, totalPages: 0 } };
  }

  async acknowledgeAlert(dto: any): Promise<AlertInstanceDto> {
    throw new Error('Not implemented');
  }

  async resolveException(dto: any): Promise<ShipmentExceptionDto> {
    throw new Error('Not implemented');
  }

  // ============================================================
  // Reports (placeholder)
  // ============================================================

  async generateReport(dto: GenerateReportDto): Promise<ReportResultDto> {
    return {
      reportId: 'mock-report-id',
      type: dto.type,
      format: dto.format,
      generatedAt: new Date().toISOString(),
      dateRange: dto.dateRange,
      data: {},
    };
  }

  async getScheduledReports(): Promise<ScheduledReportDto[]> {
    return [];
  }

  async createScheduledReport(dto: any): Promise<ScheduledReportDto> {
    throw new Error('Not implemented');
  }
}

// Need to import inArray
import { inArray } from 'drizzle-orm';