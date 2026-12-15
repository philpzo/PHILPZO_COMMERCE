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
  BulkPredictionRequestSchema,
  OptimizationRequestSchema,
  type BulkPredictionRequestDto,
  type OptimizationRequestDto,
} from '@philpzo/contracts';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AuthGuard } from '../identity/guards/auth.guard';
import { RealmGuard } from '../identity/guards/realm.guard';
import { PolicyGuard } from '../identity/guards/policy.guard';
import { PredictiveService } from './predictive.service';

function extractMeta(req: any) {
  return {
    correlationId: req.correlationId,
    ipAddress: req.ip,
    userAgent: req.header('user-agent'),
  };
}

@ApiTags('Shipping - Predictive Analytics')
@ApiBearerAuth()
@Controller('shipping/predictive')
@UseGuards(AuthGuard, RealmGuard, PolicyGuard)
export class PredictiveController {
  constructor(@Inject(PredictiveService) private readonly predictiveService: PredictiveService) {}

  @Get('delivery/:shipmentId')
  @RequirePermissions('operations:predictive:read')
  @ApiOperation({ summary: 'Predict delivery date for a shipment' })
  async predictDelivery(@Param('shipmentId', new ParseUUIDPipe()) shipmentId: string) {
    return this.predictiveService.predictDelivery(shipmentId);
  }

  @Post('delivery/bulk')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('operations:predictive:read')
  @ApiOperation({ summary: 'Predict delivery dates for multiple shipments' })
  async predictBulkDelivery(
    @Body(new ZodValidationPipe(BulkPredictionRequestSchema)) dto: BulkPredictionRequestDto,
  ) {
    return this.predictiveService.predictBulkDelivery(dto);
  }

  @Get('model/metrics')
  @RequirePermissions('operations:predictive:read')
  @ApiOperation({ summary: 'Get prediction model metrics' })
  async getModelMetrics() {
    return this.predictiveService.getModelMetrics();
  }

  @Post('optimize')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('operations:optimization:read')
  @ApiOperation({ summary: 'Get optimal courier for a shipment' })
  async optimizeCourier(
    @Body(new ZodValidationPipe(OptimizationRequestSchema)) dto: OptimizationRequestDto,
    @Req() req: any,
  ) {
    return this.predictiveService.optimizeCourierSelection(dto);
  }
}