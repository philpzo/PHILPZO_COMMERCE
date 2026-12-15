import { z } from 'zod';
import { PaiseSchema } from './money.js';

// ============================================================
// Enums
// ============================================================

export const COURIER_TYPES = [
  'DELHIVERY',
  'BLUEDART',
  'EKART',
  'XPRESSBEES',
  'SHADOWFAX',
  'DTDC',
  'FEDEX',
  'OTHER',
] as const;
export const CourierTypeSchema = z.enum(COURIER_TYPES);
export type CourierType = z.infer<typeof CourierTypeSchema>;

export const COURIER_ACCOUNT_STATUSES = ['ACTIVE', 'INACTIVE', 'SUSPENDED'] as const;
export const CourierAccountStatusSchema = z.enum(COURIER_ACCOUNT_STATUSES);
export type CourierAccountStatus = z.infer<typeof CourierAccountStatusSchema>;

export const SHIPMENT_STATUSES = [
  'CREATED',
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
  'EXCEPTION',
] as const;
export const ShipmentStatusSchema = z.enum(SHIPMENT_STATUSES);
export type ShipmentStatus = z.infer<typeof ShipmentStatusSchema>;

export const SHIPPING_RULE_TYPES = [
  'ZONE_BASED',
  'WEIGHT_BASED',
  'VALUE_BASED',
  'CATEGORY_BASED',
  'COURIER_PRIORITY',
] as const;
export const ShippingRuleTypeSchema = z.enum(SHIPPING_RULE_TYPES);
export type ShippingRuleType = z.infer<typeof ShippingRuleTypeSchema>;

export const NDR_ACTIONS = ['REATTEMPT', 'RTO', 'CUSTOMER_PICKUP', 'ADDRESS_CORRECTION'] as const;
export const NdrActionSchema = z.enum(NDR_ACTIONS);
export type NdrAction = z.infer<typeof NdrActionSchema>;

export const SHIPMENT_EVENT_TYPES = [
  'CREATED',
  'AWB_ASSIGNED',
  'PICKUP_SCHEDULED',
  'PICKED_UP',
  'IN_TRANSIT',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'DELIVERY_ATTEMPTED',
  'RTO_INITIATED',
  'RTO_DELIVERED',
  'NDR',
  'EXCEPTION',
  'CANCELLED',
] as const;
export const ShipmentEventTypeSchema = z.enum(SHIPMENT_EVENT_TYPES);
export type ShipmentEventType = z.infer<typeof ShipmentEventTypeSchema>;

export const LABEL_TYPES = ['SHIPPING', 'RETURN', 'MANIFEST'] as const;
export const LabelTypeSchema = z.enum(LABEL_TYPES);
export type LabelType = z.infer<typeof LabelTypeSchema>;

export const LABEL_FORMATS = ['PDF', 'ZPL', 'PNG'] as const;
export const LabelFormatSchema = z.enum(LABEL_FORMATS);
export type LabelFormat = z.infer<typeof LabelFormatSchema>;

// ============================================================
// Location Schema
// ============================================================

export const LocationSchema = z.object({
  name: z.string().trim().min(1).max(200),
  address: z.string().trim().min(5).max(500),
  contact: z.string().trim().min(1).max(100),
  phone: z.string().trim().min(10).max(15).optional(),
  email: z.string().email().optional(),
  pincode: z.string().trim().length(6).regex(/^\d{6}$/),
  city: z.string().trim().min(1).max(100).optional(),
  state: z.string().trim().min(1).max(100).optional(),
  country: z.string().trim().length(2).default('IN'),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
});
export type LocationDto = z.infer<typeof LocationSchema>;

// ============================================================
// Dimensions Schema
// ============================================================

export const DimensionsSchema = z.object({
  length_cm: z.number().positive(),
  breadth_cm: z.number().positive(),
  height_cm: z.number().positive(),
});
export type DimensionsDto = z.infer<typeof DimensionsSchema>;

// ============================================================
// Courier Schemas
// ============================================================

export const CreateCourierSchema = z.object({
  type: CourierTypeSchema,
  name: z.string().trim().min(1).max(100),
  displayName: z.string().trim().min(1).max(100),
  logoUrl: z.string().url().optional(),
  websiteUrl: z.string().url().optional(),
  apiBaseUrl: z.string().url().optional(),
  supportedServices: z.array(z.string()).default([]),
  supportedFeatures: z.record(z.unknown()).default({}),
  configSchema: z.record(z.unknown()).default({}),
  isActive: z.boolean().default(true),
});
export type CreateCourierDto = z.infer<typeof CreateCourierSchema>;

export const UpdateCourierSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  displayName: z.string().trim().min(1).max(100).optional(),
  logoUrl: z.string().url().optional(),
  websiteUrl: z.string().url().optional(),
  apiBaseUrl: z.string().url().optional(),
  supportedServices: z.array(z.string()).optional(),
  supportedFeatures: z.record(z.unknown()).optional(),
  configSchema: z.record(z.unknown()).optional(),
  isActive: z.boolean().optional(),
});
export type UpdateCourierDto = z.infer<typeof UpdateCourierSchema>;

// ============================================================
// Courier Account Schemas
// ============================================================

export const CreateCourierAccountSchema = z.object({
  courierId: z.string().uuid(),
  vendorId: z.string().uuid().optional(), // null = platform-wide
  accountName: z.string().trim().min(1).max(100),
  credentials: z.record(z.unknown()).default({}), // encrypted at rest
  settings: z.record(z.unknown()).default({}),
  pickupLocation: LocationSchema.optional(),
  isDefault: z.boolean().default(false),
  status: CourierAccountStatusSchema.default('ACTIVE'),
  dailyPickupCutoff: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)(:[0-5]\d)?([+-]\d{2}:?\d{2})?$/).optional(),
  rateCardId: z.string().uuid().optional(),
});
export type CreateCourierAccountDto = z.infer<typeof CreateCourierAccountSchema>;

export const UpdateCourierAccountSchema = z.object({
  accountName: z.string().trim().min(1).max(100).optional(),
  credentials: z.record(z.unknown()).optional(),
  settings: z.record(z.unknown()).optional(),
  pickupLocation: LocationSchema.optional(),
  isDefault: z.boolean().optional(),
  status: CourierAccountStatusSchema.optional(),
  dailyPickupCutoff: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)(:[0-5]\d)?([+-]\d{2}:?\d{2})?$/).optional(),
  rateCardId: z.string().uuid().optional(),
});
export type UpdateCourierAccountDto = z.infer<typeof UpdateCourierAccountSchema>;

export const TestCourierAccountSchema = z.object({
  courierAccountId: z.string().uuid(),
  testPayload: z.record(z.unknown()).optional(),
});
export type TestCourierAccountDto = z.infer<typeof TestCourierAccountSchema>;

// ============================================================
// Shipping Rule Schemas
// ============================================================

export const ShippingRuleConditionSchema = z.object({
  zones: z.array(z.string()).optional(), // destination pincode prefixes
  weightRange: z.object({ min: z.number().nonnegative(), max: z.number().positive() }).optional(),
  valueRange: z.object({ min: PaiseSchema, max: PaiseSchema }).optional(),
  categories: z.array(z.string().uuid()).optional(),
  excludedCouriers: z.array(z.string().uuid()).optional(),
  requiredServices: z.array(z.string()).optional(),
  codEnabled: z.boolean().optional(),
  isReturn: z.boolean().optional(),
});
export type ShippingRuleConditionDto = z.infer<typeof ShippingRuleConditionSchema>;

export const ShippingRuleActionSchema = z.object({
  courierAccountId: z.string().uuid(),
  serviceType: z.string().trim().min(1).max(50),
  codEnabled: z.boolean().default(false),
  insuranceEnabled: z.boolean().default(false),
  insuranceValuePaise: PaiseSchema.optional(),
  priority: z.number().int().default(0),
});
export type ShippingRuleActionDto = z.infer<typeof ShippingRuleActionSchema>;

export const CreateShippingRuleSchema = z.object({
  vendorId: z.string().uuid().optional(), // null = platform default
  name: z.string().trim().min(1).max(200),
  description: z.string().trim().max(1000).optional(),
  ruleType: ShippingRuleTypeSchema,
  priority: z.number().int().default(0),
  conditions: ShippingRuleConditionSchema.default({}),
  action: ShippingRuleActionSchema,
  isActive: z.boolean().default(true),
  validFrom: z.string().datetime().optional(),
  validUntil: z.string().datetime().optional(),
});
export type CreateShippingRuleDto = z.infer<typeof CreateShippingRuleSchema>;

export const UpdateShippingRuleSchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().max(1000).optional(),
  priority: z.number().int().optional(),
  conditions: ShippingRuleConditionSchema.optional(),
  action: ShippingRuleActionSchema.optional(),
  isActive: z.boolean().optional(),
  validFrom: z.string().datetime().optional(),
  validUntil: z.string().datetime().optional(),
});
export type UpdateShippingRuleDto = z.infer<typeof UpdateShippingRuleSchema>;

export const EvaluateShippingRuleSchema = z.object({
  destinationPincode: z.string().trim().length(6).regex(/^\d{6}$/),
  weightGrams: z.number().int().positive(),
  valuePaise: PaiseSchema,
  categoryIds: z.array(z.string().uuid()).optional(),
  codRequired: z.boolean().default(false),
  isReturn: z.boolean().default(false),
});
export type EvaluateShippingRuleDto = z.infer<typeof EvaluateShippingRuleSchema>;

export const ShippingRuleMatchSchema = z.object({
  ruleId: z.string().uuid(),
  courierAccountId: z.string().uuid(),
  courierType: CourierTypeSchema,
  serviceType: z.string(),
  codEnabled: z.boolean(),
  insuranceEnabled: z.boolean(),
  insuranceValuePaise: PaiseSchema.optional(),
  estimatedCostPaise: PaiseSchema,
  estimatedDeliveryDays: z.number().int().positive().optional(),
});
export type ShippingRuleMatchDto = z.infer<typeof ShippingRuleMatchSchema>;

// ============================================================
// Shipment Schemas
// ============================================================

export const CreateShipmentSchema = z.object({
  vendorOrderId: z.string().uuid(),
  fulfilmentOrderId: z.string().uuid().optional(),
  courierAccountId: z.string().uuid(),
  serviceType: z.string().trim().min(1).max(50),
  codAmountPaise: PaiseSchema.default(0),
  insurancePaise: PaiseSchema.default(0),
  weightGrams: z.number().int().positive().optional(),
  dimensions: DimensionsSchema.optional(),
  pickupLocation: LocationSchema,
  deliveryLocation: LocationSchema,
  estimatedDeliveryDate: z.string().date().optional(),
  metadata: z.record(z.unknown()).default({}),
});
export type CreateShipmentDto = z.infer<typeof CreateShipmentSchema>;

export const UpdateShipmentSchema = z.object({
  serviceType: z.string().trim().min(1).max(50).optional(),
  codAmountPaise: PaiseSchema.optional(),
  insurancePaise: PaiseSchema.optional(),
  weightGrams: z.number().int().positive().optional(),
  dimensions: DimensionsSchema.optional(),
  pickupLocation: LocationSchema.optional(),
  deliveryLocation: LocationSchema.optional(),
  estimatedDeliveryDate: z.string().date().optional(),
  metadata: z.record(z.unknown()).optional(),
});
export type UpdateShipmentDto = z.infer<typeof UpdateShipmentSchema>;

export const AssignAwbSchema = z.object({
  awbNumber: z.string().trim().min(1).max(50),
  trackingUrl: z.string().url().optional(),
});
export type AssignAwbDto = z.infer<typeof AssignAwbSchema>;

export const SchedulePickupSchema = z.object({
  pickupDate: z.string().date(),
  pickupTimeSlot: z.object({
    start: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/),
    end: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/),
  }),
  pickupCode: z.string().trim().min(1).max(20).optional(),
  instructions: z.string().trim().max(500).optional(),
});
export type SchedulePickupDto = z.infer<typeof SchedulePickupSchema>;

export const CancelShipmentSchema = z.object({
  reason: z.string().trim().min(5).max(500),
});
export type CancelShipmentDto = z.infer<typeof CancelShipmentSchema>;

export const GetShipmentsSchema = z.object({
  vendorOrderId: z.string().uuid().optional(),
  fulfilmentOrderId: z.string().uuid().optional(),
  courierAccountId: z.string().uuid().optional(),
  status: ShipmentStatusSchema.optional(),
  awbNumber: z.string().trim().optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  sort: z.enum(['newest', 'oldest', 'status', 'pickup_date']).default('newest'),
});
export type GetShipmentsDto = z.infer<typeof GetShipmentsSchema>;

// ============================================================
// Shipment Event Schemas
// ============================================================

export const CreateShipmentEventSchema = z.object({
  shipmentId: z.string().uuid(),
  eventType: ShipmentEventTypeSchema,
  eventTime: z.string().datetime(),
  location: z.string().trim().max(200).optional(),
  status: ShipmentStatusSchema,
  description: z.string().trim().max(1000).optional(),
  rawPayload: z.record(z.unknown()).optional(),
  isMilestone: z.boolean().default(false),
});
export type CreateShipmentEventDto = z.infer<typeof CreateShipmentEventSchema>;

export const GetShipmentEventsSchema = z.object({
  shipmentId: z.string().uuid(),
  eventType: ShipmentEventTypeSchema.optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type GetShipmentEventsDto = z.infer<typeof GetShipmentEventsSchema>;

// ============================================================
// NDR Schemas
// ============================================================

export const CreateNdrCaseSchema = z.object({
  shipmentId: z.string().uuid(),
  courierNdrId: z.string().trim().max(100).optional(),
  ndrReason: z.string().trim().min(1).max(100),
  ndrReasonDescription: z.string().trim().max(500).optional(),
  assignedTo: z.string().uuid().optional(),
});
export type CreateNdrCaseDto = z.infer<typeof CreateNdrCaseSchema>;

export const ResolveNdrCaseSchema = z.object({
  action: NdrActionSchema,
  actionReason: z.string().trim().min(5).max(500),
  reattemptScheduledAt: z.string().datetime().optional(),
});
export type ResolveNdrCaseDto = z.infer<typeof ResolveNdrCaseSchema>;

export const GetNdrCasesSchema = z.object({
  shipmentId: z.string().uuid().optional(),
  actionTaken: NdrActionSchema.optional(),
  assignedTo: z.string().uuid().optional(),
  resolved: z.boolean().optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type GetNdrCasesDto = z.infer<typeof GetNdrCasesSchema>;

// ============================================================
// Shipping Label Schemas
// ============================================================

export const GenerateLabelSchema = z.object({
  shipmentId: z.string().uuid(),
  labelType: LabelTypeSchema.default('SHIPPING'),
  format: LabelFormatSchema.default('PDF'),
});
export type GenerateLabelDto = z.infer<typeof GenerateLabelSchema>;

export const BulkGenerateLabelsSchema = z.object({
  shipmentIds: z.array(z.string().uuid()).min(1).max(100),
  labelType: LabelTypeSchema.default('SHIPPING'),
  format: LabelFormatSchema.default('PDF'),
});
export type BulkGenerateLabelsDto = z.infer<typeof BulkGenerateLabelsSchema>;

export const VoidLabelSchema = z.object({
  reason: z.string().trim().min(5).max(500),
});
export type VoidLabelDto = z.infer<typeof VoidLabelSchema>;

export const GetLabelsSchema = z.object({
  shipmentId: z.string().uuid().optional(),
  labelType: LabelTypeSchema.optional(),
  format: LabelFormatSchema.optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type GetLabelsDto = z.infer<typeof GetLabelsSchema>;

// ============================================================
// Rate Card Schemas
// ============================================================

export const CreateRateCardSchema = z.object({
  courierAccountId: z.string().uuid(),
  name: z.string().trim().min(1).max(200),
  description: z.string().trim().max(1000).optional(),
  zones: z.record(z.unknown()).default({}),
  weightSlabs: z.array(z.object({
    minWeightGrams: z.number().int().nonnegative(),
    maxWeightGrams: z.number().int().positive(),
    baseRatePaise: PaiseSchema,
    additionalRatePerKgPaise: PaiseSchema,
  })).default([]),
  codCharges: z.record(z.unknown()).default({}),
  insuranceCharges: z.record(z.unknown()).default({}),
  fuelSurchargeBps: z.number().int().nonnegative().default(0),
  gstRateBps: z.number().int().nonnegative().default(1800),
  validFrom: z.string().datetime().optional(),
  validUntil: z.string().datetime().optional(),
  isActive: z.boolean().default(true),
});
export type CreateRateCardDto = z.infer<typeof CreateRateCardSchema>;

export const UpdateRateCardSchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().max(1000).optional(),
  zones: z.record(z.unknown()).optional(),
  weightSlabs: z.array(z.object({
    minWeightGrams: z.number().int().nonnegative(),
    maxWeightGrams: z.number().int().positive(),
    baseRatePaise: PaiseSchema,
    additionalRatePerKgPaise: PaiseSchema,
  })).optional(),
  codCharges: z.record(z.unknown()).optional(),
  insuranceCharges: z.record(z.unknown()).optional(),
  fuelSurchargeBps: z.number().int().nonnegative().optional(),
  gstRateBps: z.number().int().nonnegative().optional(),
  validFrom: z.string().datetime().optional(),
  validUntil: z.string().datetime().optional(),
  isActive: z.boolean().optional(),
});
export type UpdateRateCardDto = z.infer<typeof UpdateRateCardSchema>;

export const CalculateRateSchema = z.object({
  courierAccountId: z.string().uuid(),
  originPincode: z.string().trim().length(6).regex(/^\d{6}$/),
  destinationPincode: z.string().trim().length(6).regex(/^\d{6}$/),
  weightGrams: z.number().int().positive(),
  valuePaise: PaiseSchema.optional(),
  codRequired: z.boolean().default(false),
  insuranceRequired: z.boolean().default(false),
  serviceType: z.string().optional(),
});
export type CalculateRateDto = z.infer<typeof CalculateRateSchema>;

export const RateCalculationResultSchema = z.object({
  baseRatePaise: PaiseSchema,
  fuelSurchargePaise: PaiseSchema,
  codChargesPaise: PaiseSchema,
  insuranceChargesPaise: PaiseSchema,
  gstPaise: PaiseSchema,
  totalPaise: PaiseSchema,
  estimatedDeliveryDays: z.number().int().positive().optional(),
  zone: z.string().optional(),
  weightSlab: z.string().optional(),
});
export type RateCalculationResultDto = z.infer<typeof RateCalculationResultSchema>;

// ============================================================
// Tracking Schema
// ============================================================

export const TrackShipmentSchema = z.object({
  awbNumber: z.string().trim().min(1).max(50),
  courierType: CourierTypeSchema.optional(),
});
export type TrackShipmentDto = z.infer<typeof TrackShipmentSchema>;

export const TrackingResultSchema = z.object({
  awbNumber: z.string(),
  courierType: CourierTypeSchema,
  currentStatus: ShipmentStatusSchema,
  currentLocation: z.string().optional(),
  estimatedDeliveryDate: z.string().date().optional(),
  events: z.array(z.object({
    eventType: ShipmentEventTypeSchema,
    eventTime: z.string().datetime(),
    location: z.string().optional(),
    description: z.string().optional(),
    isMilestone: z.boolean(),
  })),
  deliveredAt: z.string().datetime().optional(),
  isDelivered: z.boolean(),
});
export type TrackingResultDto = z.infer<typeof TrackingResultSchema>;

// ============================================================
// Response Types
// ============================================================

export interface CourierDto {
  id: string;
  type: CourierType;
  name: string;
  displayName: string;
  logoUrl: string | null;
  websiteUrl: string | null;
  apiBaseUrl: string | null;
  supportedServices: string[];
  supportedFeatures: Record<string, unknown>;
  configSchema: Record<string, unknown>;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CourierAccountDto {
  id: string;
  courierId: string;
  courier: CourierDto;
  vendorId: string | null;
  accountName: string;
  settings: Record<string, unknown>;
  pickupLocation: LocationDto | null;
  isDefault: boolean;
  status: CourierAccountStatus;
  dailyPickupCutoff: string | null;
  rateCardId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ShippingRuleDto {
  id: string;
  vendorId: string | null;
  name: string;
  description: string | null;
  ruleType: ShippingRuleType;
  priority: number;
  conditions: ShippingRuleConditionDto;
  action: ShippingRuleActionDto;
  isActive: boolean;
  validFrom: string | null;
  validUntil: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ShipmentDto {
  id: string;
  shipmentNumber: string;
  vendorOrderId: string;
  fulfilmentOrderId: string | null;
  courierAccountId: string;
  courierAccount: CourierAccountDto;
  serviceType: string;
  status: ShipmentStatus;
  awbNumber: string | null;
  awbAssignedAt: string | null;
  pickupScheduledAt: string | null;
  pickupCode: string | null;
  pickupAttempts: number;
  pickedUpAt: string | null;
  firstScanAt: string | null;
  outForDeliveryAt: string | null;
  deliveredAt: string | null;
  deliveryAttempts: number;
  rtoInitiatedAt: string | null;
  rtoDeliveredAt: string | null;
  cancelledAt: string | null;
  cancellationReason: string | null;
  exceptionReason: string | null;
  codAmountPaise: number;
  codCollectedPaise: number;
  insurancePaise: number;
  weightGrams: number | null;
  dimensions: DimensionsDto | null;
  pickupLocation: LocationDto;
  deliveryLocation: LocationDto;
  trackingUrl: string | null;
  estimatedDeliveryDate: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface ShipmentEventDto {
  id: string;
  shipmentId: string;
  eventType: ShipmentEventType;
  eventTime: string;
  location: string | null;
  status: ShipmentStatus;
  description: string | null;
  rawPayload: Record<string, unknown> | null;
  isMilestone: boolean;
  createdAt: string;
}

export interface NdrCaseDto {
  id: string;
  shipmentId: string;
  shipment: ShipmentDto;
  courierNdrId: string | null;
  ndrReason: string;
  ndrReasonDescription: string | null;
  actionTaken: NdrAction | null;
  actionReason: string | null;
  reattemptScheduledAt: string | null;
  reattemptCount: number;
  maxReattempts: number;
  resolvedAt: string | null;
  resolution: string | null;
  assignedTo: string | null;
  assignedUserName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ShippingLabelDto {
  id: string;
  shipmentId: string;
  labelType: LabelType;
  format: LabelFormat;
  fileUrl: string;
  fileSizeBytes: number | null;
  generatedAt: string;
  generatedBy: string | null;
  printCount: number;
  lastPrintedAt: string | null;
  isVoid: boolean;
  voidedAt: string | null;
  voidedReason: string | null;
}

export interface RateCardDto {
  id: string;
  courierAccountId: string;
  name: string;
  description: string | null;
  zones: Record<string, unknown>;
  weightSlabs: Array<{
    minWeightGrams: number;
    maxWeightGrams: number;
    baseRatePaise: number;
    additionalRatePerKgPaise: number;
  }>;
  codCharges: Record<string, unknown>;
  insuranceCharges: Record<string, unknown>;
  fuelSurchargeBps: number;
  gstRateBps: number;
  validFrom: string;
  validUntil: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}