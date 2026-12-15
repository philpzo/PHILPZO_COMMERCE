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
  CreateTaxRuleSchema,
  type CreateTaxRuleDto,
} from '@philpzo/contracts';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AuthGuard } from '../identity/guards/auth.guard';
import { RealmGuard } from '../identity/guards/realm.guard';
import { PolicyGuard } from '../identity/guards/policy.guard';
import { TaxService } from './tax.service';
import type { RequestWithPrincipal } from '../identity/identity.types';

function extractMeta(req: any) {
  return {
    correlationId: req.correlationId,
    ipAddress: req.ip,
    userAgent: req.header('user-agent'),
  };
}

@ApiTags('Tax')
@ApiBearerAuth()
@Controller('tax')
@UseGuards(AuthGuard, RealmGuard, PolicyGuard)
export class TaxController {
  constructor(@Inject(TaxService) private readonly taxService: any) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions('admin:tax:manage')
  @ApiOperation({ summary: 'Create a tax rule (Admin only)' })
  createRule(
    @Body(new ZodValidationPipe(CreateTaxRuleSchema)) dto: any,
    @Req() req: any,
  ) {
    return this.taxService.createTaxRule(req.principal!, dto, extractMeta(req));
  }

  @Get()
  @RequirePermissions('admin:tax:read')
  @ApiOperation({ summary: 'List tax rules (Admin only)' })
  listRules(@Query('activeOnly') activeOnly?: string) {
    return this.taxService.listTaxRules(activeOnly !== 'false');
  }

  @Get(':id')
  @RequirePermissions('admin:tax:read')
  @ApiOperation({ summary: 'Get tax rule details (Admin only)' })
  getRule(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.taxService.getTaxRule(id);
  }
}