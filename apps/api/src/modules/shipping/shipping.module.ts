import { Module } from '@nestjs/common';
import { CourierController } from './courier.controller';
import { CourierAccountController } from './courier-account.controller';
import { ShippingRuleController } from './shipping-rule.controller';
import { ShipmentController } from './shipment.controller';
import { ShipmentEventController } from './shipment-event.controller';
import { NdrController } from './ndr.controller';
import { ShippingLabelController } from './shipping-label.controller';
import { RateCardController } from './rate-card.controller';
import { CourierWebhookController } from './courier-webhook.controller';
import { ManifestController } from './manifest.controller';
import { PublicTrackingController } from './public-tracking.controller';
import { AnalyticsController } from './analytics.controller';
import { PredictiveController } from './predictive.controller';
import { VendorAnalyticsController } from './vendor-analytics.controller';
import { CourierService } from './courier.service';
import { CourierAccountService } from './courier-account.service';
import { ShippingRuleService } from './shipping-rule.service';
import { ShipmentService } from './shipment.service';
import { ShipmentEventService } from './shipment-event.service';
import { NdrService } from './ndr.service';
import { ShippingLabelService } from './shipping-label.service';
import { RateCardService } from './rate-card.service';
import { ManifestService } from './manifest.service';
import { AnalyticsService } from './analytics.service';
import { PredictiveService } from './predictive.service';
import { VendorAnalyticsService } from './vendor-analytics.service';
import { AnomalyDetectionService } from './anomaly-detection.service';
import { RealtimeGateway } from './realtime.gateway';
import { CourierAdapterFactory } from './courier-adapter.factory';
import { DelhiveryAdapter } from './adapters/delhivery.adapter';
import { BlueDartAdapter } from './adapters/bluedart.adapter';
import { EkartAdapter } from './adapters/ekart.adapter';
import { XpressBeesAdapter } from './adapters/xpressbees.adapter';
import { ShadowfaxAdapter } from './adapters/shadowfax.adapter';
import { DtdcAdapter } from './adapters/dtdc.adapter';
import { InventoryModule } from '../inventory/inventory.module';
import { CartCheckoutModule } from '../cart-checkout/cart-checkout.module';
import { OrdersFulfilmentModule } from '../orders-fulfilment/orders-fulfilment.module';
import { IdentityModule } from '../identity/identity.module';

@Module({
  imports: [IdentityModule, InventoryModule, CartCheckoutModule, OrdersFulfilmentModule],
  controllers: [
    CourierController,
    CourierAccountController,
    ShippingRuleController,
    ShipmentController,
    ShipmentEventController,
    NdrController,
    ShippingLabelController,
    RateCardController,
    CourierWebhookController,
    ManifestController,
    PublicTrackingController,
    AnalyticsController,
    PredictiveController,
    VendorAnalyticsController,
  ],
  providers: [
    CourierService,
    CourierAccountService,
    ShippingRuleService,
    ShipmentService,
    ShipmentEventService,
    NdrService,
    ShippingLabelService,
    RateCardService,
    ManifestService,
    AnalyticsService,
    PredictiveService,
    VendorAnalyticsService,
    AnomalyDetectionService,
    RealtimeGateway,
    CourierAdapterFactory,
    DelhiveryAdapter,
    BlueDartAdapter,
    EkartAdapter,
    XpressBeesAdapter,
    ShadowfaxAdapter,
    DtdcAdapter,
  ],
  exports: [
    CourierService,
    CourierAccountService,
    ShippingRuleService,
    ShipmentService,
    ShipmentEventService,
    NdrService,
    ShippingLabelService,
    RateCardService,
    ManifestService,
    AnalyticsService,
    PredictiveService,
    VendorAnalyticsService,
    AnomalyDetectionService,
    CourierAdapterFactory,
  ],
})
export class ShippingModule {}