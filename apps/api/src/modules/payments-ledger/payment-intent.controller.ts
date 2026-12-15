import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CapturePaymentSchema,
  CreatePaymentIntentSchema,
  RefundPaymentSchema,
  type CapturePaymentDto,
  type CreatePaymentIntentDto,
  type RefundPaymentDto,
} from '@philpzo/contracts';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AuthGuard } from '../identity/guards/auth.guard';
import { RealmGuard } from '../identity/guards/realm.guard';
import { PolicyGuard } from '../identity/guards/policy.guard';
import { PaymentIntentService } from './payment-intent.service';
import type { RequestWithPrincipal } from '../identity/identity.types';

function extractMeta(req: any) {
  return {
    correlationId: req.correlationId,
    ipAddress: req.ip,
    userAgent: req.header('user-agent'),
  };
}

@ApiTags('Payment Intents')
@ApiBearerAuth()
@Controller('payment-intents')
@UseGuards(AuthGuard, RealmGuard, PolicyGuard)
export class PaymentIntentController {
  constructor(@Inject(PaymentIntentService) private readonly paymentIntentService: any) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions('vendor:offer:write')
  @ApiOperation({ summary: 'Create a payment intent for an order' })
  createPaymentIntent(
    @Body(new ZodValidationPipe(CreatePaymentIntentSchema)) dto: any,
    @Req() req: any,
  ) {
    return this.paymentIntentService.createPaymentIntent(req.principal!, dto, extractMeta(req));
  }

  @Get()
  @RequirePermissions('vendor:offer:read')
  @ApiOperation({ summary: 'List payment intents' })
  listPaymentIntents(
    @Query('orderId') orderId?: string,
    @Query('status') status?: string,
  ) {
    return this.paymentIntentService.listPaymentIntents(orderId, status);
  }

  @Get(':id')
  @RequirePermissions('vendor:offer:read')
  @ApiOperation({ summary: 'Get payment intent details' })
  getPaymentIntent(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.paymentIntentService.getPaymentIntent(id);
  }

  @Post(':id/authorize')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('vendor:offer:write')
  @ApiOperation({ summary: 'Authorize a payment intent' })
  authorizePayment(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(ConfirmPaymentIntentSchema)) dto: any,
    @Req() req: any,
  ) {
    return this.paymentIntentService.authorizePayment(req.principal!, { paymentIntentId: id, ...dto }, extractMeta(req));
  }

  @Post(':id/capture')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('vendor:offer:write')
  @ApiOperation({ summary: 'Capture an authorized payment' })
  capturePayment(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(CapturePaymentSchema)) dto: any,
    @Req() req: any,
  ) {
    return this.paymentIntentService.capturePayment(req.principal!, { paymentIntentId: id, ...dto }, extractMeta(req));
  }

  @Post(':id/refund')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('vendor:offer:write')
  @ApiOperation({ summary: 'Refund a captured payment' })
  refundPayment(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(RefundPaymentSchema)) dto: any,
    @Req() req: any,
  ) {
    return this.paymentIntentService.refundPayment(req.principal!, { paymentIntentId: id, ...dto }, extractMeta(req));
  }

  @Get(':id/attempts')
  @RequirePermissions('vendor:offer:read')
  @ApiOperation({ summary: 'List payment attempts for a payment intent' })
  listAttempts(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.paymentIntentService.listAttempts(id);
  }
}