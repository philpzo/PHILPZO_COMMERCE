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
  GenerateLabelSchema,
  BulkGenerateLabelsSchema,
  VoidLabelSchema,
  GetLabelsSchema,
  type GenerateLabelDto,
  type BulkGenerateLabelsDto,
  type VoidLabelDto,
  type GetLabelsDto,
} from '@philpzo/contracts';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AuthGuard } from '../identity/guards/auth.guard';
import { RealmGuard } from '../identity/guards/realm.guard';
import { PolicyGuard } from '../identity/guards/policy.guard';
import { ShippingLabelService } from './shipping-label.service';

function extractMeta(req: any) {
  return {
    correlationId: req.correlationId,
    ipAddress: req.ip,
    userAgent: req.header('user-agent'),
  };
}

@ApiTags('Shipping - Labels')
@ApiBearerAuth()
@Controller('shipping/labels')
@UseGuards(AuthGuard, RealmGuard, PolicyGuard)
export class ShippingLabelController {
  constructor(@Inject(ShippingLabelService) private readonly labelService: any) {}

  @Get()
  @RequirePermissions('operations:label:read')
  @ApiOperation({ summary: 'List shipping labels' })
  getLabels(
    @Query(new ZodValidationPipe(GetLabelsSchema)) query: GetLabelsDto,
  ) {
    return this.labelService.getLabels(query);
  }

  @Get(':id')
  @RequirePermissions('operations:label:read')
  @ApiOperation({ summary: 'Get label details' })
  getLabel(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.labelService.getLabel(id);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions('operations:label:write')
  @ApiOperation({ summary: 'Generate shipping label (Operations)' })
  generateLabel(
    @Body(new ZodValidationPipe(GenerateLabelSchema)) dto: GenerateLabelDto,
    @Req() req: any,
  ) {
    return this.labelService.generateLabel(req.principal!, dto, extractMeta(req));
  }

  @Post('bulk')
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions('operations:label:write')
  @ApiOperation({ summary: 'Bulk generate shipping labels (Operations)' })
  bulkGenerateLabels(
    @Body(new ZodValidationPipe(BulkGenerateLabelsSchema)) dto: BulkGenerateLabelsDto,
    @Req() req: any,
  ) {
    return this.labelService.bulkGenerateLabels(req.principal!, dto, extractMeta(req));
  }

  @Patch(':id/void')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('operations:label:write')
  @ApiOperation({ summary: 'Void shipping label (Operations)' })
  voidLabel(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(VoidLabelSchema)) dto: VoidLabelDto,
    @Req() req: any,
  ) {
    return this.labelService.voidLabel(req.principal!, id, dto, extractMeta(req));
  }

  @Post(':id/print')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('operations:label:write')
  @ApiOperation({ summary: 'Record label print (Operations)' })
  recordPrint(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.labelService.recordPrint(id);
  }
}