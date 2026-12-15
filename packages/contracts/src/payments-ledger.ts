import { z } from 'zod';
import { PaiseSchema } from './money.js';

export const PAYMENT_STATUSES = [
  'PENDING',
  'AUTHORIZED',
  'CAPTURED',
  'FAILED',
  'CANCELLED',
  'REFUNDED',
  'PARTIALLY_REFUNDED',
  'EXPIRED',
] as const;
export const PaymentStatusSchema = z.enum(PAYMENT_STATUSES);
export type PaymentStatus = z.infer<typeof PaymentStatusSchema>;

export const PAYMENT_METHODS = [
  'RAZORPAY',
  'CARD',
  'UPI',
  'NETBANKING',
  'WALLET',
  'EMI',
  'COD',
] as const;
export const PaymentMethodSchema = z.enum(PAYMENT_METHODS);
export type PaymentMethod = z.infer<typeof PaymentMethodSchema>;

export const LEDGER_ACCOUNT_TYPES = ['ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE'] as const;
export const LedgerAccountTypeSchema = z.enum(LEDGER_ACCOUNT_TYPES);
export type LedgerAccountType = z.infer<typeof LedgerAccountTypeSchema>;

export const SETTLEMENT_STATUSES = ['PENDING', 'PROCESSING', 'COMPLETED', 'FAILED', 'REVERSED'] as const;
export const SettlementStatusSchema = z.enum(SETTLEMENT_STATUSES);
export type SettlementStatus = z.infer<typeof SettlementStatusSchema>;

export const REFUND_STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'PROCESSING', 'COMPLETED', 'FAILED'] as const;
export const RefundStatusSchema = z.enum(REFUND_STATUSES);
export type RefundStatus = z.infer<typeof RefundStatusSchema>;

export const WEBHOOK_EVENT_TYPES = [
  'PAYMENT_AUTHORIZED',
  'PAYMENT_CAPTURED',
  'PAYMENT_FAILED',
  'REFUND_PROCESSED',
  'REFUND_FAILED',
  'SETTLEMENT_COMPLETED',
  'SETTLEMENT_FAILED',
] as const;
export const WebhookEventTypeSchema = z.enum(WEBHOOK_EVENT_TYPES);
export type WebhookEventType = z.infer<typeof WebhookEventTypeSchema>;

export const LEDGER_ACCOUNT_TYPES = ['ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE'] as const;
export const LedgerAccountTypeSchema = z.enum(LEDGER_ACCOUNT_TYPES);
export type LedgerAccountType = z.infer<typeof LedgerAccountTypeSchema>;

export const SETTLEMENT_STATUSES = ['PENDING', 'PROCESSING', 'COMPLETED', 'FAILED', 'REVERSED'] as const;
export const SettlementStatusSchema = z.enum(SETTLEMENT_STATUSES);
export type SettlementStatus = z.infer<typeof SettlementStatusSchema>;

export const REFUND_STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'PROCESSING', 'COMPLETED', 'FAILED'] as const;
export const RefundStatusSchema = z.enum(REFUND_STATUSES);
export type RefundStatus = z.infer<typeof RefundStatusSchema>;

export const WEBHOOK_EVENT_TYPES = [
  'PAYMENT_AUTHORIZED',
  'PAYMENT_CAPTURED',
  'PAYMENT_FAILED',
  'REFUND_PROCESSED',
  'REFUND_FAILED',
  'SETTLEMENT_COMPLETED',
  'SETTLEMENT_FAILED',
] as const;
export const WebhookEventTypeSchema = z.enum(WEBHOOK_EVENT_TYPES);
export type WebhookEventType = z.infer<typeof WebhookEventTypeSchema>;

// Payment Gateway schemas
export const CreatePaymentGatewaySchema = z.object({
  name: z.string().trim().min(2).max(64).regex(/^[a-z_]+$/),
  displayName: z.string().trim().min(2).max(120),
  config: z.record(z.unknown()).default({}),
  isActive: z.boolean().default(true),
  isSandbox: z.boolean().default(false),
  supportedMethods: z.array(z.string()).default([]),
  supportedCurrencies: z.array(z.string()).default(['INR']),
});
export type CreatePaymentGatewayDto = z.infer<typeof CreatePaymentGatewaySchema>;

export const UpdatePaymentGatewaySchema = CreatePaymentGatewaySchema.partial();
export type UpdatePaymentGatewayDto = z.infer<typeof UpdatePaymentGatewaySchema>;

// Payment Intent schemas
export const CreatePaymentIntentSchema = z.object({
  orderId: z.string().uuid(),
  gatewayId: z.string().uuid(),
  amountPaise: PaiseSchema.refine((n) => n > 0, 'Amount must be positive'),
  currency: z.string().default('INR'),
  method: z.enum(['CARD', 'UPI', 'NETBANKING', 'WALLET', 'EMI', 'COD']).optional(),
  customerEmail: z.string().email().optional(),
  customerPhone: z.string().trim().regex(/^\+?[1-9]\d{7,14}$/).optional(),
  customerName: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(500).optional(),
  metadata: z.record(z.unknown()).optional(),
});
export type CreatePaymentIntentDto = z.infer<typeof CreatePaymentIntentSchema>;

export const ConfirmPaymentIntentSchema = z.object({
  paymentIntentId: z.string().uuid(),
  paymentMethodId: z.string().optional(),
});
export type ConfirmPaymentIntentDto = z.infer<typeof ConfirmPaymentIntentSchema>;

export const CapturePaymentSchema = z.object({
  paymentIntentId: z.string().uuid(),
  amountPaise: PaiseSchema.optional(),
});
export type CapturePaymentDto = z.infer<typeof CapturePaymentSchema>;

export const RefundPaymentSchema = z.object({
  paymentIntentId: z.string().uuid(),
  amountPaise: PaiseSchema.refine((n) => n > 0, 'Refund amount must be positive'),
  reason: z.string().trim().min(5).max(500).optional(),
});
export type RefundPaymentDto = z.infer<typeof RefundPaymentDto>;

// Webhook schemas
export const WebhookInboxSchema = z.object({
  id: z.string().uuid(),
  gatewayId: z.string().uuid(),
  eventType: z.enum([
    'PAYMENT_AUTHORIZED',
    'PAYMENT_CAPTURED',
    'PAYMENT_FAILED',
    'REFUND_PROCESSED',
    'REFUND_FAILED',
    'SETTLEMENT_COMPLETED',
    'SETTLEMENT_FAILED',
  ]),
  providerEventId: z.string().min(1),
  payload: z.record(z.unknown()),
  headers: z.record(z.string()).optional(),
  signature: z.string().optional(),
  verified: z.boolean().default(false),
  verifiedAt: z.string().datetime().nullable().optional(),
  processingStatus: z.enum(['PENDING', 'PROCESSED', 'FAILED', 'DUPLICATE']).default('PENDING'),
  processedAt: z.string().datetime().nullable().optional(),
  errorMessage: z.string().nullable().optional(),
  retryCount: z.number().int().default(0),
  receivedAt: z.string().datetime(),
});
export type WebhookInboxDto = z.infer<typeof WebhookInboxDto>;

// Refund schemas
export const CreateRefundSchema = z.object({
  paymentIntentId: z.string().uuid(),
  orderId: z.string().uuid(),
  vendorOrderId: z.string().uuid().optional(),
  returnId: z.string().uuid().optional(),
  gatewayId: z.string().uuid(),
  amountPaise: PaiseSchema.refine((n) => n > 0, 'Refund amount must be positive'),
  reason: z.string().trim().min(5).max(1000).optional(),
});
export type CreateRefundDto = z.infer<typeof CreateRefundSchema>;

export const ApproveRefundSchema = z.object({
  refundId: z.string().uuid(),
});
export type ApproveRefundDto = z.infer<typeof ApproveRefundDto>;

export const RejectRefundSchema = z.object({
  refundId: z.string().uuid(),
  reason: z.string().trim().min(5).max(500),
});
export type RejectRefundDto = z.infer<typeof RejectRefundDto>;

// Ledger schemas
export const CreateLedgerAccountSchema = z.object({
  code: z.string().trim().min(2).max(32).regex(/^[0-9]{4}$/),
  name: z.string().trim().min(2).max(120),
  type: z.enum(['ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE']),
  parentId: z.string().uuid().nullable().optional(),
  currency: z.string().default('INR'),
  isActive: z.boolean().default(true),
  description: z.string().trim().max(500).optional(),
});
export type CreateLedgerAccountDto = z.infer<typeof CreateLedgerAccountSchema>;

export const CreateLedgerTransactionSchema = z.object({
  description: z.string().trim().min(5).max(500),
  referenceType: z.string().optional(),
  referenceId: z.string().uuid().nullable().optional(),
  currency: z.string().default('INR'),
  entries: z.array(z.object({
    accountId: z.string().uuid(),
    debitPaise: z.number().int().nonnegative(),
    creditPaise: z.number().int().nonnegative(),
    description: z.string().trim().max(200).optional(),
  })).min(2).refine((entries) => {
    const totalDebit = entries.reduce((sum, e) => sum + e.debitPaise, 0);
    const totalCredit = entries.reduce((sum, e) => sum + e.creditPaise, 0);
    return totalDebit === totalCredit;
  }, 'Debits and credits must balance'),
});
export type CreateLedgerTransactionDto = z.infer<typeof CreateLedgerTransactionSchema>;

export const CreateLedgerEntrySchema = z.object({
  transactionId: z.string().uuid(),
  accountId: z.string().uuid(),
  debitPaise: z.number().int().nonnegative(),
  creditPaise: z.number().int().nonnegative(),
  description: z.string().trim().max(200).optional(),
});
export type CreateLedgerEntryDto = z.infer<typeof CreateLedgerEntrySchema>;

// Commission & Tax
export const CreateCommissionRuleSchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(500).optional(),
  rateBps: z.number().int().min(0).max(10000),
  minPaise: z.number().int().positive().optional(),
  maxPaise: z.number().int().positive().optional(),
  applicableVendorTypes: z.array(z.string()).optional(),
  applicableCategoryIds: z.array(z.string().uuid()).optional(),
  applicableVendorIds: z.array(z.string().uuid()).optional(),
  validFrom: z.string().datetime().optional(),
  validUntil: z.string().datetime().optional(),
  isActive: z.boolean().default(true),
  priority: z.number().int().default(0),
});
export type CreateCommissionRuleDto = z.infer<typeof CreateCommissionRuleSchema>;

export const CreateTaxRuleSchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(500).optional(),
  rateBps: z.number().int().min(0),
  applicableCategoryIds: z.array(z.string().uuid()).optional(),
  applicableStateCodes: z.array(z.string()).optional(),
  isCgst: z.boolean().default(false),
  isSgst: z.boolean().default(false),
  isIgst: z.boolean().default(false),
  validFrom: z.string().datetime().optional(),
  validUntil: z.string().datetime().optional(),
  isActive: z.boolean().default(true),
});
export type CreateTaxRuleDto = z.infer<typeof CreateTaxRuleSchema>;

// Settlement
export const CreateSettlementBatchSchema = z.object({
  vendorId: z.string().uuid(),
  periodStart: z.string().datetime(),
  periodEnd: z.string().datetime(),
  grossPaise: PaiseSchema,
  commissionPaise: PaiseSchema.default(0),
  taxPaise: PaiseSchema.default(0),
  shippingPaise: PaiseSchema.default(0),
  refundPaise: PaiseSchema.default(0),
  adjustmentPaise: z.number().int().default(0),
  netPayablePaise: PaiseSchema,
  currency: z.string().default('INR'),
});
export type CreateSettlementBatchDto = z.infer<typeof CreateSettlementBatchSchema>;

export const ProcessSettlementBatchSchema = z.object({
  batchId: z.string().uuid(),
  action: z.enum(['PROCESS', 'COMPLETE', 'FAIL', 'REVERSE']),
  processedBy: z.string().uuid().optional(),
  paymentReference: z.string().optional(),
});
export type ProcessSettlementBatchDto = z.infer<typeof ProcessSettlementBatchSchema>;

export const CreateSettlementLineSchema = z.object({
  batchId: z.string().uuid(),
  vendorOrderId: z.string().uuid(),
  orderId: z.string().uuid(),
  orderItemId: z.string().uuid(),
  grossPaise: PaiseSchema,
  commissionPaise: PaiseSchema.default(0),
  taxPaise: PaiseSchema.default(0),
  shippingPaise: PaiseSchema.default(0),
  refundPaise: PaiseSchema.default(0),
  netPayablePaise: PaiseSchema,
});
export type CreateSettlementLineDto = z.infer<typeof CreateSettlementLineSchema>;

// Reconciliation
export const CreateReconciliationJobSchema = z.object({
  jobType: z.enum(['PAYMENT_ORDER', 'REFUND_ORDER', 'LEDGER_BALANCE', 'SETTLEMENT']),
  referenceType: z.string().optional(),
  referenceId: z.string().uuid().optional(),
});
export type CreateReconciliationJobDto = z.infer<typeof CreateReconciliationJobSchema>;

// Response types
export interface PaymentIntentDto {
  id: string;
  orderId: string;
  gatewayId: string;
  externalId: string | null;
  status: string;
  amountPaise: number;
  currency: string;
  method: string | null;
  customerEmail: string | null;
  customerPhone: string | null;
  customerName: string | null;
  description: string | null;
  metadata: Record<string, unknown> | null;
  authorizedAt: string | null;
  capturedAt: string | null;
  failedAt: string | null;
  failureReason: string | null;
  cancelledAt: string | null;
  cancelledReason: string | null;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentAttemptDto {
  id: string;
  paymentIntentId: string;
  gatewayId: string;
  externalId: string | null;
  status: string;
  amountPaise: number;
  method: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  errorDescription: string | null;
  gatewayResponse: Record<string, unknown> | null;
  attemptedAt: string;
  completedAt: string | null;
}

export interface PaymentGatewayDto {
  id: string;
  name: string;
  displayName: string;
  config: Record<string, unknown>;
  isActive: boolean;
  isSandbox: boolean;
  supportedMethods: string[];
  supportedCurrencies: string[];
  createdAt: string;
  updatedAt: string;
}

export interface WebhookInboxDto {
  id: string;
  gatewayId: string;
  eventType: string;
  providerEventId: string;
  payload: Record<string, unknown>;
  headers: Record<string, string> | null;
  signature: string | null;
  verified: boolean;
  verifiedAt: string | null;
  processingStatus: string;
  processedAt: string | null;
  errorMessage: string | null;
  retryCount: number;
  receivedAt: string;
}

export interface RefundDto {
  id: string;
  paymentIntentId: string;
  orderId: string;
  vendorOrderId: string | null;
  returnId: string | null;
  gatewayId: string;
  externalId: string | null;
  status: string;
  amountPaise: number;
  currency: string;
  reason: string | null;
  initiatedBy: string | null;
  approvedBy: string | null;
  rejectedBy: string | null;
  approvedAt: string | null;
  rejectedAt: string | null;
  rejectedReason: string | null;
  gatewayRefundId: string | null;
  gatewayResponse: Record<string, unknown> | null;
  processedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LedgerAccountDto {
  id: string;
  code: string;
  name: string;
  type: string;
  parentId: string | null;
  currency: string;
  isActive: boolean;
  description: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LedgerTransactionDto {
  id: string;
  transactionNumber: string;
  description: string;
  referenceType: string | null;
  referenceId: string | null;
  currency: string;
  totalDebitPaise: number;
  totalCreditPaise: number;
  status: string;
  postedAt: string;
  reversedAt: string | null;
  reversedBy: string | null;
  reversalReason: string | null;
  createdBy: string | null;
  createdAt: string;
}

export interface LedgerEntryDto {
  id: string;
  transactionId: string;
  accountId: string;
  debitPaise: number;
  creditPaise: number;
  description: string | null;
  createdAt: string;
}

export interface CommissionRuleDto {
  id: string;
  name: string;
  description: string | null;
  rateBps: number;
  minPaise: number | null;
  maxPaise: number | null;
  applicableVendorTypes: string[];
  applicableCategoryIds: string[];
  applicableVendorIds: string[];
  validFrom: string;
  validUntil: string | null;
  isActive: boolean;
  priority: number;
  createdAt: string;
  updatedAt: string;
}

export interface TaxRuleDto {
  id: string;
  name: string;
  description: string | null;
  rateBps: number;
  applicableCategoryIds: string[];
  applicableStateCodes: string[];
  isCgst: boolean;
  isSgst: boolean;
  isIgst: boolean;
  validFrom: string;
  validUntil: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SettlementBatchDto {
  id: string;
  batchNumber: string;
  vendorId: string;
  periodStart: string;
  periodEnd: string;
  status: string;
  grossPaise: number;
  commissionPaise: number;
  taxPaise: number;
  shippingPaise: number;
  refundPaise: number;
  adjustmentPaise: number;
  netPayablePaise: number;
  currency: string;
  processedBy: string | null;
  processedAt: string | null;
  paidAt: string | null;
  paymentReference: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SettlementLineDto {
  id: string;
  batchId: string;
  vendorOrderId: string;
  orderId: string;
  orderItemId: string;
  grossPaise: number;
  commissionPaise: number;
  taxPaise: number;
  shippingPaise: number;
  refundPaise: number;
  netPayablePaise: number;
  status: string;
  holdReason: string | null;
  createdAt: string;
}

export interface ReconciliationJobDto {
  id: string;
  jobType: string;
  referenceType: string | null;
  referenceId: string | null;
  status: string;
  discrepancies: Record<string, unknown> | null;
  resolvedCount: number;
  startedAt: string | null;
  completedAt: string | null;
  errorMessage: string | null;
  createdAt: string;
}