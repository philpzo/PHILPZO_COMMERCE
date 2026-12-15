import { z } from 'zod';
import { PaiseSchema } from './money.js';

// ============================================================
// Date Range Schema
// ============================================================

export const DateRangeSchema = z.object({
  from: z.string().date(),
  to: z.string().date(),
  timezone: z.string().default('Asia/Kolkata'),
});
export type DateRangeDto = z.infer<typeof DateRangeSchema>;

export const DateRangePresetSchema = z.enum([
  'TODAY',
  'YESTERDAY',
  'LAST_7_DAYS',
  'LAST_30_DAYS',
  'THIS_MONTH',
  'LAST_MONTH',
  'THIS_QUARTER',
  'LAST_QUARTER',
  'THIS_YEAR',
  'CUSTOM',
]);
export type DateRangePreset = z.infer<typeof DateRangePresetSchema>;

// ============================================================
// Shipping KPIs
// ============================================================

export const ShippingKpiSchema = z.object({
  totalShipments: z.number().int().nonnegative(),
  deliveredShipments: z.number().int().nonnegative(),
  inTransitShipments: z.number().int().nonnegative(),
  ndrShipments: z.number().int().nonnegative(),
  rtoShipments: z.number().int().nonnegative(),
  cancelledShipments: z.number().int().nonnegative(),
  onTimeDeliveries: z.number().int().nonnegative(),
  lateDeliveries: z.number().int().nonnegative(),
  onTimeDeliveryRate: z.number().min(0).max(100),
  rtoRate: z.number().min(0).max(100),
  ndrRate: z.number().min(0).max(100),
  cancellationRate: z.number().min(0).max(100),
  avgDeliveryDays: z.number().nonnegative(),
  totalCodAmount: PaiseSchema,
  collectedCodAmount: PaiseSchema,
  codCollectionRate: z.number().min(0).max(100),
  totalShippingCost: PaiseSchema,
  avgCostPerShipment: PaiseSchema,
});
export type ShippingKpiDto = z.infer<typeof ShippingKpiSchema>;

// ============================================================
// Courier Performance
// ============================================================

export const CourierPerformanceSchema = z.object({
  courierType: z.string(),
  courierName: z.string(),
  totalShipments: z.number().int().nonnegative(),
  deliveredShipments: z.number().int().nonnegative(),
  onTimeDeliveries: z.number().int().nonnegative(),
  onTimeDeliveryRate: z.number().min(0).max(100),
  avgDeliveryDays: z.number().nonnegative(),
  ndrCount: z.number().int().nonnegative(),
  ndrRate: z.number().min(0).max(100),
  rtoCount: z.number().int().nonnegative(),
  rtoRate: z.number().min(0).max(100),
  cancelledCount: z.number().int().nonnegative(),
  totalCost: PaiseSchema,
  avgCostPerShipment: PaiseSchema,
  totalCodAmount: PaiseSchema,
  collectedCodAmount: PaiseSchema,
  codCollectionRate: z.number().min(0).max(100),
  pickupSuccessRate: z.number().min(0).max(100),
  firstAttemptDeliveryRate: z.number().min(0).max(100),
});
export type CourierPerformanceDto = z.infer<typeof CourierPerformanceSchema>;

// ============================================================
// Zone Performance
// ============================================================

export const ZonePerformanceSchema = z.object({
  zone: z.string(),
  pincodePrefix: z.string(),
  totalShipments: z.number().int().nonnegative(),
  deliveredShipments: z.number().int().nonnegative(),
  onTimeDeliveryRate: z.number().min(0).max(100),
  avgDeliveryDays: z.number().nonnegative(),
  ndrRate: z.number().min(0).max(100),
  rtoRate: z.number().min(0).max(100),
  avgCostPerShipment: PaiseSchema,
  topCouriers: z.array(z.object({
    courierType: z.string(),
    shipments: z.number().int().nonnegative(),
  })),
});
export type ZonePerformanceDto = z.infer<typeof ZonePerformanceSchema>;

// ============================================================
// Daily Trends
// ============================================================

export const DailyTrendSchema = z.object({
  date: z.string().date(),
  shipmentsCreated: z.number().int().nonnegative(),
  shipmentsDelivered: z.number().int().nonnegative(),
  shipmentsInTransit: z.number().int().nonnegative(),
  ndrCount: z.number().int().nonnegative(),
  rtoCount: z.number().int().nonnegative(),
  onTimeDeliveryRate: z.number().min(0).max(100),
  avgDeliveryDays: z.number().nonnegative(),
  totalCost: PaiseSchema,
  totalCodAmount: PaiseSchema,
});
export type DailyTrendDto = z.infer<typeof DailyTrendSchema>;

// ============================================================
// Time Series Data Point
// ============================================================

export const TimeSeriesPointSchema = z.object({
  timestamp: z.string().datetime(),
  value: z.number(),
  label: z.string().optional(),
});
export type TimeSeriesPointDto = z.infer<typeof TimeSeriesPointSchema>;

// ============================================================
// NDR Analytics
// ============================================================

export const NdrAnalyticsSchema = z.object({
  totalNdrCases: z.number().int().nonnegative(),
  openNdrCases: z.number().int().nonnegative(),
  resolvedNdrCases: z.number().int().nonnegative(),
  resolutionRate: z.number().min(0).max(100),
  avgResolutionHours: z.number().nonnegative(),
  byAction: z.record(z.number().int().nonnegative()),
  byReason: z.record(z.number().int().nonnegative()),
  reattemptSuccessRate: z.number().min(0).max(100),
  topNdrReasons: z.array(z.object({
    reason: z.string(),
    count: z.number().int().nonnegative(),
    percentage: z.number().min(0).max(100),
  })),
  ndrByCourier: z.array(z.object({
    courierType: z.string(),
    ndrCount: z.number().int().nonnegative(),
    ndrRate: z.number().min(0).max(100),
  })),
});
export type NdrAnalyticsDto = z.infer<typeof NdrAnalyticsSchema>;

// ============================================================
// Pickup Analytics
// ============================================================

export const PickupAnalyticsSchema = z.object({
  scheduledPickups: z.number().int().nonnegative(),
  completedPickups: z.number().int().nonnegative(),
  missedPickups: z.number().int().nonnegative(),
  pickupSuccessRate: z.number().min(0).max(100),
  avgPickupLeadTimeHours: z.number().nonnegative(),
  byCourier: z.array(z.object({
    courierType: z.string(),
    scheduled: z.number().int().nonnegative(),
    completed: z.number().int().nonnegative(),
    missed: z.number().int().nonnegative(),
    successRate: z.number().min(0).max(100),
  })),
  byTimeSlot: z.array(z.object({
    timeSlot: z.string(),
    scheduled: z.number().int().nonnegative(),
    completed: z.number().int().nonnegative(),
    successRate: z.number().min(0).max(100),
  })),
});
export type PickupAnalyticsDto = z.infer<typeof PickupAnalyticsSchema>;

// ============================================================
// Cost Analytics
// ============================================================

export const CostAnalyticsSchema = z.object({
  totalShippingCost: PaiseSchema,
  avgCostPerShipment: PaiseSchema,
  costByCourier: z.array(z.object({
    courierType: z.string(),
    totalCost: PaiseSchema,
    shipmentCount: z.number().int().nonnegative(),
    avgCost: PaiseSchema,
    percentageOfTotal: z.number().min(0).max(100),
  })),
  costByZone: z.array(z.object({
    zone: z.string(),
    totalCost: PaiseSchema,
    shipmentCount: z.number().int().nonnegative(),
    avgCost: PaiseSchema,
  })),
  costByWeightSlab: z.array(z.object({
    weightSlab: z.string(),
    totalCost: PaiseSchema,
    shipmentCount: z.number().int().nonnegative(),
    avgCost: PaiseSchema,
  })),
  codCosts: PaiseSchema,
  insuranceCosts: PaiseSchema,
  fuelSurchargeCosts: PaiseSchema,
  gstCosts: PaiseSchema,
  costTrend: z.array(TimeSeriesPointSchema),
});
export type CostAnalyticsDto = z.infer<typeof CostAnalyticsSchema>;

// ============================================================
// Exception/Alert Data
// ============================================================

export const ShipmentExceptionSchema = z.object({
  id: z.string().uuid(),
  shipmentId: z.string().uuid(),
  shipmentNumber: z.string(),
  awbNumber: z.string().optional(),
  courierType: z.string(),
  exceptionType: z.enum([
    'DELAYED',
    'NDR',
    'RTO',
    'PICKUP_FAILED',
    'PICKUP_DELAYED',
    'EXCEPTION',
    'LOST',
    'DAMAGED',
  ]),
  severity: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']),
  description: z.string(),
  detectedAt: z.string().datetime(),
  acknowledgedAt: z.string().datetime().nullable(),
  resolvedAt: z.string().datetime().nullable(),
  assignedTo: z.string().nullable(),
  daysOpen: z.number().int().nonnegative(),
});
export type ShipmentExceptionDto = z.infer<typeof ShipmentExceptionSchema>;

export const AlertRuleSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  description: z.string(),
  metric: z.enum([
    'ON_TIME_DELIVERY_RATE',
    'NDR_RATE',
    'RTO_RATE',
    'PICKUP_SUCCESS_RATE',
    'AVG_DELIVERY_DAYS',
    'COD_COLLECTION_RATE',
    'SHIPMENT_DELAY',
    'EXCEPTION_COUNT',
  ]),
  condition: z.enum(['BELOW', 'ABOVE', 'EQUALS']),
  threshold: z.number(),
  severity: z.enum(['INFO', 'WARNING', 'CRITICAL']),
  courierTypes: z.array(z.string()).optional(),
  zones: z.array(z.string()).optional(),
  isActive: z.boolean(),
  notificationChannels: z.array(z.enum(['EMAIL', 'SLACK', 'WEBHOOK', 'SMS'])),
  cooldownMinutes: z.number().int().positive(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type AlertRuleDto = z.infer<typeof AlertRuleSchema>;

export const AlertInstanceSchema = z.object({
  id: z.string().uuid(),
  ruleId: z.string().uuid(),
  ruleName: z.string(),
  metric: z.string(),
  currentValue: z.number(),
  threshold: z.number(),
  severity: z.enum(['INFO', 'WARNING', 'CRITICAL']),
  message: z.string(),
  courierType: z.string().optional(),
  zone: z.string().optional(),
  triggeredAt: z.string().datetime(),
  acknowledgedAt: z.string().datetime().nullable(),
  resolvedAt: z.string().datetime().nullable(),
});
export type AlertInstanceDto = z.infer<typeof AlertInstanceSchema>;

// ============================================================
// Report Schemas
// ============================================================

export const ReportTypeSchema = z.enum([
  'DAILY_SUMMARY',
  'WEEKLY_SUMMARY',
  'MONTHLY_SUMMARY',
  'COURIER_PERFORMANCE',
  'ZONE_PERFORMANCE',
  'NDR_ANALYSIS',
  'COST_ANALYSIS',
  'EXCEPTION_REPORT',
  'CUSTOM',
]);
export type ReportType = z.infer<typeof ReportTypeSchema>;

export const ReportFormatSchema = z.enum(['JSON', 'CSV', 'PDF', 'EXCEL']);
export type ReportFormat = z.infer<typeof ReportFormatSchema>;

export const GenerateReportSchema = z.object({
  type: ReportTypeSchema,
  format: ReportFormatSchema.default('JSON'),
  dateRange: DateRangeSchema,
  courierTypes: z.array(z.string()).optional(),
  zones: z.array(z.string()).optional(),
  vendorId: z.string().uuid().optional(),
  includeCharts: z.boolean().default(false),
  recipients: z.array(z.string().email()).optional(),
});
export type GenerateReportDto = z.infer<typeof GenerateReportSchema>;

export const ScheduledReportSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  type: ReportTypeSchema,
  format: ReportFormatSchema,
  schedule: z.object({
    frequency: z.enum(['DAILY', 'WEEKLY', 'MONTHLY']),
    dayOfWeek: z.number().int().min(0).max(6).optional(), // 0 = Sunday
    dayOfMonth: z.number().int().min(1).max(31).optional(),
    time: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/),
    timezone: z.string().default('Asia/Kolkata'),
  }),
  filters: z.object({
    courierTypes: z.array(z.string()).optional(),
    zones: z.array(z.string()).optional(),
    vendorId: z.string().uuid().optional(),
  }),
  recipients: z.array(z.string().email()),
  isActive: z.boolean(),
  lastRunAt: z.string().datetime().nullable(),
  nextRunAt: z.string().datetime().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type ScheduledReportDto = z.infer<typeof ScheduledReportSchema>;

export const ReportResultSchema = z.object({
  reportId: z.string().uuid(),
  type: ReportTypeSchema,
  format: ReportFormatSchema,
  generatedAt: z.string().datetime(),
  dateRange: DateRangeSchema,
  fileUrl: z.string().url().optional(),
  data: z.record(z.unknown()).optional(),
  summary: z.string().optional(),
});
export type ReportResultDto = z.infer<typeof ReportResultSchema>;

// ============================================================
// Operations Dashboard
// ============================================================

export const OperationsOverviewSchema = z.object({
  shipmentsToday: z.number().int().nonnegative(),
  pickupsScheduledToday: z.number().int().nonnegative(),
  pickupsCompletedToday: z.number().int().nonnegative(),
  deliveriesToday: z.number().int().nonnegative(),
  ndrToday: z.number().int().nonnegative(),
  exceptionsOpen: z.number().int().nonnegative(),
  alertsActive: z.number().int().nonnegative(),
  avgDeliveryDaysToday: z.number().nonnegative(),
});
export type OperationsOverviewDto = z.infer<typeof OperationsOverviewSchema>;

export const ShipmentQueueItemSchema = z.object({
  id: z.string().uuid(),
  shipmentNumber: z.string(),
  awbNumber: z.string().optional(),
  courierType: z.string(),
  status: z.string(),
  pickupScheduledAt: z.string().datetime().nullable(),
  estimatedDeliveryDate: z.string().date().nullable(),
  priority: z.enum(['NORMAL', 'HIGH', 'URGENT']),
  daysInCurrentStatus: z.number().int().nonnegative(),
  exceptionType: z.string().nullable(),
});
export type ShipmentQueueItemDto = z.infer<typeof ShipmentQueueItemSchema>;

// ============================================================
// Query Schemas
// ============================================================

export const GetAnalyticsSchema = z.object({
  dateRange: DateRangeSchema.optional(),
  preset: DateRangePresetSchema.optional(),
  courierTypes: z.array(z.string()).optional(),
  zones: z.array(z.string()).optional(),
  vendorId: z.string().uuid().optional(),
});
export type GetAnalyticsDto = z.infer<typeof GetAnalyticsSchema>;

export const GetExceptionsSchema = z.object({
  status: z.enum(['OPEN', 'ACKNOWLEDGED', 'RESOLVED', 'ALL']).default('OPEN'),
  severity: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL', 'ALL']).default('ALL'),
  courierType: z.string().optional(),
  exceptionType: z.string().optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type GetExceptionsDto = z.infer<typeof GetExceptionsSchema>;

export const GetAlertsSchema = z.object({
  status: z.enum(['ACTIVE', 'ACKNOWLEDGED', 'RESOLVED', 'ALL']).default('ACTIVE'),
  severity: z.enum(['INFO', 'WARNING', 'CRITICAL', 'ALL']).default('ALL'),
  ruleId: z.string().uuid().optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type GetAlertsDto = z.infer<typeof GetAlertsSchema>;

export const AcknowledgeAlertSchema = z.object({
  alertId: z.string().uuid(),
  note: z.string().max(500).optional(),
});
export type AcknowledgeAlertDto = z.infer<typeof AcknowledgeAlertSchema>;

export const ResolveExceptionSchema = z.object({
  exceptionId: z.string().uuid(),
  resolution: z.string().trim().min(5).max(1000),
});
export type ResolveExceptionDto = z.infer<typeof ResolveExceptionSchema>;

// ============================================================
// Response Interfaces
// ============================================================

export interface AnalyticsResponse {
  kpis: ShippingKpiDto;
  courierPerformance: CourierPerformanceDto[];
  zonePerformance: ZonePerformanceDto[];
  dailyTrends: DailyTrendDto[];
  ndrAnalytics: NdrAnalyticsDto;
  pickupAnalytics: PickupAnalyticsDto;
  costAnalytics: CostAnalyticsDto;
  generatedAt: string;
}

export interface OperationsDashboardResponse {
  overview: OperationsOverviewDto;
  pickupQueue: ShipmentQueueItemDto[];
  deliveryQueue: ShipmentQueueItemDto[];
  exceptions: ShipmentExceptionDto[];
  activeAlerts: AlertInstanceDto[];
}

export interface PaginatedResponse<T> {
  items: T[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}