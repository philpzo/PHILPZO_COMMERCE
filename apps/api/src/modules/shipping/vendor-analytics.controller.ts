import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseUUIDPipe,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AuthGuard } from '../identity/guards/auth.guard';
import { RealmGuard } from '../identity/guards/realm.guard';
import { PolicyGuard } from '../identity/guards/policy.guard';
import { VendorAnalyticsService } from './vendor-analytics.service';

const VendorDashboardQuerySchema = z.object({
  from: z.string().date(),
  to: z.string().date(),
});

type VendorDashboardQueryDto = z.infer<typeof VendorDashboardQuerySchema>;

const VendorShipmentsQuerySchema = z.object({
  status: z.string().optional(),
  courierType: z.string().optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  from: z.string().date().optional(),
  to: z.string().date().optional(),
});

type VendorShipmentsQueryDto = z.infer<typeof VendorShipmentsQuerySchema>;

@ApiTags('Shipping - Vendor Analytics')
@ApiBearerAuth()
@Controller('shipping/vendor/analytics')
@UseGuards(AuthGuard, RealmGuard, PolicyGuard)
export class VendorAnalyticsController {
  constructor(@Inject(VendorAnalyticsService) private readonly vendorAnalyticsService: VendorAnalyticsService) {}

  @Get('dashboard')
  @RequirePermissions('vendor:analytics:read')
  @ApiOperation({ summary: 'Get vendor analytics dashboard' })
  async getVendorDashboard(
    @Query(new ZodValidationPipe(VendorDashboardQuerySchema)) query: VendorDashboardQueryDto,
    @Req() req: any,
  ) {
    const vendorId = req.principal?.vendorId;
    if (!vendorId) {
      throw new Error('Vendor ID not found in principal');
    }
    return this.vendorAnalyticsService.getVendorDashboard(vendorId, { from: query.from, to: query.to });
  }

  @Get('shipments')
  @RequirePermissions('vendor:analytics:read')
  @ApiOperation({ summary: 'Get vendor shipments with filters' })
  async getVendorShipments(
    @Query(new ZodValidationPipe(VendorShipmentsQuerySchema)) query: VendorShipmentsQueryDto,
    @Req() req: any,
  ) {
    const vendorId = req.principal?.vendorId;
    if (!vendorId) {
      throw new Error('Vendor ID not found in principal');
    }
    return this.vendorAnalyticsService.getVendorShipments(vendorId, query);
  }
}