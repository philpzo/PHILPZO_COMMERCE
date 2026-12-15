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
  CreateShipmentSchema,
  UpdateShipmentSchema,
  AssignAwbSchema,
  SchedulePickupSchema,
  CancelShipmentSchema,
  GetShipmentsSchema,
  type CreateShipmentDto,
  type UpdateShipmentDto,
  type AssignAwbDto,
  type SchedulePickupDto,
  type CancelShipmentDto,
  type GetShipmentsDto,
} from '@philpzo/contracts';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AuthGuard } from '../identity/guards/auth.guard';
import { RealmGuard } from '../identity/guards/realm.guard';
import { PolicyGuard } from '../identity/guards/policy.guard';
import { ShipmentService } from './shipment.service';

function extractMeta(req: any) {
  return {
    correlationId: req.correlationId,
    ipAddress: req.ip,
    userAgent: req.header('user-agent'),
  };
}

@ApiTags('Shipping - Shipments')
@ApiBearerAuth()
@Controller('shipping/shipments')
@UseGuards(AuthGuard, RealmGuard, PolicyGuard)
export class ShipmentController {
  constructor(@Inject(ShipmentService) private readonly shipmentService: any) {}

  @Get()
  @RequirePermissions('operations:shipment:read')
  @ApiOperation({ summary: 'List shipments' })
  getShipments(
    @Query(new ZodValidationPipe(GetShipmentsSchema)) query: GetShipmentsDto,
    @Req() req: any,
  ) {
    return this.shipmentService.getShipments(req.principal!, query);
  }

  @Get(':id')
  @RequirePermissions('operations:shipment:read')
  @ApiOperation({ summary: 'Get shipment details' })
  getShipment(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.shipmentService.getShipment(id);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions('operations:shipment:write')
  @ApiOperation({ summary: 'Create shipment (Operations)' })
  createShipment(
    @Body(new ZodValidationPipe(CreateShipmentSchema)) dto: CreateShipmentDto,
    @Req() req: any,
  ) {
    return this.shipmentService.createShipment(req.principal!, dto, extractMeta(req));
  }

  @Patch(':id')
  @RequirePermissions('operations:shipment:write')
  @ApiOperation({ summary: 'Update shipment (Operations, only CREATED state)' })
  updateShipment(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(UpdateShipmentSchema)) dto: UpdateShipmentDto,
    @Req() req: any,
  ) {
    return this.shipmentService.updateShipment(req.principal!, id, dto, extractMeta(req));
  }

  @Post(':id/awb')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('operations:shipment:write')
  @ApiOperation({ summary: 'Assign AWB to shipment (Operations)' })
  assignAwb(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(AssignAwbSchema)) dto: AssignAwbDto,
    @Req() req: any,
  ) {
    return this.shipmentService.assignAwb(req.principal!, id, dto, extractMeta(req));
  }

  @Post(':id/pickup')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('operations:shipment:write')
  @ApiOperation({ summary: 'Schedule pickup for shipment (Operations)' })
  schedulePickup(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(SchedulePickupSchema)) dto: SchedulePickupDto,
    @Req() req: any,
  ) {
    return this.shipmentService.schedulePickup(req.principal!, id, dto, extractMeta(req));
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('operations:shipment:write')
  @ApiOperation({ summary: 'Cancel shipment (Operations)' })
  cancelShipment(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(CancelShipmentSchema)) dto: CancelShipmentDto,
    @Req() req: any,
  ) {
    return this.shipmentService.cancelShipment(req.principal!, id, dto, extractMeta(req));
  }
}