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
  CreateSettlementBatchSchema,
  ProcessSettlementBatchSchema,
  type CreateSettlementBatchDto,
  type ProcessSettlementBatchDto,
} from '@philpzo/contracts';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AuthGuard } from '../identity/guards/auth.guard';
import { RealmGuard } from '../identity/guards/realm.guard';
import { PolicyGuard } from '../identity/guards/policy.guard';
import { SettlementService } from './settlement.service';
import type { RequestWithPrincipal } from '../identity/identity.types';

function extractMeta(req: any) {
  return {
    correlationId: req.correlationId,
    ipAddress: req.ip,
    userAgent: req.header('user-agent'),
  };
}

@ApiTags('Settlements')
@ApiBearerAuth()
@Controller('settlements')
@UseGuards(AuthGuard, RealmGuard, PolicyGuard)
export class SettlementController {
  constructor(@Inject(SettlementService) private readonly settlementService: any) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions('admin:settlement:manage')
  @ApiOperation({ summary: 'Create a settlement batch (Admin/Operations)' })
  createBatch(
    @Body(new ZodValidationPipe(CreateSettlementBatchSchema)) dto: any,
    @Req() req: any,
  ) {
    return this.settlementService.createSettlementBatch(req.principal!, dto, extractMeta(req));
  }

  @Post(':id/process')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('admin:settlement:manage')
  @ApiOperation({ summary: 'Process/Complete/Reverse a settlement batch (Admin/Operations)' })
  processBatch(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(ProcessSettlementBatchSchema)) dto: any,
    @Req() req: any,
  ) {
    return this.settlementService.processSettlementBatch(req.principal!, { ...dto, batchId: id }, extractMeta(req));
  }

  @Get()
  @RequirePermissions('admin:settlement:read')
  @ApiOperation({ summary: 'List settlement batches (Admin/Operations)' })
  listBatches(@Query('vendorId') vendorId?: string, @Query('status') status?: string) {
    return this.settlementService.listSettlementBatches(vendorId, status);
  }

  @Get(':id')
  @RequirePermissions('admin:settlement:read')
  @ApiOperation({ summary: 'Get settlement batch details (Admin/Operations)' })
  getBatch(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.settlementService.getSettlementBatch(id);
  }
}