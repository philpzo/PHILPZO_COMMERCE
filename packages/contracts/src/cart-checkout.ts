import { z } from 'zod';
import { PaiseSchema } from './money.js';
import { VendorAddressSchema } from './vendor.js';

export const FULFILMENT_TYPES = ['STANDARD', 'QUICK'] as const;
export const FulfilmentTypeSchema = z.enum(FULFILMENT_TYPES);
export type FulfilmentType = z.infer<typeof FulfilmentTypeSchema>;

export const CART_STATUSES = ['ACTIVE', 'ABANDONED', 'CONVERTED', 'EXPIRED'] as const;
export const CartStatusSchema = z.enum(CART_STATUSES);
export type CartStatus = z.infer<typeof CartStatusSchema>;

export const CHECKOUT_SESSION_STATUSES = [
  'DRAFT',
  'PENDING_PAYMENT',
  'PAYMENT_FAILED',
  'CONFIRMED',
  'CANCELLED',
  'EXPIRED',
] as const;
export const CheckoutSessionStatusSchema = z.enum(CHECKOUT_SESSION_STATUSES);
export type CheckoutSessionStatus = z.infer<typeof CheckoutSessionStatusSchema>;

export const ORDER_STATUSES = [
  'PENDING',
  'CONFIRMED',
  'PROCESSING',
  'PACKED',
  'SHIPPED',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED',
  'RETURNED',
  'REFUNDED',
] as const;
export const OrderStatusSchema = z.enum(ORDER_STATUSES);
export type OrderStatus = z.infer<typeof OrderStatusSchema>;

export const VENDOR_ORDER_STATUSES = [
  'PENDING',
  'ACCEPTED',
  'REJECTED',
  'READY_TO_SHIP',
  'SHIPPED',
  'DELIVERED',
  'CANCELLED',
  'RETURNED',
] as const;
export const VendorOrderStatusSchema = z.enum(VENDOR_ORDER_STATUSES);
export type VendorOrderStatus = z.infer<typeof VendorOrderStatusSchema>;

export const COUPON_TYPES = [
  'PERCENTAGE_OFF',
  'FLAT_AMOUNT_OFF',
  'FREE_SHIPPING',
  'BUY_X_GET_Y',
] as const;
export const CouponTypeSchema = z.enum(COUPON_TYPES);
export type CouponType = z.infer<typeof CouponTypeSchema>;

export const PROMOTION_STATUSES = [
  'DRAFT',
  'SCHEDULED',
  'ACTIVE',
  'PAUSED',
  'EXPIRED',
  'EXHAUSTED',
] as const;
export const PromotionStatusSchema = z.enum(PROMOTION_STATUSES);
export type PromotionStatus = z.infer<typeof PromotionStatusSchema>;

export const RETURN_STATUSES = [
  'REQUESTED',
  'APPROVED',
  'REJECTED',
  'RECEIVED',
  'INSPECTED',
  'REFUNDED',
] as const;
export const ReturnStatusSchema = z.enum(RETURN_STATUSES);
export type ReturnStatus = z.infer<typeof ReturnStatusSchema>;

// Cart schemas
export const AddToCartSchema = z.object({
  productVariantId: z.string().uuid(),
  quantity: z.number().int().positive().max(100),
  sellerId: z.string().uuid().optional(),
  fulfilmentType: FulfilmentTypeSchema.default('STANDARD'),
  storeId: z.string().uuid().optional(),
});
export type AddToCartDto = z.infer<typeof AddToCartSchema>;

export const UpdateCartItemSchema = z.object({
  quantity: z.number().int().min(0).max(100),
});
export type UpdateCartItemDto = z.infer<typeof UpdateCartItemSchema>;

export const RemoveFromCartSchema = z.object({
  cartItemId: z.string().uuid(),
});
export type RemoveFromCartDto = z.infer<typeof RemoveFromCartSchema>;

export const GetCartSchema = z.object({
  includeExpired: z.boolean().optional(),
});
export type GetCartDto = z.infer<typeof GetCartSchema>;

// Checkout schemas
export const CreateCheckoutSessionSchema = z.object({
  cartId: z.string().uuid(),
  shippingAddress: VendorAddressSchema,
  billingAddress: VendorAddressSchema.optional(),
  shippingMethod: z.string().optional(),
  shippingEstimateDays: z.number().int().min(1).max(30).optional(),
});
export type CreateCheckoutSessionDto = z.infer<typeof CreateCheckoutSessionSchema>;

export const ApplyCouponSchema = z.object({
  couponCode: z.string().trim().min(2).max(64),
  checkoutSessionId: z.string().uuid(),
});
export type ApplyCouponDto = z.infer<typeof ApplyCouponSchema>;

export const ConfirmCheckoutSchema = z.object({
  checkoutSessionId: z.string().uuid(),
  paymentMethod: z.string().optional(),
  paymentIntentId: z.string().uuid().optional(),
});
export type ConfirmCheckoutDto = z.infer<typeof ConfirmCheckoutSchema>;

// Order schemas
export const GetOrdersSchema = z.object({
  status: OrderStatusSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type GetOrdersDto = z.infer<typeof GetOrdersSchema>;

export const CancelOrderSchema = z.object({
  orderId: z.string().uuid(),
  reason: z.string().trim().min(5).max(500),
  itemIds: z.array(z.string().uuid()).optional(),
});
export type CancelOrderDto = z.infer<typeof CancelOrderSchema>;

export const CreateReturnSchema = z.object({
  orderItemId: z.string().uuid(),
  quantity: z.number().int().positive(),
  reason: z.string().trim().min(5).max(1000),
});
export type CreateReturnDto = z.infer<typeof CreateReturnSchema>;

export const ApproveReturnSchema = z.object({
  returnId: z.string().uuid(),
  refundPaise: PaiseSchema.optional(),
});
export type ApproveReturnDto = z.infer<typeof ApproveReturnSchema>;

// Coupon schemas
export const CreateCouponSchema = z.object({
  code: z.string().trim().min(2).max(64).regex(/^[A-Z0-9_-]+$/),
  name: z.string().trim().min(2).max(200),
  description: z.string().trim().max(1000).optional(),
  type: CouponTypeSchema,
  valuePaise: PaiseSchema.optional(),
  valuePercent: z.number().int().min(1).max(100).optional(),
  maxDiscountPaise: PaiseSchema.optional(),
  minOrderPaise: PaiseSchema.default(0),
  maxUsesTotal: z.number().int().positive().optional(),
  maxUsesPerUser: z.number().int().positive().default(1),
  validFrom: z.string().datetime().optional(),
  validUntil: z.string().datetime().optional(),
  applicableVendorIds: z.array(z.string().uuid()).optional(),
  applicableCategoryIds: z.array(z.string().uuid()).optional(),
  applicableVariantIds: z.array(z.string().uuid()).optional(),
  stackable: z.boolean().default(false),
});
export type CreateCouponDto = z.infer<typeof CreateCouponSchema>;

export const ValidateCouponSchema = z.object({
  code: z.string().trim().min(2).max(64),
  subtotalPaise: PaiseSchema,
  userId: z.string().uuid(),
  vendorIds: z.array(z.string().uuid()).optional(),
  categoryIds: z.array(z.string().uuid()).optional(),
  variantIds: z.array(z.string().uuid()).optional(),
});
export type ValidateCouponDto = z.infer<typeof ValidateCouponSchema>;

// Response types
export interface CartDto {
  id: string;
  userId: string | null;
  sessionId: string | null;
  status: CartStatus;
  currency: string;
  expiresAt: string;
  items: CartItemDto[];
  subtotalPaise: number;
  itemCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface CartItemDto {
  id: string;
  cartId: string;
  productVariantId: string;
  variantSku: string;
  variantTitle: string;
  productSlug: string;
  productName: string;
  productImageUrl: string | null;
  quantity: number;
  unitPricePaise: number;
  compareAtPricePaise: number | null;
  sellerId: string | null;
  sellerName: string | null;
  fulfilmentType: FulfilmentType;
  storeId: string | null;
  storeName: string | null;
  lineSubtotalPaise: number;
  available: boolean;
  stockError: string | null;
  addedAt: string;
  updatedAt: string;
}

export interface CheckoutSessionDto {
  id: string;
  cartId: string;
  userId: string;
  idempotencyKey: string;
  status: CheckoutSessionStatus;
  currency: string;
  shippingAddress: Record<string, unknown>;
  billingAddress: Record<string, unknown> | null;
  subtotalPaise: number;
  discountPaise: number;
  shippingPaise: number;
  taxPaise: number;
  totalPaise: number;
  couponCode: string | null;
  couponId: string | null;
  shippingMethod: string | null;
  shippingEstimateDays: number | null;
  paymentIntentId: string | null;
  paymentMethod: string | null;
  expiresAt: string;
  lines: QuoteLineDto[];
  createdAt: string;
  updatedAt: string;
}

export interface QuoteLineDto {
  id: string;
  cartItemId: string;
  productVariantId: string;
  variantSku: string;
  variantTitle: string;
  productName: string;
  productImageUrl: string | null;
  sellerId: string | null;
  sellerName: string | null;
  fulfilmentType: FulfilmentType;
  storeId: string | null;
  storeName: string | null;
  quantity: number;
  unitPricePaise: number;
  compareAtPricePaise: number | null;
  lineSubtotalPaise: number;
  lineDiscountPaise: number;
  lineTaxPaise: number;
  shippingPaise: number;
}

export interface CouponDto {
  id: string;
  code: string;
  name: string;
  description: string | null;
  type: CouponType;
  valuePaise: number | null;
  valuePercent: number | null;
  maxDiscountPaise: number | null;
  minOrderPaise: number;
  maxUsesTotal: number | null;
  maxUsesPerUser: number;
  usedCount: number;
  validFrom: string;
  validUntil: string | null;
  status: PromotionStatus;
  applicableVendorIds: string[] | null;
  applicableCategoryIds: string[] | null;
  applicableVariantIds: string[] | null;
  stackable: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface OrderDto {
  id: string;
  userId: string;
  orderNumber: string;
  status: OrderStatus;
  currency: string;
  shippingAddress: Record<string, unknown>;
  billingAddress: Record<string, unknown> | null;
  subtotalPaise: number;
  discountPaise: number;
  shippingPaise: number;
  taxPaise: number;
  totalPaise: number;
  couponCode: string | null;
  couponId: string | null;
  discountPaiseBreakdown: Record<string, number> | null;
  shippingMethod: string | null;
  shippingEstimateDays: number | null;
  paymentIntentId: string | null;
  paymentMethod: string | null;
  paymentStatus: string;
  paidAt: string | null;
  confirmedAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  notes: string | null;
  items: OrderItemDto[];
  vendorOrders: VendorOrderDto[];
  createdAt: string;
  updatedAt: string;
}

export interface OrderItemDto {
  id: string;
  orderId: string;
  vendorOrderId: string | null;
  fulfilmentOrderId: string | null;
  productVariantId: string;
  sellerId: string | null;
  productName: string;
  variantTitle: string;
  variantSku: string;
  sellerSku: string | null;
  quantity: number;
  unitPricePaise: number;
  compareAtPricePaise: number | null;
  lineSubtotalPaise: number;
  lineDiscountPaise: number;
  lineTaxPaise: number;
  fulfilmentType: FulfilmentType;
  storeId: string | null;
  warehouseId: string | null;
  status: string;
  fulfilledQuantity: number;
  cancelledQuantity: number;
  returnedQuantity: number;
  createdAt: string;
  updatedAt: string;
}

export interface VendorOrderDto {
  id: string;
  orderId: string;
  vendorId: string;
  vendorName: string;
  status: VendorOrderStatus;
  subtotalPaise: number;
  commissionPaise: number;
  taxPaise: number;
  shippingPaise: number;
  totalPaise: number;
  commissionRateBps: number;
  acceptedAt: string | null;
  rejectedAt: string | null;
  readyToShipAt: string | null;
  shippedAt: string | null;
  deliveredAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  items: OrderItemDto[];
  createdAt: string;
  updatedAt: string;
}

export interface ReturnDto {
  id: string;
  orderId: string;
  vendorOrderId: string | null;
  orderItemId: string;
  userId: string;
  vendorId: string | null;
  status: ReturnStatus;
  reason: string;
  quantity: number;
  refundPaise: number | null;
  approvedBy: string | null;
  approvedAt: string | null;
  rejectedBy: string | null;
  rejectedAt: string | null;
  rejectReason: string | null;
  receivedAt: string | null;
  inspectedAt: string | null;
  inspectedBy: string | null;
  refundedAt: string | null;
  createdAt: string;
  updatedAt: string;
}