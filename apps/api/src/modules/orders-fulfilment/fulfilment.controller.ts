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
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AuthGuard } from '../identity/guards/auth.guard';
import { RealmGuard } from '../identity/guards/realm.guard';
import { PolicyGuard } from '../identity/guards/policy.guard';
import { FulfilmentService } from './fulfilment.service';
import type { RequestWithPrincipal } from '../identity/identity.types';

function extractMeta(req: any) {
  return {
    correlationId: req.correlationId,
    ipAddress: req.ip,
    userAgent: req.header('user-agent'),
  };
}

@ApiTags('Fulfilment')
@ApiBearerAuth()
@Controller('fulfilment')
@UseGuards(AuthGuard, RealmGuard, PolicyGuard)
export class FulfilmentController {
  constructor(@Inject(FulfilmentService) private readonly fulfilmentService: any) {}

  @Get()
  @RequirePermissions('operations:fulfilment:read')
  @ApiOperation({ summary: 'List fulfilment orders (Operations)' })
  getFulfilmentOrders(
    @Query('status') status?: string,
    @Query('vendorOrderId') vendorOrderId?: string,
    @Query('storeId') storeId?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.fulfilmentService.getFulfilmentOrders({
      status,
      vendorOrderId,
      storeId,
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 20,
    });
  }

  @Get(':id')
  @RequirePermissions('operations:fulfilment:read')
  @RequireInventoryScope({ locationType: 'STORE', locationId: req => req.params.id })
  @ApiOperation({ summary: 'Get fulfilment order details (Operations)' })
  getFulfilmentOrder(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.fulfilmentService.getFulfilmentOrder(id);
  }

  @Post(':id/assign-partner')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('operations:fulfilment:write')
  @ApiOperation({ summary: 'Assign delivery partner to fulfilment order (Operations)' })
  assignPartner(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(z.object({ deliveryPartnerId: z.string().uuid() }))) dto: { deliveryPartnerId: string },
    @Req() req: any,
  ) {
    return this.fulfilmentService.assignDeliveryPartner(req.principal!, id, dto, extractMeta(req));
  }

  @Post(':id/accept')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('delivery:shift:write')
  @ApiOperation({ summary: 'Delivery partner accepts assignment' })
  acceptAssignment(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: any,
  ) {
    return this.fulfilmentService.acceptAssignment(req.principal!, id, extractMeta(req));
  }

  @Post(':id/start-picking')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('operations:fulfilment:write')
  @RequireInventoryScope({ locationType: 'STORE' })
  @ApiOperation({ summary: 'Start picking for fulfilment order (Operations)' })
  startPicking(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: any,
  ) {
    return this.fulfilmentService.startPicking(req.principal!, id, extractMeta(req));
  }

  @Post(':id/complete-picking')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('operations:fulfilment:write')
  @RequireInventoryScope({ locationType: 'STORE' })
  @ApiOperation({ summary: 'Complete picking for fulfilment order (Operations)' })
  completePicking(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: any,
  ) {
    return this.fulfilmentService.completePicking(req.principal!, id, extractMeta(req));
  }

  @Post(':id/handover')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('operations:fulfilment:write')
  @RequireInventoryScope({ locationType: 'STORE' })
  @ApiOperation({ summary: 'Handover to delivery partner (Operations)' })
  handoverToPartner(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: any,
  ) {
    return this.fulfilmentService.handoverToPartner(req.principal!, id, extractMeta(req));
  }

  @Post(':id/deliver')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('delivery:shift:write')
  @ApiOperation({ summary: 'Mark fulfilment order as delivered (Delivery Partner)' })
  markDelivered(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: any,
  ) {
    return this.fulfilmentService.markDelivered(req.principal!, id, extractMeta(req));
  }

  @Post(':id/fail')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('operations:fulfilment:write')
  @RequireInventoryScope({ locationType: 'STORE' })
  @ApiOperation({ summary: 'Mark fulfilment order as failed (Operations)' })
  markFailed(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(z.object({ reason: z.string().trim().min(5).max(500) }))) dto: { reason: string },
    @Req() req: any,
  ) {
    return this.fulfilmentService.markFailed(req.principal!, id, dto, extractMeta(req));
  }
}