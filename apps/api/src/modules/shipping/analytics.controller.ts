import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  GetAnalyticsSchema,
  GetExceptionsSchema,
  GetAlertsSchema,
  AcknowledgeAlertSchema,
  ResolveExceptionSchema,
  GenerateReportSchema,
  type GetAnalyticsDto,
  type GetExceptionsDto,
  type GetAlertsDto,
  type AcknowledgeAlertDto,
  type ResolveExceptionDto,
  type GenerateReportDto,
} from '@philpzo/contracts';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AuthGuard } from '../identity/guards/auth.guard';
import { RealmGuard } from '../identity/guards/realm.guard';
import { PolicyGuard } from '../identity/guards/policy.guard';
import { AnalyticsService } from './analytics.service';

function extractMeta(req: any) {
  return {
    correlationId: req.correlationId,
    ipAddress: req.ip,
    userAgent: req.header('user-agent'),
  };
}

@ApiTags('Shipping - Analytics')
@ApiBearerAuth()
@Controller('shipping/analytics')
@UseGuards(AuthGuard, RealmGuard, PolicyGuard)
export class AnalyticsController {
  constructor(@Inject(AnalyticsService) private readonly analyticsService: AnalyticsService) {}

  @Get()
  @RequirePermissions('operations:analytics:read')
  @ApiOperation({ summary: 'Get comprehensive shipping analytics' })
  async getAnalytics(
    @Query(new ZodValidationPipe(GetAnalyticsSchema)) query: GetAnalyticsDto,
  ) {
    return this.analyticsService.getAnalytics(query);
  }

  @Get('kpis')
  @RequirePermissions('operations:analytics:read')
  @ApiOperation({ summary: 'Get key performance indicators' })
  async getKpis(
    @Query(new ZodValidationPipe(GetAnalyticsSchema)) query: GetAnalyticsDto,
  ) {
    const analytics = await this.analyticsService.getAnalytics(query);
    return analytics.kpis;
  }

  @Get('couriers')
  @RequirePermissions('operations:analytics:read')
  @ApiOperation({ summary: 'Get courier performance comparison' })
  async getCourierPerformance(
    @Query(new ZodValidationPipe(GetAnalyticsSchema)) query: GetAnalyticsDto,
  ) {
    const analytics = await this.analyticsService.getAnalytics(query);
    return analytics.courierPerformance;
  }

  @Get('zones')
  @RequirePermissions('operations:analytics:read')
  @ApiOperation({ summary: 'Get zone/region performance' })
  async getZonePerformance(
    @Query(new ZodValidationPipe(GetAnalyticsSchema)) query: GetAnalyticsDto,
  ) {
    const analytics = await this.analyticsService.getAnalytics(query);
    return analytics.zonePerformance;
  }

  @Get('trends')
  @RequirePermissions('operations:analytics:read')
  @ApiOperation({ summary: 'Get daily trends' })
  async getDailyTrends(
    @Query(new ZodValidationPipe(GetAnalyticsSchema)) query: GetAnalyticsDto,
  ) {
    const analytics = await this.analyticsService.getAnalytics(query);
    return analytics.dailyTrends;
  }

  @Get('ndr')
  @RequirePermissions('operations:analytics:read')
  @ApiOperation({ summary: 'Get NDR analytics' })
  async getNdrAnalytics(
    @Query(new ZodValidationPipe(GetAnalyticsSchema)) query: GetAnalyticsDto,
  ) {
    const analytics = await this.analyticsService.getAnalytics(query);
    return analytics.ndrAnalytics;
  }

  @Get('pickups')
  @RequirePermissions('operations:analytics:read')
  @ApiOperation({ summary: 'Get pickup analytics' })
  async getPickupAnalytics(
    @Query(new ZodValidationPipe(GetAnalyticsSchema)) query: GetAnalyticsDto,
  ) {
    const analytics = await this.analyticsService.getAnalytics(query);
    return analytics.pickupAnalytics;
  }

  @Get('costs')
  @RequirePermissions('operations:analytics:read')
  @ApiOperation({ summary: 'Get cost analytics' })
  async getCostAnalytics(
    @Query(new ZodValidationPipe(GetAnalyticsSchema)) query: GetAnalyticsDto,
  ) {
    const analytics = await this.analyticsService.getAnalytics(query);
    return analytics.costAnalytics;
  }

  @Get('operations')
  @RequirePermissions('operations:dashboard:read')
  @ApiOperation({ summary: 'Get operations dashboard' })
  async getOperationsDashboard() {
    return this.analyticsService.getOperationsDashboard();
  }

  @Get('exceptions')
  @RequirePermissions('operations:exceptions:read')
  @ApiOperation({ summary: 'Get shipment exceptions' })
  async getExceptions(
    @Query(new ZodValidationPipe(GetExceptionsSchema)) query: GetExceptionsDto,
  ) {
    return this.analyticsService.getExceptions(query);
  }

  @Get('alerts')
  @RequirePermissions('operations:alerts:read')
  @ApiOperation({ summary: 'Get active alerts' })
  async getAlerts(
    @Query(new ZodValidationPipe(GetAlertsSchema)) query: GetAlertsDto,
  ) {
    return this.analyticsService.getAlerts(query);
  }

  @Post('alerts/acknowledge')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('operations:alerts:write')
  @ApiOperation({ summary: 'Acknowledge an alert' })
  async acknowledgeAlert(
    @Body(new ZodValidationPipe(AcknowledgeAlertSchema)) dto: AcknowledgeAlertDto,
    @Req() req: any,
  ) {
    return this.analyticsService.acknowledgeAlert(dto);
  }

  @Post('exceptions/resolve')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('operations:exceptions:write')
  @ApiOperation({ summary: 'Resolve an exception' })
  async resolveException(
    @Body(new ZodValidationPipe(ResolveExceptionSchema)) dto: ResolveExceptionDto,
    @Req() req: any,
  ) {
    return this.analyticsService.resolveException(dto);
  }

  @Post('reports')
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions('operations:reports:write')
  @ApiOperation({ summary: 'Generate a report' })
  async generateReport(
    @Body(new ZodValidationPipe(GenerateReportSchema)) dto: GenerateReportDto,
    @Req() req: any,
  ) {
    return this.analyticsService.generateReport(dto);
  }
}