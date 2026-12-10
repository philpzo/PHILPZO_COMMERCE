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
  CreateVendorOfferSchema,
  UpdateVendorOfferSchema,
  type CreateVendorOfferDto,
  type UpdateVendorOfferDto,
} from '@philpzo/contracts';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AuthGuard } from '../identity/guards/auth.guard';
import { Realms, RequirePermissions } from '../identity/guards/decorators';
import { PolicyGuard } from '../identity/guards/policy.guard';
import { RateLimitGuard } from '../identity/guards/rate-limit.guard';
import { RealmGuard } from '../identity/guards/realm.guard';
import type { RequestWithPrincipal } from '../identity/identity.types';
import { VendorOffersService } from './vendor-offers.service';
import type { VendorRequestMeta } from './vendor-state';

function extractMeta(req: RequestWithPrincipal): VendorRequestMeta {
  return {
    correlationId: req.correlationId,
    ipAddress: req.ip,
    userAgent: req.header('user-agent'),
  };
}

@ApiTags('Vendor Offers')
@ApiBearerAuth()
@Controller('vendor/offers')
@UseGuards(AuthGuard, RealmGuard, PolicyGuard)
@Realms('vendor')
export class VendorOffersController {
  constructor(@Inject(VendorOffersService) private readonly offersService: VendorOffersService) {}

  @Get()
  @RequirePermissions('vendor:offer:read')
  @ApiOperation({ summary: 'List vendor tenant offers (scoped)' })
  listOffers(@Req() req: RequestWithPrincipal, @Query('status') status?: string) {
    return this.offersService.listMyOffers(req.principal!, status);
  }

  @Get(':offerId')
  @RequirePermissions('vendor:offer:read')
  @ApiOperation({ summary: 'Get vendor offer detail & moderation history' })
  getOffer(
    @Param('offerId', new ParseUUIDPipe()) offerId: string,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.offersService.getMyOffer(req.principal!, offerId);
  }

  @Post()
  @UseGuards(RateLimitGuard)
  @RequirePermissions('vendor:offer:write')
  @ApiOperation({ summary: 'Create a vendor offer against an approved master product variant' })
  createOffer(
    @Body(new ZodValidationPipe(CreateVendorOfferSchema)) body: CreateVendorOfferDto,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.offersService.createOffer(req.principal!, body, extractMeta(req));
  }

  @Patch(':offerId')
  @RequirePermissions('vendor:offer:write')
  @ApiOperation({
    summary: 'Update vendor offer (commercial edits on approved offers trigger re-review)',
  })
  updateOffer(
    @Param('offerId', new ParseUUIDPipe()) offerId: string,
    @Body(new ZodValidationPipe(UpdateVendorOfferSchema)) body: UpdateVendorOfferDto,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.offersService.updateOffer(req.principal!, offerId, body, extractMeta(req));
  }

  @Post(':offerId/submit')
  @HttpCode(HttpStatus.OK)
  @UseGuards(RateLimitGuard)
  @RequirePermissions('vendor:offer:write')
  @ApiOperation({ summary: 'Submit draft/rejected/needs-changes vendor offer for moderation' })
  submitOffer(
    @Param('offerId', new ParseUUIDPipe()) offerId: string,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.offersService.submitOfferForModeration(req.principal!, offerId, extractMeta(req));
  }
}
