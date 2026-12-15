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
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CreatePaymentGatewaySchema,
  UpdatePaymentGatewaySchema,
  type CreatePaymentGatewayDto,
  type UpdatePaymentGatewayDto,
} from '@philpzo/contracts';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AuthGuard } from '../identity/guards/auth.guard';
import { RealmGuard } from '../identity/guards/realm.guard';
import { PolicyGuard } from '../identity/guards/policy.guard';
import { PaymentGatewayService } from './payment-gateway.service';
import type { RequestWithPrincipal } from '../identity/identity.types';

function extractMeta(req: RequestWithPrincipal) {
  return {
    correlationId: req.correlationId,
    ipAddress: req.ip,
    userAgent: req.header('user-agent'),
  };
}

@ApiTags('Payment Gateways')
@ApiBearerAuth()
@Controller('payment-gateways')
@UseGuards(AuthGuard, RealmGuard, PolicyGuard)
@RequirePermissions('admin:payment_gateway:manage')
export class PaymentGatewayController {
  constructor(@Inject(PaymentGatewayService) private readonly gatewayService: PaymentGatewayService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions('admin:payment_gateway:manage')
  @ApiOperation({ summary: 'Create a new payment gateway (Admin only)' })
  createGateway(
    @Body(new ZodValidationPipe(CreatePaymentGatewaySchema)) dto: CreatePaymentGatewayDto,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.gatewayService.createGateway(req.principal!, dto, extractMeta(req));
  }

  @Get()
  @RequirePermissions('admin:payment_gateway:read')
  @ApiOperation({ summary: 'List all payment gateways (Admin only)' })
  listGateways() {
    return this.gatewayService.listGateways();
  }

  @Get(':id')
  @RequirePermissions('admin:payment_gateway:read')
  @ApiOperation({ summary: 'Get payment gateway details (Admin only)' })
  getGateway(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.gatewayService.getGateway(id);
  }

  @Patch(':id')
  @RequirePermissions('admin:payment_gateway:manage')
  @ApiOperation({ summary: 'Update payment gateway (Admin only)' })
  updateGateway(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(UpdatePaymentGatewaySchema)) dto: UpdatePaymentGatewayDto,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.gatewayService.updateGateway(req.principal!, id, dto, extractMeta(req));
  }
}