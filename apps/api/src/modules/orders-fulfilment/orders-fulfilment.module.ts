import { Module } from '@nestjs/common';
import { OrderController } from './order.controller';
import { FulfilmentController } from './fulfilment.controller';
import { ReturnController } from './return.controller';
import { ReviewController } from './review.controller';
import { QuestionController } from './question.controller';
import { OrderService } from './order.service';
import { FulfilmentService } from './fulfilment.service';
import { ReturnService } from './return.service';
import { ReviewService } from './review.service';
import { QuestionService } from './question.service';
import { InventoryModule } from '../inventory/inventory.module';
import { CartCheckoutModule } from '../cart-checkout/cart-checkout.module';
import { PaymentsLedgerModule } from '../payments-ledger/payments-ledger.module';
import { IdentityModule } from '../identity/identity.module';

@Module({
  imports: [IdentityModule, InventoryModule, CartCheckoutModule, PaymentsLedgerModule],
  controllers: [
    OrderController,
    FulfilmentController,
    ReturnController,
    ReviewController,
    QuestionController,
  ],
  providers: [
    OrderService,
    FulfilmentService,
    ReturnService,
    ReviewService,
    QuestionService,
  ],
  exports: [
    OrderService,
    FulfilmentService,
    ReturnService,
    ReviewService,
    QuestionService,
  ],
})
export class OrdersFulfilmentModule {}