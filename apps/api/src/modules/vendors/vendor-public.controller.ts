import { Controller, Get, Inject, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { VendorOffersService } from './vendor-offers.service';

@ApiTags('Public Offer Comparison')
@Controller()
export class VendorPublicController {
  constructor(@Inject(VendorOffersService) private readonly offersService: VendorOffersService) {}

  @Get('variants/:variantId/offers')
  @ApiOperation({
    summary:
      'List eligible approved vendor offers for a master product variant with deterministic ranking explanation',
  })
  listVariantOffers(@Param('variantId', new ParseUUIDPipe()) variantId: string) {
    return this.offersService.listPublicVariantOffers(variantId);
  }
}
