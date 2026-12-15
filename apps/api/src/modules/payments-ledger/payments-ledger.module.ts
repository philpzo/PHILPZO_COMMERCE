import { Module } from '@nestjs/common';
import { PaymentGatewayController } from './payment-gateway.controller';
import { PaymentIntentController } from './payment-intent.controller';
import { WebhookController } from './webhook.controller';
import { RefundController } from './refund.controller';
import { LedgerController } from './ledger.controller';
import { CommissionController } from './commission.controller';
import { TaxController } from './tax.controller';
import { SettlementController } from './settlement.controller';
import { ReconciliationController } from './reconciliation.controller';
import { PaymentGatewayService } from './payment-gateway.service';
import { PaymentIntentService } from './payment-intent.service';
import { WebhookService } from './webhook.service';
import { RefundService } from './refund.service';
import { LedgerService } from './ledger.service';
import { CommissionService } from './commission.service';
import { TaxService } from './tax.service';
import { SettlementService } from './settlement.service';
import { ReconciliationService } from './reconciliation.service';
import { InventoryModule } from '../inventory/inventory.module';
import { CartCheckoutModule } from '../cart-checkout/cart-checkout.module';
import { IdentityModule } from '../identity/identity.module';

@Module({
  imports: [IdentityModule, InventoryModule, CartCheckoutModule],
  controllers: [
    PaymentGatewayController,
    PaymentIntentController,
    WebhookController,
    RefundController,
    LedgerController,
    CommissionController,
    TaxController,
    SettlementController,
    ReconciliationController,
  ],
  providers: [
    PaymentGatewayService,
    PaymentIntentService,
    WebhookService,
    RefundService,
    LedgerService,
    CommissionService,
    TaxService,
    SettlementService,
    ReconciliationService,
  ],
  exports: [
    PaymentGatewayService,
    PaymentIntentService,
    WebhookService,
    RefundService,
    LedgerService,
    CommissionService,
    TaxService,
    SettlementService,
    ReconciliationService,
  ],
})
export class PaymentsLedgerModule {}