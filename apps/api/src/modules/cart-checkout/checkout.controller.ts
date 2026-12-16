import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  ApplyCouponSchema,
  ConfirmCheckoutSchema,
  CreateCheckoutSessionSchema,
  type ApplyCouponDto,
  type ConfirmCheckoutDto,
  type CreateCheckoutSessionDto,
} from '@philpzo/contracts';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AuthGuard } from '../identity/guards/auth.guard';
import { RealmGuard } from '../identity/guards/realm.guard';
import { PolicyGuard } from '../identity/guards/policy.guard';
import { RequirePermissions } from '../identity/guards/decorators';
import { CheckoutService } from './checkout.service';
import type { RequestWithPrincipal } from '../identity/identity.types';

function extractMeta(req: RequestWithPrincipal): { correlationId?: string; ipAddress?: string; userAgent?: string } {
  return {
    correlationId: req.correlationId,
    ipAddress: req.ip,
    userAgent: req.header('user-agent'),
  };
}

@ApiTags('Checkout')
@ApiBearerAuth()
@Controller('checkout')
@UseGuards(AuthGuard, RealmGuard, PolicyGuard)
export class CheckoutController {
  constructor(@Inject(CheckoutService) private readonly checkoutService: CheckoutService) {}

  @Post('sessions')
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions('me:write')
  @ApiOperation({ summary: 'Create a checkout session from cart' })
  createSession(
    @Body(new ZodValidationPipe(CreateCheckoutSessionSchema)) dto: CreateCheckoutSessionDto,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.checkoutService.createCheckoutSession(req.principal!, dto, extractMeta(req));
  }

  @Post('sessions/:id/apply-coupon')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('me:write')
  @ApiOperation({ summary: 'Apply coupon to checkout session' })
  applyCoupon(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(ApplyCouponSchema)) dto: ApplyCouponDto,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.checkoutService.applyCoupon(req.principal!, { ...dto, checkoutSessionId: id }, extractMeta(req));
  }

  @Post('sessions/:id/confirm')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('me:write')
  @ApiOperation({ summary: 'Confirm checkout and create order' })
  confirm(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(ConfirmCheckoutSchema)) dto: ConfirmCheckoutDto,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.checkoutService.confirmCheckout(req.principal!, { ...dto, checkoutSessionId: id }, extractMeta(req));
  }

  @Get('sessions/:id')
  @RequirePermissions('me:read')
  @ApiOperation({ summary: 'Get checkout session details' })
  getSession(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: RequestWithPrincipal,
  ) {
    // Implementation would fetch session details
    return { id, message: 'Not implemented yet' };
  }
}
