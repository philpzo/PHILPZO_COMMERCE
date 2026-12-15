import { Global, MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { CorrelationIdMiddleware } from './common/correlation.middleware';
import { loadApiEnv, type ApiEnv } from './common/env';
import { DatabaseModule, API_ENV } from './infra/database.module';
import { RedisModule } from './infra/redis.module';
import { AuditModule } from './modules/audit/audit.module';
import { CatalogModule } from './modules/catalog/catalog.module';
import { HealthModule } from './modules/health/health.module';
import { IdentityModule } from './modules/identity/identity.module';
import { VendorsModule } from './modules/vendors/vendors.module';
import { OutboxModule } from './modules/outbox/outbox.module';
import { InventoryModule } from './modules/inventory/inventory.module';
import { CartCheckoutModule } from './modules/cart-checkout/cart-checkout.module';
import { PaymentsLedgerModule } from './modules/payments-ledger/payments-ledger.module';
import { OrdersFulfilmentModule } from './modules/orders-fulfilment/orders-fulfilment.module';
import { ShippingModule } from './modules/shipping/shipping.module';

@Global()
@Module({
  imports: [
    DatabaseModule,
    RedisModule,
    AuditModule,
    HealthModule,
    IdentityModule,
    CatalogModule,
    VendorsModule,
    OutboxModule,
    InventoryModule,
    CartCheckoutModule,
    PaymentsLedgerModule,
    OrdersFulfilmentModule,
    ShippingModule,
  ],
  providers: [
    {
      provide: API_ENV,
      useFactory: (): ApiEnv => loadApiEnv(),
    },
  ],
  exports: [API_ENV],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(CorrelationIdMiddleware).forRoutes('*');
  }
}
