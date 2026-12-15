import { z } from 'zod';
import { PaiseSchema } from './money.js';
import { VendorAddressSchema } from './vendor.js';

export const LOCATION_TYPES = ['STORE', 'WAREHOUSE'] as const;
export const LocationTypeSchema = z.enum(LOCATION_TYPES);
export type LocationType = z.infer<typeof LocationTypeSchema>;

export const MOVEMENT_TYPES = [
  'RECEIVING',
  'PUT_AWAY',
  'PICK',
  'PACK',
  'TRANSFER_OUT',
  'TRANSFER_IN',
  'ADJUSTMENT',
  'DAMAGE',
  'RETURN',
  'CYCLE_COUNT',
] as const;
export const MovementTypeSchema = z.enum(MOVEMENT_TYPES);
export type MovementType = z.infer<typeof MovementTypeSchema>;

export const RESERVATION_STATUSES = ['ACTIVE', 'CONFIRMED', 'RELEASED', 'EXPIRED'] as const;
export const ReservationStatusSchema = z.enum(RESERVATION_STATUSES);
export type ReservationStatus = z.infer<typeof ReservationStatusSchema>;

export const TRANSFER_STATUSES = ['PENDING', 'IN_TRANSIT', 'RECEIVED', 'CANCELLED'] as const;
export const TransferStatusSchema = z.enum(TRANSFER_STATUSES);
export type TransferStatus = z.infer<typeof TransferStatusSchema>;

export const CreateWarehouseSchema = z.object({
  vendorId: z.string().uuid().nullable().optional(),
  code: z.string().trim().min(2).max(64).regex(/^[A-Z0-9]+(?:-[A-Z0-9]+)*$/),
  name: z.string().trim().min(2).max(120),
  address: VendorAddressSchema.optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  operatingHours: z.record(z.string(), z.object({ open: z.string(), close: z.string() })).optional(),
  capacityKg: z.number().positive().optional(),
});
export type CreateWarehouseDto = z.infer<typeof CreateWarehouseSchema>;

export const UpdateWarehouseSchema = CreateWarehouseSchema.partial();
export type UpdateWarehouseDto = z.infer<typeof UpdateWarehouseSchema>;

export const CreateStoreSchema = z.object({
  warehouseId: z.string().uuid().nullable().optional(),
  code: z.string().trim().min(2).max(64).regex(/^[A-Z0-9]+(?:-[A-Z0-9]+)*$/),
  name: z.string().trim().min(2).max(120),
  address: VendorAddressSchema.optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  serviceZonePolygon: z.string().optional(),
  operatingHours: z.record(z.string(), z.object({ open: z.string(), close: z.string() })).optional(),
  pickingCapacityPerHour: z.number().int().positive().optional(),
  packingCapacityPerHour: z.number().int().positive().optional(),
});
export type CreateStoreDto = z.infer<typeof CreateStoreSchema>;

export const UpdateStoreSchema = CreateStoreSchema.partial();
export type UpdateStoreDto = z.infer<typeof UpdateStoreSchema>;

export const AdjustStockSchema = z.object({
  locationId: z.string().uuid(),
  locationType: z.enum(['STORE', 'WAREHOUSE']),
  variantId: z.string().uuid(),
  quantity: z.number().int(), // positive for inbound, negative for outbound
  movementType: z.enum([
    'RECEIVING',
    'PUT_AWAY',
    'PICK',
    'PACK',
    'TRANSFER_OUT',
    'TRANSFER_IN',
    'ADJUSTMENT',
    'DAMAGE',
    'RETURN',
    'CYCLE_COUNT',
  ]),
  referenceType: z.string().optional(),
  referenceId: z.string().uuid().optional(),
  batchNumber: z.string().optional(),
  expiryDate: z.string().datetime().optional(),
  reason: z.string().trim().max(500).optional(),
});
export type AdjustStockDto = z.infer<typeof AdjustStockSchema>;

export const ReserveStockSchema = z.object({
  variantId: z.string().uuid(),
  locationId: z.string().uuid(),
  locationType: z.enum(['STORE', 'WAREHOUSE']),
  quantity: z.number().int().positive(),
  orderId: z.string().uuid(),
  orderItemId: z.string().uuid(),
  idempotencyKey: z.string().uuid(),
  ttlMinutes: z.number().int().positive().max(1440).optional(),
});
export type ReserveStockDto = z.infer<typeof ReserveStockSchema>;

export const ConfirmReservationSchema = z.object({
  reservationId: z.string().uuid(),
});
export type ConfirmReservationDto = z.infer<typeof ConfirmReservationSchema>;

export const ReleaseReservationSchema = z.object({
  reservationId: z.string().uuid(),
  reason: z.string().trim().min(5).max(500).optional(),
});
export type ReleaseReservationDto = z.infer<typeof ReleaseReservationSchema>;

export const TransferStockSchema = z.object({
  fromLocationId: z.string().uuid(),
  fromLocationType: z.enum(['STORE', 'WAREHOUSE']),
  toLocationId: z.string().uuid(),
  toLocationType: z.enum(['STORE', 'WAREHOUSE']),
  items: z.array(z.object({
    variantId: z.string().uuid(),
    quantity: z.number().int().positive(),
  })).min(1),
  reason: z.string().trim().max(500).optional(),
});
export type TransferStockDto = z.infer<typeof TransferStockSchema>;

export const ReceiveTransferSchema = z.object({
  transferId: z.string().uuid(),
  items: z.array(z.object({
    variantId: z.string().uuid(),
    receivedQuantity: z.number().int().nonnegative(),
  })).min(1),
});
export type ReceiveTransferDto = z.infer<typeof ReceiveTransferSchema>;

export const AdjustStockSchema = z.object({
  locationId: z.string().uuid(),
  locationType: z.enum(['STORE', 'WAREHOUSE']),
  variantId: z.string().uuid(),
  quantity: z.number().int(),
  movementType: z.enum([
    'RECEIVING',
    'PUT_AWAY',
    'PICK',
    'PACK',
    'TRANSFER_OUT',
    'TRANSFER_IN',
    'ADJUSTMENT',
    'DAMAGE',
    'RETURN',
    'CYCLE_COUNT',
  ]),
  referenceType: z.string().optional(),
  referenceId: z.string().uuid().optional(),
  batchNumber: z.string().optional(),
  expiryDate: z.string().datetime().optional(),
  reason: z.string().trim().max(500).optional(),
});

export const InventoryQuerySchema = z.object({
  locationId: z.string().uuid().optional(),
  locationType: z.enum(['STORE', 'WAREHOUSE']).optional(),
  variantId: z.string().uuid().optional(),
  lowStockOnly: z.boolean().optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type InventoryQueryDto = z.infer<typeof InventoryQuerySchema>;

export interface InventoryBalanceDto {
  id: string;
  locationId: string;
  locationType: 'STORE' | 'WAREHOUSE';
  locationName: string;
  variantId: string;
  variantSku: string;
  variantTitle: string;
  onHand: number;
  reserved: number;
  available: number;
  safetyStock: number;
  damaged: number;
  inTransit: number;
  lowStock: boolean;
  lastMovementAt: string | null;
}

export interface InventoryMovementDto {
  id: string;
  balanceId: string;
  movementType: string;
  quantity: number;
  referenceType: string | null;
  referenceId: string | null;
  batchNumber: string | null;
  expiryDate: string | null;
  reason: string | null;
  performedBy: string | null;
  createdAt: string;
}

export interface ReservationDto {
  id: string;
  balanceId: string;
  orderId: string | null;
  orderItemId: string | null;
  quantity: number;
  status: ReservationStatus;
  expiresAt: string;
  confirmedAt: string | null;
  releasedAt: string | null;
  createdAt: string;
}

export interface StockTransferDto {
  id: string;
  fromLocationId: string;
  fromLocationType: 'STORE' | 'WAREHOUSE';
  toLocationId: string;
  toLocationType: 'STORE' | 'WAREHOUSE';
  status: TransferStatus;
  items: Array<{
    variantId: string;
    variantSku: string;
    variantTitle: string;
    quantity: number;
    receivedQuantity: number;
  }>;
  requestedBy: string | null;
  receivedBy: string | null;
  requestedAt: string;
  shippedAt: string | null;
  receivedAt: string | null;
  createdAt: string;
}

export interface InventoryBalanceDto {
  id: string;
  locationId: string;
  locationType: 'STORE' | 'WAREHOUSE';
  locationName: string;
  variantId: string;
  variantSku: string;
  variantTitle: string;
  onHand: number;
  reserved: number;
  available: number;
  safetyStock: number;
  damaged: number;
  inTransit: number;
  lowStock: boolean;
  lastMovementAt: string | null;
}

export interface InventoryMovementDto {
  id: string;
  balanceId: string;
  movementType: string;
  quantity: number;
  referenceType: string | null;
  referenceId: string | null;
  batchNumber: string | null;
  expiryDate: string | null;
  reason: string | null;
  performedBy: string | null;
  createdAt: string;
}

export interface ReservationDto {
  id: string;
  balanceId: string;
  orderId: string | null;
  orderItemId: string | null;
  quantity: number;
  status: ReservationStatus;
  expiresAt: string;
  confirmedAt: string | null;
  releasedAt: string | null;
  createdAt: string;
}

export interface StockTransferDto {
  id: string;
  fromLocationId: string;
  fromLocationType: 'STORE' | 'WAREHOUSE';
  toLocationId: string;
  toLocationType: 'STORE' | 'WAREHOUSE';
  status: TransferStatus;
  items: Array<{
    variantId: string;
    variantSku: string;
    variantTitle: string;
    quantity: number;
    receivedQuantity: number;
  }>;
  requestedBy: string | null;
  receivedBy: string | null;
  requestedAt: string;
  shippedAt: string | null;
  receivedAt: string | null;
  createdAt: string;
}