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
  CreateShipmentEventSchema,
  GetShipmentEventsSchema,
  type CreateShipmentEventDto,
  type GetShipmentEventsDto,
} from '@philpzo/contracts';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AuthGuard } from '../identity/guards/auth.guard';
import { RealmGuard } from '../identity/guards/realm.guard';
import { PolicyGuard } from '../identity/guards/policy.guard';
import { ShipmentEventService } from './shipment-event.service';

function extractMeta(req: any) {
  return {
    correlationId: req.correlationId,
    ipAddress: req.ip,
    userAgent: req.header('user-agent'),
  };
}

@ApiTags('Shipping - Shipment Events')
@ApiBearerAuth()
@Controller('shipping/shipments/:shipmentId/events')
@UseGuards(AuthGuard, RealmGuard, PolicyGuard)
export class ShipmentEventController {
  constructor(@Inject(ShipmentEventService) private readonly shipmentEventService: any) {}

  @Get()
  @RequirePermissions('operations:shipment:read')
  @ApiOperation({ summary: 'Get shipment tracking events' })
  getShipmentEvents(
    @Param('shipmentId', new ParseUUIDPipe()) shipmentId: string,
    @Query(new ZodValidationPipe(GetShipmentEventsSchema)) query: GetShipmentEventsDto,
  ) {
    return this.shipmentEventService.getShipmentEvents({ ...query, shipmentId });
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions('operations:shipment:write')
  @ApiOperation({ summary: 'Create shipment event (Operations, Webhook)' })
  createShipmentEvent(
    @Param('shipmentId', new ParseUUIDPipe()) shipmentId: string,
    @Body(new ZodValidationPipe(CreateShipmentEventSchema)) dto: CreateShipmentEventDto,
    @Req() req: any,
  ) {
    return this.shipmentEventService.createShipmentEvent(req.principal!, { ...dto, shipmentId }, extractMeta(req));
  }
}