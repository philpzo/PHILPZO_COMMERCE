import {
  Body,
  Controller,
  Delete,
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
  CreateShippingRuleSchema,
  UpdateShippingRuleSchema,
  EvaluateShippingRuleSchema,
  type CreateShippingRuleDto,
  type UpdateShippingRuleDto,
  type EvaluateShippingRuleDto,
} from '@philpzo/contracts';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AuthGuard } from '../identity/guards/auth.guard';
import { RealmGuard } from '../identity/guards/realm.guard';
import { PolicyGuard } from '../identity/guards/policy.guard';
import { ShippingRuleService } from './shipping-rule.service';

function extractMeta(req: any) {
  return {
    correlationId: req.correlationId,
    ipAddress: req.ip,
    userAgent: req.header('user-agent'),
  };
}

@ApiTags('Shipping - Rules')
@ApiBearerAuth()
@Controller('shipping/rules')
@UseGuards(AuthGuard, RealmGuard, PolicyGuard)
export class ShippingRuleController {
  constructor(@Inject(ShippingRuleService) private readonly shippingRuleService: any) {}

  @Get()
  @RequirePermissions('admin:shipping_rule:read')
  @ApiOperation({ summary: 'List shipping rules' })
  getShippingRules(
    @Query('vendorId') vendorId?: string,
    @Query('ruleType') ruleType?: string,
    @Query('isActive') isActive?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Req() req: any,
  ) {
    return this.shippingRuleService.getShippingRules(req.principal!, {
      vendorId,
      ruleType,
      isActive: isActive !== undefined ? isActive === 'true' : undefined,
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 20,
    });
  }

  @Get(':id')
  @RequirePermissions('admin:shipping_rule:read')
  @ApiOperation({ summary: 'Get shipping rule details' })
  getShippingRule(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.shippingRuleService.getShippingRule(id);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions('admin:shipping_rule:write')
  @ApiOperation({ summary: 'Create shipping rule (Admin)' })
  createShippingRule(
    @Body(new ZodValidationPipe(CreateShippingRuleSchema)) dto: CreateShippingRuleDto,
    @Req() req: any,
  ) {
    return this.shippingRuleService.createShippingRule(req.principal!, dto, extractMeta(req));
  }

  @Patch(':id')
  @RequirePermissions('admin:shipping_rule:write')
  @ApiOperation({ summary: 'Update shipping rule (Admin)' })
  updateShippingRule(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(UpdateShippingRuleSchema)) dto: UpdateShippingRuleDto,
    @Req() req: any,
  ) {
    return this.shippingRuleService.updateShippingRule(req.principal!, id, dto, extractMeta(req));
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('admin:shipping_rule:write')
  @ApiOperation({ summary: 'Delete shipping rule (Admin)' })
  deleteShippingRule(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: any,
  ) {
    return this.shippingRuleService.deleteShippingRule(req.principal!, id, extractMeta(req));
  }

  @Post('evaluate')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('operations:shipping:read')
  @ApiOperation({ summary: 'Evaluate shipping rule for a shipment' })
  evaluateShippingRule(
    @Body(new ZodValidationPipe(EvaluateShippingRuleSchema)) dto: EvaluateShippingRuleDto,
    @Req() req: any,
  ) {
    return this.shippingRuleService.evaluateShippingRule(req.principal!, dto);
  }
}