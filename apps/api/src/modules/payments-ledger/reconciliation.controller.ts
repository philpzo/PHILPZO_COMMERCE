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
  CreateReconciliationJobSchema,
  type CreateReconciliationJobDto,
} from '@philpzo/contracts';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AuthGuard } from '../identity/guards/auth.guard';
import { RealmGuard } from '../identity/guards/realm.guard';
import { PolicyGuard } from '../identity/guards/policy.guard';
import { ReconciliationService } from './reconciliation.service';
import type { RequestWithPrincipal } from '../identity/identity.types';

function extractMeta(req: any) {
  return {
    correlationId: req.correlationId,
    ipAddress: req.ip,
    userAgent: req.header('user-agent'),
  };
}

@ApiTags('Reconciliation')
@ApiBearerAuth()
@Controller('reconciliation')
@UseGuards(AuthGuard, RealmGuard, PolicyGuard)
export class ReconciliationController {
  constructor(@Inject(ReconciliationService) private readonly reconciliationService: any) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions('admin:reconciliation:manage')
  @ApiOperation({ summary: 'Create a reconciliation job (Admin/Operations)' })
  createJob(
    @Body(new ZodValidationPipe(CreateReconciliationJobSchema)) dto: any,
    @Req() req: any,
  ) {
    return this.reconciliationService.createReconciliationJob(req.principal!, dto, extractMeta(req));
  }

  @Post(':id/run')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('admin:reconciliation:manage')
  @ApiOperation({ summary: 'Run a reconciliation job (Admin/Operations)' })
  runJob(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: any,
  ) {
    return this.reconciliationService.runReconciliationJob(id);
  }

  @Get()
  @RequirePermissions('admin:reconciliation:read')
  @ApiOperation({ summary: 'List reconciliation jobs (Admin/Operations)' })
  listJobs(@Query('status') status?: string) {
    return this.reconciliationService.listReconciliationJobs(status);
  }

  @Get(':id')
  @RequirePermissions('admin:reconciliation:read')
  @ApiOperation({ summary: 'Get reconciliation job details (Admin/Operations)' })
  getJob(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.reconciliationService.getReconciliationJob(id);
  }
}