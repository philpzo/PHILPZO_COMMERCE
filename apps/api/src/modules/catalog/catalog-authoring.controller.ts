import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CreateBrandSchema,
  CreateCategorySchema,
  CreateProductSchema,
  PresignMediaUploadSchema,
  UpdateProductSchema,
  type CreateBrandDto,
  type CreateCategoryDto,
  type CreateProductDto,
  type PresignMediaUploadDto,
  type UpdateProductDto,
} from '@philpzo/contracts';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AuthGuard } from '../identity/guards/auth.guard';
import { Realms, RequireMfa, RequirePermissions } from '../identity/guards/decorators';
import { MfaGuard } from '../identity/guards/mfa.guard';
import { PolicyGuard } from '../identity/guards/policy.guard';
import { RealmGuard } from '../identity/guards/realm.guard';
import type { RequestWithPrincipal } from '../identity/identity.types';
import { CatalogService, type CatalogRequestMeta } from './catalog.service';

function extractMeta(req: RequestWithPrincipal): CatalogRequestMeta {
  return {
    correlationId: req.correlationId,
    ipAddress: req.ip,
    userAgent: req.header('user-agent'),
  };
}

@ApiTags('Catalog Authoring & Media')
@ApiBearerAuth()
@Controller('catalog')
@UseGuards(AuthGuard, RealmGuard, MfaGuard, PolicyGuard)
export class CatalogAuthoringController {
  constructor(@Inject(CatalogService) private readonly catalogService: CatalogService) {}

  @Post('categories')
  @Realms('admin')
  @RequireMfa()
  @RequirePermissions('admin:catalog:moderate')
  @ApiOperation({ summary: 'Create a configurable catalog category (Admin + MFA)' })
  createCategory(
    @Body(new ZodValidationPipe(CreateCategorySchema)) body: CreateCategoryDto,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.catalogService.createCategory(req.principal!, body, extractMeta(req));
  }

  @Post('brands')
  @Realms('admin')
  @RequireMfa()
  @RequirePermissions('admin:catalog:moderate')
  @ApiOperation({ summary: 'Create a catalog brand (Admin + MFA)' })
  createBrand(
    @Body(new ZodValidationPipe(CreateBrandSchema)) body: CreateBrandDto,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.catalogService.createBrand(req.principal!, body, extractMeta(req));
  }

  @Post('products')
  @Realms('vendor', 'admin')
  @RequirePermissions('catalog:product:write')
  @ApiOperation({ summary: 'Create a master product + variants in DRAFT state' })
  createProduct(
    @Body(new ZodValidationPipe(CreateProductSchema)) body: CreateProductDto,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.catalogService.createProduct(req.principal!, body, extractMeta(req));
  }

  @Patch('products/:id')
  @Realms('vendor', 'admin')
  @RequirePermissions('catalog:product:write')
  @ApiOperation({ summary: 'Update a product (post-approval edits trigger re-review)' })
  updateProduct(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(UpdateProductSchema)) body: UpdateProductDto,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.catalogService.updateProduct(req.principal!, id, body, extractMeta(req));
  }

  @Post('products/:id/submit')
  @HttpCode(HttpStatus.OK)
  @Realms('vendor', 'admin')
  @RequirePermissions('catalog:product:write')
  @ApiOperation({ summary: 'Submit DRAFT or REJECTED product for moderation review' })
  submitProduct(@Param('id', new ParseUUIDPipe()) id: string, @Req() req: RequestWithPrincipal) {
    return this.catalogService.submitProductForModeration(req.principal!, id, extractMeta(req));
  }

  @Post('media/presign')
  @Realms('vendor', 'admin')
  @RequirePermissions('catalog:media:upload')
  @ApiOperation({ summary: 'Authorize and presign private S3 media upload with provenance' })
  presignMedia(
    @Body(new ZodValidationPipe(PresignMediaUploadSchema)) body: PresignMediaUploadDto,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.catalogService.presignMediaUpload(req.principal!, body, extractMeta(req));
  }

  @Put('media/:assetId/upload')
  @Realms('vendor', 'admin')
  @RequirePermissions('catalog:media:upload')
  @ApiOperation({ summary: 'Upload image binary via API with magic-byte & size validation' })
  async uploadMediaBinary(
    @Param('assetId', new ParseUUIDPipe()) assetId: string,
    @Req() req: RequestWithPrincipal,
  ) {
    const raw = req.body;
    let buf: Buffer;
    if (Buffer.isBuffer(raw)) {
      buf = raw;
    } else if (
      typeof raw === 'object' &&
      raw !== null &&
      typeof (raw as { base64?: string }).base64 === 'string'
    ) {
      buf = Buffer.from((raw as { base64: string }).base64, 'base64');
    } else {
      throw new BadRequestException({
        code: 'INVALID_UPLOAD_BODY',
        message: 'Expected binary image or { base64 } payload',
      });
    }
    return this.catalogService.uploadMediaBinary(req.principal!, assetId, buf, extractMeta(req));
  }

  @Post('media/:assetId/complete')
  @HttpCode(HttpStatus.OK)
  @Realms('vendor', 'admin')
  @RequirePermissions('catalog:media:upload')
  @ApiOperation({ summary: 'Verify presigned S3 upload magic bytes and checksum' })
  completeMediaUpload(
    @Param('assetId', new ParseUUIDPipe()) assetId: string,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.catalogService.completePresignedMediaUpload(
      req.principal!,
      assetId,
      extractMeta(req),
    );
  }
}
