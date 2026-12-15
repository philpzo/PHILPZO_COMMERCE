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
  CreateRateCardSchema,
  UpdateRateCardSchema,
  CalculateRateSchema,
  type CreateRateCardDto,
  type UpdateRateCardDto,
  type CalculateRateDto,
} from '@philpzo/contracts';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AuthGuard } from '../identity/guards/auth.guard';
import { RealmGuard } from '../identity/guards/realm.guard';
import { PolicyGuard } from '../identity/guards/policy.guard';
import { RateCardService } from './rate-card.service';

function extractMeta(req: any) {
  return {
    correlationId: req.correlationId,
    ipAddress: req.ip,
    userAgent: req.header('user-agent'),
  };
}

@ApiTags('Shipping - Rate Cards')
@ApiBearerAuth()
@Controller('shipping/rate-cards')
@UseGuards(AuthGuard, RealmGuard, PolicyGuard)
export class RateCardController {
  constructor(@Inject(RateCardService) private readonly rateCardService: any) {}

  @Get()
  @RequirePermissions('admin:rate_card:read')
  @ApiOperation({ summary: 'List rate cards' })
  getRateCards(
    @Query('courierAccountId') courierAccountId?: string,
    @Query('isActive') isActive?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Req() req: any,
  ) {
    return this.rateCardService.getRateCards(req.principal!, {
      courierAccountId,
      isActive: isActive !== undefined ? isActive === 'true' : undefined,
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 20,
    });
  }

  @Get(':id')
  @RequirePermissions('admin:rate_card:read')
  @ApiOperation({ summary: 'Get rate card details' })
  getRateCard(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.rateCardService.getRateCard(id);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions('admin:rate_card:write')
  @ApiOperation({ summary: 'Create rate card (Admin)' })
  createRateCard(
    @Body(new ZodValidationPipe(CreateRateCardSchema)) dto: CreateRateCardDto,
    @Req() req: any,
  ) {
    return this.rateCardService.createRateCard(req.principal!, dto, extractMeta(req));
  }

  @Patch(':id')
  @RequirePermissions('admin:rate_card:write')
  @ApiOperation({ summary: 'Update rate card (Admin)' })
  updateRateCard(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(UpdateRateCardSchema)) dto: UpdateRateCardDto,
    @Req() req: any,
  ) {
    return this.rateCardService.updateRateCard(req.principal!, id, dto, extractMeta(req));
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('admin:rate_card:write')
  @ApiOperation({ summary: 'Delete rate card (Admin)' })
  deleteRateCard(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: any,
  ) {
    return this.rateCardService.deleteRateCard(req.principal!, id, extractMeta(req));
  }

  @Post('calculate')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('operations:shipping:read')
  @ApiOperation({ summary: 'Calculate shipping rate' })
  calculateRate(
    @Body(new ZodValidationPipe(CalculateRateSchema)) dto: CalculateRateDto,
    @Req() req: any,
  ) {
    return this.rateCardService.calculateRate(req.principal!, dto);
  }
}