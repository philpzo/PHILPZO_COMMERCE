import { z } from 'zod';
import { PaiseSchema } from './money.js';

// ============================================================
// WebSocket Events
// ============================================================

export const WSEventTypeSchema = z.enum([
  'SHIPMENT_CREATED',
  'SHIPMENT_UPDATED',
  'AWB_ASSIGNED',
  'PICKUP_SCHEDULED',
  'PICKED_UP',
  'IN_TRANSIT',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'DELIVERY_ATTEMPTED',
  'NDR',
  'RTO_INITIATED',
  'RTO_DELIVERED',
  'CANCELLED',
  'EXCEPTION',
  'MANIFEST_GENERATED',
  'LABEL_GENERATED',
  'ALERT_TRIGGERED',
  'ALERT_ACKNOWLEDGED',
  'ALERT_RESOLVED',
  'EXCEPTION_CREATED',
  'EXCEPTION_RESOLVED',
  'KPI_UPDATE',
  'COURIER_STATUS_CHANGE',
]);
export type WSEventType = z.infer<typeof WSEventTypeSchema>;

export const WSEventSchema = z.object({
  type: WSEventTypeSchema,
  timestamp: z.string().datetime(),
  payload: z.record(z.unknown()),
  metadata: z.object({
    courierType: z.string().optional(),
    zone: z.string().optional(),
    vendorId: z.string().uuid().optional(),
    severity: z.enum(['INFO', 'WARNING', 'CRITICAL']).optional(),
  }).optional(),
});
export type WSEventDto = z.infer<typeof WSEventSchema>;

export const WSConnectionSchema = z.object({
  userId: z.string().uuid(),
  realms: z.array(z.string()),
  subscriptions: z.array(z.string()), // channel names
  connectedAt: z.string().datetime(),
});
export type WSConnectionDto = z.infer<typeof WSConnectionSchema>;

// ============================================================
// Real-time Dashboard Data
// ============================================================

export const RealTimeKpiSchema = z.object({
  shipmentsToday: z.number().int().nonnegative(),
  pickupsScheduled: z.number().int().nonnegative(),
  pickupsCompleted: z.number().int().nonnegative(),
  pickupsPending: z.number().int().nonnegative(),
  inTransit: z.number().int().nonnegative(),
  outForDelivery: z.number().int().nonnegative(),
  deliveriesToday: z.number().int().nonnegative(),
  ndrToday: z.number().int().nonnegative(),
  rtoToday: z.number().int().nonnegative(),
  exceptionsOpen: z.number().int().nonnegative(),
  alertsActive: z.number().int().nonnegative(),
  onTimeRate: z.number().min(0).max(100),
  avgDeliveryDays: z.number().nonnegative(),
  lastUpdated: z.string().datetime(),
});
export type RealTimeKpiDto = z.infer<typeof RealTimeKpiSchema>;

export const LiveShipmentSchema = z.object({
  id: z.string().uuid(),
  shipmentNumber: z.string(),
  awbNumber: z.string().optional(),
  courierType: z.string(),
  status: z.string(),
  currentLocation: z.string().optional(),
  estimatedDelivery: z.string().date().optional(),
  pickupScheduledAt: z.string().datetime().optional(),
  daysInStatus: z.number().int().nonnegative(),
  priority: z.enum(['NORMAL', 'HIGH', 'URGENT']),
  isDelayed: z.boolean(),
  delayReason: z.string().optional(),
});
export type LiveShipmentDto = z.infer<typeof LiveShipmentSchema>;

export const CourierLiveStatusSchema = z.object({
  courierType: z.string(),
  courierName: z.string(),
  isHealthy: z.boolean(),
  lastWebhookAt: z.string().datetime().nullable(),
  shipmentsToday: z.number().int().nonnegative(),
  pickupsCompleted: z.number().int().nonnegative(),
  pickupsPending: z.number().int().nonnegative(),
  ndrCount: z.number().int().nonnegative(),
  avgDeliveryDays: z.number().nonnegative(),
  apiLatencyMs: z.number().int().nonnegative().optional(),
  errorRate: z.number().min(0).max(100).optional(),
});
export type CourierLiveStatusDto = z.infer<typeof CourierLiveStatusSchema>;

// ============================================================
// Predictive Analytics
// ============================================================

export const DeliveryPredictionSchema = z.object({
  shipmentId: z.string().uuid(),
  awbNumber: z.string().optional(),
  predictedDeliveryDate: z.string().date(),
  predictedDeliveryWindow: z.object({
    start: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/),
    end: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/),
  }),
  confidence: z.number().min(0).max(100),
  factors: z.array(z.object({
    factor: z.string(),
    impact: z.enum(['POSITIVE', 'NEGATIVE', 'NEUTRAL']),
    description: z.string(),
  })),
  modelVersion: z.string(),
  generatedAt: z.string().datetime(),
});
export type DeliveryPredictionDto = z.infer<typeof DeliveryPredictionSchema>;

export const BulkPredictionRequestSchema = z.object({
  shipmentIds: z.array(z.string().uuid()).min(1).max(1000),
  includeFactors: z.boolean().default(true),
});
export type BulkPredictionRequestDto = z.infer<typeof BulkPredictionRequestSchema>;

export const ModelMetricsSchema = z.object({
  modelName: z.string(),
  version: z.string(),
  maeDays: z.number().nonnegative(), // Mean Absolute Error in days
  rmseDays: z.number().nonnegative(),
  mape: z.number().min(0).max(100), // Mean Absolute Percentage Error
  accuracyWithin1Day: z.number().min(0).max(100),
  accuracyWithin2Days: z.number().min(0).max(100),
  trainingDate: z.string().datetime(),
  trainingSamples: z.number().int().positive(),
  features: z.array(z.string()),
  lastEvaluated: z.string().datetime(),
});
export type ModelMetricsDto = z.infer<typeof ModelMetricsSchema>;

export const PredictionFeatureSchema = z.object({
  name: z.string(),
  importance: z.number().min(0).max(1),
  description: z.string(),
});
export type PredictionFeatureDto = z.infer<typeof PredictionFeatureSchema>;

// ============================================================
// Cost Optimization
// ============================================================

export const CourierOptionSchema = z.object({
  courierType: z.string(),
  courierName: z.string(),
  serviceType: z.string(),
  estimatedCost: PaiseSchema,
  estimatedDeliveryDays: z.number().int().positive(),
  onTimeRate: z.number().min(0).max(100),
  ndrRate: z.number().min(0).max(100),
  pickupSuccessRate: z.number().min(0).max(100),
  codSupported: z.boolean(),
  insuranceSupported: z.boolean(),
  confidence: z.number().min(0).max(100),
});
export type CourierOptionDto = z.infer<typeof CourierOptionSchema>;

export const OptimizationRequestSchema = z.object({
  destinationPincode: z.string().trim().length(6).regex(/^\d{6}$/),
  weightGrams: z.number().int().positive(),
  valuePaise: PaiseSchema,
  codRequired: z.boolean().default(false),
  insuranceRequired: z.boolean().default(false),
  serviceLevel: z.enum(['ECONOMY', 'STANDARD', 'EXPRESS', 'SAME_DAY']).default('STANDARD'),
  vendorId: z.string().uuid().optional(),
  preferredCouriers: z.array(z.string()).optional(),
  excludedCouriers: z.array(z.string()).optional(),
});
export type OptimizationRequestDto = z.infer<typeof OptimizationRequestSchema>;

export const OptimizationResultSchema = z.object({
  recommended: CourierOptionSchema,
  alternatives: z.array(CourierOptionSchema),
  savings: PaiseSchema, // vs most expensive option
  savingsPercentage: z.number().min(0).max(100),
  rationale: z.string(),
  constraints: z.array(z.string()),
});
export type OptimizationResultDto = z.infer<typeof OptimizationResultSchema>;

export const CostOptimizationRuleSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  description: z.string(),
  condition: z.object({
    minWeightGrams: z.number().int().nonnegative().optional(),
    maxWeightGrams: z.number().int().positive().optional(),
    minValuePaise: PaiseSchema.optional(),
    maxValuePaise: PaiseSchema.optional(),
    zones: z.array(z.string()).optional(),
    serviceLevels: z.array(z.string()).optional(),
    codRequired: z.boolean().optional(),
  }),
  action: z.object({
    preferredCouriers: z.array(z.string()),
    excludedCouriers: z.array(z.string()),
    maxCostPerKg: PaiseSchema.optional(),
    maxDeliveryDays: z.number().int().positive().optional(),
  }),
  priority: z.number().int().default(0),
  isActive: z.boolean().default(true),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type CostOptimizationRuleDto = z.infer<typeof CostOptimizationRuleSchema>;

// ============================================================
// Vendor Analytics Portal
// ============================================================

export const VendorDashboardSchema = z.object({
  vendorId: z.string().uuid(),
  period: z.object({
    from: z.string().date(),
    to: z.string().date(),
  }),
  overview: z.object({
    totalOrders: z.number().int().nonnegative(),
    totalShipments: z.number().int().nonnegative(),
    deliveredOrders: z.number().int().nonnegative(),
    cancelledOrders: z.number().int().nonnegative(),
    returnedOrders: z.number().int().nonnegative(),
    revenue: PaiseSchema,
    shippingCosts: PaiseSchema,
    netRevenue: PaiseSchema,
  }),
  shippingPerformance: z.object({
    onTimeDeliveryRate: z.number().min(0).max(100),
    avgDeliveryDays: z.number().nonnegative(),
    ndrRate: z.number().min(0).max(100),
    rtoRate: z.number().min(0).max(100),
    firstAttemptRate: z.number().min(0).max(100),
  }),
  courierBreakdown: z.array(z.object({
    courierType: z.string(),
    shipments: z.number().int().nonnegative(),
    delivered: z.number().int().nonnegative(),
    onTimeRate: z.number().min(0).max(100),
    avgCost: PaiseSchema,
    ndrRate: z.number().min(0).max(100),
  })),
  zonePerformance: z.array(z.object({
    zone: z.string(),
    shipments: z.number().int().nonnegative(),
    onTimeRate: z.number().min(0).max(100),
    avgCost: PaiseSchema,
  })),
  costTrends: z.array(z.object({
    date: z.string().date(),
    shippingCost: PaiseSchema,
    revenue: PaiseSchema,
    margin: z.number(), // percentage
  })),
  topProducts: z.array(z.object({
    productId: z.string().uuid(),
    productName: z.string(),
    unitsShipped: z.number().int().nonnegative(),
    revenue: PaiseSchema,
    returnRate: z.number().min(0).max(100),
  })),
  alerts: z.array(z.object({
    type: z.enum(['HIGH_NDR', 'HIGH_RTO', 'DELAYED_SHIPMENTS', 'COST_SPIKE', 'PICKUP_FAILURES']),
    message: z.string(),
    severity: z.enum(['WARNING', 'CRITICAL']),
    count: z.number().int().nonnegative(),
  })),
});
export type VendorDashboardDto = z.infer<typeof VendorDashboardSchema>;

export const VendorShipmentDetailSchema = z.object({
  shipments: z.array(z.object({
    id: z.string().uuid(),
    shipmentNumber: z.string(),
    awbNumber: z.string().optional(),
    orderId: z.string().uuid(),
    status: z.string(),
    courierType: z.string(),
    createdAt: z.string().datetime(),
    estimatedDelivery: z.string().date().optional(),
    actualDelivery: z.string().datetime().optional(),
    shippingCost: PaiseSchema,
    codAmount: PaiseSchema,
    isDelayed: z.boolean(),
    ndrInfo: z.object({
      reason: z.string(),
      action: z.string(),
      resolvedAt: z.string().datetime().optional(),
    }).nullable(),
  })),
  pagination: z.object({
    page: z.number().int().positive(),
    limit: z.number().int().positive(),
    total: z.number().int().nonnegative(),
    totalPages: z.number().int().nonnegative(),
  }),
});
export type VendorShipmentDetailDto = z.infer<typeof VendorShipmentDetailSchema>;

// ============================================================
// Advanced Alerting
// ============================================================

export const AnomalyDetectionConfigSchema = z.object({
  metric: z.string(),
  algorithm: z.enum(['Z_SCORE', 'IQR', 'ISOLATION_FOREST', 'SEASONAL_HYBRID_ESD']),
  sensitivity: z.number().min(0).max(1).default(0.95),
  minSamples: z.number().int().positive().default(30),
  seasonality: z.enum(['DAILY', 'WEEKLY', 'MONTHLY', 'NONE']).default('WEEKLY'),
  lookbackDays: z.number().int().positive().default(90),
});
export type AnomalyDetectionConfigDto = z.infer<typeof AnomalyDetectionConfigSchema>;

export const AnomalyResultSchema = z.object({
  metric: z.string(),
  timestamp: z.string().datetime(),
  expectedValue: z.number(),
  actualValue: z.number(),
  deviation: z.number(),
  severity: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']),
  isAnomaly: z.boolean(),
  context: z.record(z.unknown()).optional(),
});
export type AnomalyResultDto = z.infer<typeof AnomalyResultSchema>;

export const SeasonalBaselineSchema = z.object({
  metric: z.string(),
  period: z.enum(['DAILY', 'WEEKLY', 'MONTHLY']),
  baselines: z.array(z.object({
    periodKey: z.string(), // e.g., "MONDAY", "WEEK_1", "JANUARY"
    mean: z.number(),
    stdDev: z.number(),
    min: z.number(),
    max: z.number(),
    sampleCount: z.number().int().positive(),
  })),
  computedAt: z.string().datetime(),
  validUntil: z.string().datetime(),
});
export type SeasonalBaselineDto = z.infer<typeof SeasonalBaselineSchema>;

export const AlertNotificationSchema = z.object({
  alertId: z.string().uuid(),
  ruleId: z.string().uuid(),
  channel: z.enum(['EMAIL', 'SLACK', 'WEBHOOK', 'SMS', 'PUSH']),
  recipient: z.string(),
  subject: z.string(),
  body: z.string(),
  sentAt: z.string().datetime(),
  delivered: z.boolean(),
  error: z.string().optional(),
});
export type AlertNotificationDto = z.infer<typeof AlertNotificationSchema>;

export const AlertEscalationSchema = z.object({
  id: z.string().uuid(),
  alertId: z.string().uuid(),
  level: z.number().int().positive(), // 1 = first escalation
  escalatedTo: z.array(z.string().uuid()), // user IDs
  escalatedAt: z.string().datetime(),
  acknowledgedAt: z.string().datetime().nullable(),
  resolvedAt: z.string().datetime().nullable(),
  reason: z.string(),
});
export type AlertEscalationDto = z.infer<typeof AlertEscalationSchema>;

// ============================================================
// WebSocket Channels
// ============================================================

export const WSChannelSchema = z.enum([
  'OPERATIONS_DASHBOARD',     // All real-time KPIs
  'SHIPMENT_UPDATES',         // Shipment status changes
  'PICKUP_QUEUE',             // Pickup scheduling updates
  'DELIVERY_QUEUE',           // Delivery updates
  'EXCEPTIONS',               // Exception events
  'ALERTS',                   // Alert triggers/acks/resolves
  'COURIER_STATUS',           // Courier health
  'VENDOR_NOTIFICATIONS',     // Vendor-specific events
  'KPI_STREAM',               // High-frequency KPI updates
]);
export type WSChannel = z.infer<typeof WSChannelSchema>;

export const WSSubscriptionSchema = z.object({
  channels: z.array(WSChannelSchema),
  filters: z.object({
    courierTypes: z.array(z.string()).optional(),
    zones: z.array(z.string()).optional(),
    vendorIds: z.array(z.string().uuid()).optional(),
    severity: z.array(z.enum(['INFO', 'WARNING', 'CRITICAL'])).optional(),
  }).optional(),
});
export type WSSubscriptionDto = z.infer<typeof WSSubscriptionSchema>;