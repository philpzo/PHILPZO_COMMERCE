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
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  ApplyCouponSchema,
  CreateCouponSchema,
  ValidateCouponSchema,
  type ApplyCouponDto,
  type CreateCouponDto,
  type ValidateCouponDto,
} from '@philpzo/contracts';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AuthGuard } from '../identity/guards/auth.guard';
import { RealmGuard } from '../identity/guards/realm.guard';
import { PolicyGuard } from '../identity/guards/policy.guard';
import { RequirePermissions } from '../identity/guards/decorators';
import { CouponService } from './coupon.service';
import type { RequestWithPrincipal } from '../identity/identity.types';

function extractMeta(req: RequestWithPrincipal): { correlationId?: string; ipAddress?: string; userAgent?: string } {
  return {
    correlationId: req.correlationId,
    ipAddress: req.ip,
    userAgent: req.header('user-agent'),
  };
}

@ApiTags('Coupons')
@ApiBearerAuth()
@Controller('coupons')
@UseGuards(AuthGuard, RealmGuard, PolicyGuard)
export class CouponController {
  constructor(@Inject(CouponService) private readonly couponService: CouponService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions('admin:coupon:manage')
  @ApiOperation({ summary: 'Create a new coupon (Admin/Operations)' })
  createCoupon(
    @Body(new ZodValidationPipe(CreateCouponSchema)) dto: CreateCouponDto,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.couponService.createCoupon(req.principal!, dto, extractMeta(req));
  }

  @Post('validate')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('me:read')
  @ApiOperation({ summary: 'Validate a coupon code' })
  validateCoupon(
    @Body(new ZodValidationPipe(ValidateCouponSchema)) dto: ValidateCouponDto,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.couponService.validateCoupon(dto, extractMeta(req));
  }

  @Post('apply')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('me:write')
  @ApiOperation({ summary: 'Apply coupon to checkout session' })
  applyCoupon(
    @Body(new ZodValidationPipe(ApplyCouponSchema)) body: ApplyCouponDto,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.couponService.applyCoupon(req.principal!, body, extractMeta(req));
  }
}
