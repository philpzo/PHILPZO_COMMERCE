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
  CreateCourierSchema,
  UpdateCourierSchema,
  type CreateCourierDto,
  type UpdateCourierDto,
} from '@philpzo/contracts';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AuthGuard } from '../identity/guards/auth.guard';
import { RealmGuard } from '../identity/guards/realm.guard';
import { PolicyGuard } from '../identity/guards/policy.guard';
import { CourierService } from './courier.service';

function extractMeta(req: any) {
  return {
    correlationId: req.correlationId,
    ipAddress: req.ip,
    userAgent: req.header('user-agent'),
  };
}

@ApiTags('Shipping - Couriers')
@ApiBearerAuth()
@Controller('shipping/couriers')
@UseGuards(AuthGuard, RealmGuard, PolicyGuard)
export class CourierController {
  constructor(@Inject(CourierService) private readonly courierService: any) {}

  @Get()
  @RequirePermissions('admin:courier:read')
  @ApiOperation({ summary: 'List all active couriers' })
  getCouriers() {
    return this.courierService.getCouriers();
  }

  @Get(':id')
  @RequirePermissions('admin:courier:read')
  @ApiOperation({ summary: 'Get courier details' })
  getCourier(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.courierService.getCourier(id);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions('admin:courier:write')
  @ApiOperation({ summary: 'Create a new courier (Admin)' })
  createCourier(
    @Body(new ZodValidationPipe(CreateCourierSchema)) dto: CreateCourierDto,
    @Req() req: any,
  ) {
    return this.courierService.createCourier(req.principal!, dto, extractMeta(req));
  }

  @Patch(':id')
  @RequirePermissions('admin:courier:write')
  @ApiOperation({ summary: 'Update courier (Admin)' })
  updateCourier(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(UpdateCourierSchema)) dto: UpdateCourierDto,
    @Req() req: any,
  ) {
    return this.courierService.updateCourier(req.principal!, id, dto, extractMeta(req));
  }
}