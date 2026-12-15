import 'reflect-metadata';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createConfiguredApp } from './app.factory';
import { ZodToOpenApi } from '@asteasolutions/zod-to-openapi';
import {
  // Auth
  RegisterRequestSchema,
  LoginRequestSchema,
  RefreshRequestSchema,
  LogoutRequestSchema,
  OtpRequestSchema,
  OtpVerifySchema,
  AccountRecoveryConfirmSchema,
  AdminMfaVerifySchema,
  UpdateMeSchema,
  AssignRoleSchema,
  UpdateLifecycleSchema,
  AbacRefundApprovalCheckSchema,
  // Catalog
  CreateCategorySchema,
  CreateBrandSchema,
  CreateProductSchema,
  UpdateProductSchema,
  PresignMediaUploadSchema,
  PublicCatalogQuerySchema,
  ModerationDecisionRequestSchema,
  // Vendor
  CreateVendorApplicationSchema,
  UpdateVendorApplicationSchema,
  AdminVendorApplicationDecisionSchema,
  PresignKycDocumentSchema,
  AdminKycDocumentDecisionSchema,
  AdminVendorLifecycleActionSchema,
  CreateVendorOfferSchema,
  UpdateVendorOfferSchema,
  AdminOfferModerationDecisionSchema,
  UpdateVendorProfileSchema,
  InviteVendorStaffSchema,
  UpdateVendorMembershipSchema,
  // Inventory
  CreateWarehouseSchema,
  CreateStoreSchema,
  UpdateWarehouseSchema,
  UpdateStoreSchema,
  AdjustStockSchema,
  ReserveStockSchema,
  ConfirmReservationSchema,
  ReleaseReservationSchema,
  TransferStockSchema,
  ReceiveTransferSchema,
  InventoryQuerySchema,
  // Cart & Checkout
  AddToCartSchema,
  UpdateCartItemSchema,
  RemoveFromCartSchema,
  GetCartSchema,
  CreateCheckoutSessionSchema,
  ApplyCouponSchema,
  ConfirmCheckoutSchema,
  GetOrdersSchema,
  CancelOrderSchema,
  CreateReturnSchema,
  ApproveReturnSchema,
  CreateCouponSchema,
  ValidateCouponSchema,
  // Payments & Ledger
  CreatePaymentGatewaySchema,
  UpdatePaymentGatewaySchema,
  CreatePaymentIntentSchema,
  ConfirmPaymentIntentSchema,
  CapturePaymentSchema,
  RefundPaymentSchema,
  WebhookInboxSchema,
  CreateRefundSchema,
  ApproveRefundSchema,
  RejectRefundSchema,
  CreateLedgerAccountSchema,
  CreateLedgerTransactionSchema,
  CreateLedgerEntrySchema,
  CreateCommissionRuleSchema,
  CreateTaxRuleSchema,
  CreateSettlementBatchSchema,
  ProcessSettlementBatchSchema,
  CreateSettlementLineSchema,
  CreateReconciliationJobSchema,
  // Orders, Fulfilment, Returns, Reviews, Q&A
  CancelOrderSchema,
  CreateReturnSchema,
  ApproveReturnSchema,
  CreateReviewSchema,
  UpdateReviewSchema,
  ModerateReviewSchema,
  CreateQuestionSchema,
  AnswerQuestionSchema,
  ModerateQuestionSchema,
  VoteReviewSchema,
  VoteAnswerSchema,
  GetReviewsSchema,
  GetQuestionsSchema,
  // Phase 9 - Shipping
  CreateCourierSchema,
  UpdateCourierSchema,
  CreateCourierAccountSchema,
  UpdateCourierAccountSchema,
  TestCourierAccountSchema,
  CreateShippingRuleSchema,
  UpdateShippingRuleSchema,
  EvaluateShippingRuleSchema,
  CreateShipmentSchema,
  UpdateShipmentSchema,
  AssignAwbSchema,
  SchedulePickupSchema,
  CancelShipmentSchema,
  GetShipmentsSchema,
  CreateShipmentEventSchema,
  GetShipmentEventsSchema,
  CreateNdrCaseSchema,
  ResolveNdrCaseSchema,
  GetNdrCasesSchema,
  GenerateLabelSchema,
  BulkGenerateLabelsSchema,
  VoidLabelSchema,
  GetLabelsSchema,
  CreateRateCardSchema,
  UpdateRateCardSchema,
  CalculateRateSchema,
  // Phase 11 - Analytics
  GetAnalyticsSchema,
  GetExceptionsSchema,
  GetAlertsSchema,
  AcknowledgeAlertSchema,
  ResolveExceptionSchema,
  GenerateReportSchema,
  DateRangeSchema,
  DateRangePresetSchema,
  ReportTypeSchema,
  ReportFormatSchema,
  // Phase 12 - Real-time & Predictive
  WSEventTypeSchema,
  WSEventSchema,
  WSConnectionSchema,
  RealTimeKpiSchema,
  LiveShipmentSchema,
  CourierLiveStatusSchema,
  DeliveryPredictionSchema,
  BulkPredictionRequestSchema,
  ModelMetricsSchema,
  PredictionFeatureSchema,
  CourierOptionSchema,
  OptimizationRequestSchema,
  OptimizationResultSchema,
  CostOptimizationRuleSchema,
  VendorDashboardSchema,
  VendorShipmentDetailSchema,
  AnomalyDetectionConfigSchema,
  AnomalyResultSchema,
  SeasonalBaselineSchema,
  AlertNotificationSchema,
  AlertEscalationSchema,
  WSChannelSchema,
  WSSubscriptionSchema,
} from '@philpzo/contracts';

async function exportOpenApi(): Promise<void> {
  // Set deterministic safe placeholders if exporting OpenAPI in build/CI without live DB connections
  process.env.DATABASE_URL ??= 'postgresql://placeholder:placeholder@localhost:5432/placeholder';
  process.env.JWT_ACCESS_SECRET ??= 'openapi_export_placeholder_access_secret_32_chars';
  process.env.JWT_REFRESH_SECRET ??= 'openapi_export_placeholder_refresh_secret_32_chars';
  process.env.MFA_ENCRYPTION_KEY ??=
    '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

  const { app, openApiDocument } = await createConfiguredApp();

  // Register Zod schemas with OpenAPI
  const zodToOpenApi = new ZodToOpenApi(openApiDocument.components.schemas);

  // Auth schemas
  zodToOpenApi.register('RegisterRequest', RegisterRequestSchema);
  zodToOpenApi.register('LoginRequest', LoginRequestSchema);
  zodToOpenApi.register('RefreshRequest', RefreshRequestSchema);
  zodToOpenApi.register('LogoutRequest', LogoutRequestSchema);
  zodToOpenApi.register('OtpRequest', OtpRequestSchema);
  zodToOpenApi.register('OtpVerify', OtpVerifySchema);
  zodToOpenApi.register('AccountRecoveryConfirm', AccountRecoveryConfirmSchema);
  zodToOpenApi.register('AdminMfaVerify', AdminMfaVerifySchema);
  zodToOpenApi.register('UpdateMe', UpdateMeSchema);
  zodToOpenApi.register('AssignRole', AssignRoleSchema);
  zodToOpenApi.register('UpdateLifecycle', UpdateLifecycleSchema);
  zodToOpenApi.register('AbacRefundApprovalCheck', AbacRefundApprovalCheckSchema);

  // Catalog schemas
  zodToOpenApi.register('CreateCategory', CreateCategorySchema);
  zodToOpenApi.register('CreateBrand', CreateBrandSchema);
  zodToOpenApi.register('CreateProduct', CreateProductSchema);
  zodToOpenApi.register('UpdateProduct', UpdateProductSchema);
  zodToOpenApi.register('PresignMediaUpload', PresignMediaUploadSchema);
  zodToOpenApi.register('PublicCatalogQuery', PublicCatalogQuerySchema);
  zodToOpenApi.register('ModerationDecisionRequest', ModerationDecisionRequestSchema);

  // Vendor schemas
  zodToOpenApi.register('CreateVendorApplication', CreateVendorApplicationSchema);
  zodToOpenApi.register('UpdateVendorApplication', UpdateVendorApplicationSchema);
  zodToOpenApi.register('AdminVendorApplicationDecision', AdminVendorApplicationDecisionSchema);
  zodToOpenApi.register('PresignKycDocument', PresignKycDocumentSchema);
  zodToOpenApi.register('AdminKycDocumentDecision', AdminKycDocumentDecisionSchema);
  zodToOpenApi.register('AdminVendorLifecycleAction', AdminVendorLifecycleActionSchema);
  zodToOpenApi.register('CreateVendorOffer', CreateVendorOfferSchema);
  zodToOpenApi.register('UpdateVendorOffer', UpdateVendorOfferSchema);
  zodToOpenApi.register('AdminOfferModerationDecision', AdminOfferModerationDecisionSchema);
  zodToOpenApi.register('UpdateVendorProfile', UpdateVendorProfileSchema);
  zodToOpenApi.register('InviteVendorStaff', InviteVendorStaffSchema);
  zodToOpenApi.register('UpdateVendorMembership', UpdateVendorMembershipSchema);

  // Inventory schemas
  zodToOpenApi.register('CreateWarehouse', CreateWarehouseSchema);
  zodToOpenApi.register('CreateStore', CreateStoreSchema);
  zodToOpenApi.register('UpdateWarehouse', UpdateWarehouseSchema);
  zodToOpenApi.register('UpdateStore', UpdateStoreSchema);
  zodToOpenApi.register('AdjustStock', AdjustStockSchema);
  zodToOpenApi.register('ReserveStock', ReserveStockSchema);
  zodToOpenApi.register('ConfirmReservation', ConfirmReservationSchema);
  zodToOpenApi.register('ReleaseReservation', ReleaseReservationSchema);
  zodToOpenApi.register('TransferStock', TransferStockSchema);
  zodToOpenApi.register('ReceiveTransfer', ReceiveTransferSchema);
  zodToOpenApi.register('InventoryQuery', InventoryQuerySchema);

  // Cart & Checkout schemas
  zodToOpenApi.register('AddToCart', AddToCartSchema);
  zodToOpenApi.register('UpdateCartItem', UpdateCartItemSchema);
  zodToOpenApi.register('RemoveFromCart', RemoveFromCartSchema);
  zodToOpenApi.register('GetCart', GetCartSchema);
  zodToOpenApi.register('CreateCheckoutSession', CreateCheckoutSessionSchema);
  zodToOpenApi.register('ApplyCoupon', ApplyCouponSchema);
  zodToOpenApi.register('ConfirmCheckout', ConfirmCheckoutSchema);
  zodToOpenApi.register('GetOrders', GetOrdersSchema);
  zodToOpenApi.register('CancelOrder', CancelOrderSchema);
  zodToOpenApi.register('CreateReturn', CreateReturnSchema);
  zodToOpenApi.register('ApproveReturn', ApproveReturnSchema);
  zodToOpenApi.register('CreateCoupon', CreateCouponSchema);
  zodToOpenApi.register('ValidateCoupon', ValidateCouponSchema);

  // Payments & Ledger schemas
  zodToOpenApi.register('CreatePaymentGateway', CreatePaymentGatewaySchema);
  zodToOpenApi.register('UpdatePaymentGateway', UpdatePaymentGatewaySchema);
  zodToOpenApi.register('CreatePaymentIntent', CreatePaymentIntentSchema);
  zodToOpenApi.register('ConfirmPaymentIntent', ConfirmPaymentIntentSchema);
  zodToOpenApi.register('CapturePayment', CapturePaymentSchema);
  zodToOpenApi.register('RefundPayment', RefundPaymentSchema);
  zodToOpenApi.register('WebhookInbox', WebhookInboxSchema);
  zodToOpenApi.register('CreateRefund', CreateRefundSchema);
  zodToOpenApi.register('ApproveRefund', ApproveRefundSchema);
  zodToOpenApi.register('RejectRefund', RejectRefundSchema);
  zodToOpenApi.register('CreateLedgerAccount', CreateLedgerAccountSchema);
  zodToOpenApi.register('CreateLedgerTransaction', CreateLedgerTransactionSchema);
  zodToOpenApi.register('CreateLedgerEntry', CreateLedgerEntrySchema);
  zodToOpenApi.register('CreateCommissionRule', CreateCommissionRuleSchema);
  zodToOpenApi.register('CreateTaxRule', CreateTaxRuleSchema);
  zodToOpenApi.register('CreateSettlementBatch', CreateSettlementBatchSchema);
  zodToOpenApi.register('ProcessSettlementBatch', ProcessSettlementBatchSchema);
  zodToOpenApi.register('CreateSettlementLine', CreateSettlementLineSchema);
  zodToOpenApi.register('CreateReconciliationJob', CreateReconciliationJobSchema);

  // Phase 8 - Orders, Fulfilment, Returns, Reviews, Q&A schemas
  zodToOpenApi.register('CancelOrder', CancelOrderSchema);
  zodToOpenApi.register('CreateReturn', CreateReturnSchema);
  zodToOpenApi.register('ApproveReturn', ApproveReturnSchema);
  zodToOpenApi.register('CreateReview', CreateReviewSchema);
  zodToOpenApi.register('UpdateReview', UpdateReviewSchema);
  zodToOpenApi.register('ModerateReview', ModerateReviewSchema);
  zodToOpenApi.register('CreateQuestion', CreateQuestionSchema);
  zodToOpenApi.register('AnswerQuestion', AnswerQuestionSchema);
  zodToOpenApi.register('ModerateQuestion', ModerateQuestionSchema);
  zodToOpenApi.register('VoteReview', VoteReviewSchema);
  zodToOpenApi.register('VoteAnswer', VoteAnswerSchema);
  zodToOpenApi.register('GetReviews', GetReviewsSchema);
  zodToOpenApi.register('GetQuestions', GetQuestionsSchema);

  // Phase 9 - Shipping schemas
  zodToOpenApi.register('CreateCourier', CreateCourierSchema);
  zodToOpenApi.register('UpdateCourier', UpdateCourierSchema);
  zodToOpenApi.register('CreateCourierAccount', CreateCourierAccountSchema);
  zodToOpenApi.register('UpdateCourierAccount', UpdateCourierAccountSchema);
  zodToOpenApi.register('TestCourierAccount', TestCourierAccountSchema);
  zodToOpenApi.register('CreateShippingRule', CreateShippingRuleSchema);
  zodToOpenApi.register('UpdateShippingRule', UpdateShippingRuleSchema);
  zodToOpenApi.register('EvaluateShippingRule', EvaluateShippingRuleSchema);
  zodToOpenApi.register('CreateShipment', CreateShipmentSchema);
  zodToOpenApi.register('UpdateShipment', UpdateShipmentSchema);
  zodToOpenApi.register('AssignAwb', AssignAwbSchema);
  zodToOpenApi.register('SchedulePickup', SchedulePickupSchema);
  zodToOpenApi.register('CancelShipment', CancelShipmentSchema);
  zodToOpenApi.register('GetShipments', GetShipmentsSchema);
  zodToOpenApi.register('CreateShipmentEvent', CreateShipmentEventSchema);
  zodToOpenApi.register('GetShipmentEvents', GetShipmentEventsSchema);
  zodToOpenApi.register('CreateNdrCase', CreateNdrCaseSchema);
  zodToOpenApi.register('ResolveNdrCase', ResolveNdrCaseSchema);
  zodToOpenApi.register('GetNdrCases', GetNdrCasesSchema);
  zodToOpenApi.register('GenerateLabel', GenerateLabelSchema);
  zodToOpenApi.register('BulkGenerateLabels', BulkGenerateLabelsSchema);
  zodToOpenApi.register('VoidLabel', VoidLabelSchema);
  zodToOpenApi.register('GetLabels', GetLabelsSchema);
  zodToOpenApi.register('CreateRateCard', CreateRateCardSchema);
  zodToOpenApi.register('UpdateRateCard', UpdateRateCardSchema);
  zodToOpenApi.register('CalculateRate', CalculateRateSchema);

  // Phase 11 - Analytics schemas
  zodToOpenApi.register('GetAnalytics', GetAnalyticsSchema);
  zodToOpenApi.register('GetExceptions', GetExceptionsSchema);
  zodToOpenApi.register('GetAlerts', GetAlertsSchema);
  zodToOpenApi.register('AcknowledgeAlert', AcknowledgeAlertSchema);
  zodToOpenApi.register('ResolveException', ResolveExceptionSchema);
  zodToOpenApi.register('GenerateReport', GenerateReportSchema);
  zodToOpenApi.register('DateRange', DateRangeSchema);
  zodToOpenApi.register('DateRangePreset', DateRangePresetSchema);
  zodToOpenApi.register('ReportType', ReportTypeSchema);
  zodToOpenApi.register('ReportFormat', ReportFormatSchema);

  // Phase 12 - Real-time & Predictive schemas
  zodToOpenApi.register('WSEventType', WSEventTypeSchema);
  zodToOpenApi.register('WSEvent', WSEventSchema);
  zodToOpenApi.register('WSConnection', WSConnectionSchema);
  zodToOpenApi.register('RealTimeKpi', RealTimeKpiSchema);
  zodToOpenApi.register('LiveShipment', LiveShipmentSchema);
  zodToOpenApi.register('CourierLiveStatus', CourierLiveStatusSchema);
  zodToOpenApi.register('DeliveryPrediction', DeliveryPredictionSchema);
  zodToOpenApi.register('BulkPredictionRequest', BulkPredictionRequestSchema);
  zodToOpenApi.register('ModelMetrics', ModelMetricsSchema);
  zodToOpenApi.register('PredictionFeature', PredictionFeatureSchema);
  zodToOpenApi.register('CourierOption', CourierOptionSchema);
  zodToOpenApi.register('OptimizationRequest', OptimizationRequestSchema);
  zodToOpenApi.register('OptimizationResult', OptimizationResultSchema);
  zodToOpenApi.register('CostOptimizationRule', CostOptimizationRuleSchema);
  zodToOpenApi.register('VendorDashboard', VendorDashboardSchema);
  zodToOpenApi.register('VendorShipmentDetail', VendorShipmentDetailSchema);
  zodToOpenApi.register('AnomalyDetectionConfig', AnomalyDetectionConfigSchema);
  zodToOpenApi.register('AnomalyResult', AnomalyResultSchema);
  zodToOpenApi.register('SeasonalBaseline', SeasonalBaselineSchema);
  zodToOpenApi.register('AlertNotification', AlertNotificationSchema);
  zodToOpenApi.register('AlertEscalation', AlertEscalationSchema);
  zodToOpenApi.register('WSChannel', WSChannelSchema);
  zodToOpenApi.register('WSSubscription', WSSubscriptionSchema);

  // Build the document
  zodToOpenApi.build();

  const outDir = resolve(__dirname, '../../../docs/api');
  mkdirSync(outDir, { recursive: true });
  writeFileSync(resolve(outDir, 'openapi.json'), JSON.stringify(openApiDocument, null, 2) + '\n');
  await app.close();
}

exportOpenApi().catch((err) => {
  console.error('OpenAPI export failed:', err);
  process.exit(1);
});
