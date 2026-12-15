import { Module } from '@nestjs/common';
import { CartController } from './cart.controller';
import { CheckoutController } from './checkout.controller';
import { CartService } from './cart.service';
import { CheckoutService } from './checkout.service';
import { CouponService } from './coupon.service';
import { OrderService } from './order.service';
import { InventoryModule } from '../inventory/inventory.module';
import { IdentityModule } from '../identity/identity.module';

@Module({
  imports: [IdentityModule, InventoryModule],
  controllers: [CartController, CheckoutController],
  providers: [CartService, CheckoutService, CouponService, OrderService],
  exports: [CartService, CheckoutService, CouponService, OrderService],
})
export class CartCheckoutModule {}