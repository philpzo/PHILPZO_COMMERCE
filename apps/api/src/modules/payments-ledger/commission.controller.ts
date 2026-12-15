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
  CreateCommissionRuleSchema,
  type CreateCommissionRuleDto,
} from '@philpzo/contracts';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AuthGuard } from '../identity/guards/auth.guard';
import { RealmGuard } from '../identity/guards/realm.guard';
import { PolicyGuard } from '../identity/guards/policy.guard';
import { CommissionService } from './commission.service';
import type { RequestWithPrincipal } from '../identity/identity.types';

function extractMeta(req: any) {
  return {
    correlationId: req.correlationId,
    ipAddress: req.ip,
    userAgent: req.header('user-agent'),
  };
}

@ApiTags('Commissions')
@ApiBearerAuth()
@Controller('commissions')
@UseGuards(AuthGuard, RealmGuard, PolicyGuard)
export class CommissionController {
  constructor(@Inject(CommissionService) private readonly commissionService: any) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions('admin:commission:manage')
  @ApiOperation({ summary: 'Create a commission rule (Admin only)' })
  createRule(
    @Body(new ZodValidationPipe(CreateCommissionRuleSchema)) dto: any,
    @Req() req: any,
  ) {
    return this.commissionService.createCommissionRule(req.principal!, dto, extractMeta(req));
  }

  @Get()
  @RequirePermissions('admin:commission:read')
  @ApiOperation({ summary: 'List commission rules (Admin only)' })
  listRules(@Query('activeOnly') activeOnly?: string) {
    return this.commissionService.listCommissionRules(activeOnly !== 'false');
  }

  @Get(':id')
  @RequirePermissions('admin:commission:read')
  @ApiOperation({ summary: 'Get commission rule details (Admin only)' })
  getRule(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.commissionService.getCommissionRule(id);
  }
}