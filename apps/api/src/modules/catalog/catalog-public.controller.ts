import { Controller, Get, Inject, Param, ParseUUIDPipe, Query, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { PublicCatalogQuerySchema, type PublicCatalogQueryDto } from '@philpzo/contracts';
import type { Response } from 'express';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { CatalogService } from './catalog.service';

@ApiTags('Public Catalog')
@Controller()
export class CatalogPublicController {
  constructor(@Inject(CatalogService) private readonly catalogService: CatalogService) {}

  @Get('categories')
  @ApiOperation({ summary: 'List active, non-regulated hierarchical catalog categories' })
  listCategories() {
    return this.catalogService.listPublicCategories();
  }

  @Get('categories/:slug')
  @ApiOperation({ summary: 'Get active, non-regulated category details and attribute schema' })
  getCategory(@Param('slug') slug: string) {
    return this.catalogService.getPublicCategoryBySlug(slug);
  }

  @Get('brands')
  @ApiOperation({ summary: 'List active catalog brands (with DEMO disclaimer where applicable)' })
  listBrands() {
    return this.catalogService.listPublicBrands();
  }

  @Get('products')
  @ApiOperation({ summary: 'Browse, filter, search, and paginate approved public products' })
  listProducts(
    @Query(new ZodValidationPipe(PublicCatalogQuerySchema)) query: PublicCatalogQueryDto,
  ) {
    return this.catalogService.listPublicProducts(query);
  }

  @Get('products/:slug')
  @ApiOperation({ summary: 'Get approved public product detail, variants, and approved media' })
  getProduct(@Param('slug') slug: string) {
    return this.catalogService.getPublicProductBySlug(slug);
  }

  @Get('catalog/media/:assetId/content')
  @ApiOperation({
    summary: 'Stream approved public catalog media safely from private object store',
  })
  async getPublicMedia(
    @Param('assetId', new ParseUUIDPipe()) assetId: string,
    @Res() res: Response,
  ) {
    const media = await this.catalogService.getPublicMediaContent(assetId);
    res.setHeader('Content-Type', media.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.send(media.buffer);
  }
}
