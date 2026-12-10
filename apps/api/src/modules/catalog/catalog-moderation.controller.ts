import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  ModerationDecisionRequestSchema,
  type ModerationDecisionRequestDto,
} from '@philpzo/contracts';
import type { Response } from 'express';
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

@ApiTags('Admin Catalog Moderation')
@ApiBearerAuth()
@Controller('admin/catalog')
@UseGuards(AuthGuard, RealmGuard, MfaGuard, PolicyGuard)
@Realms('admin')
@RequireMfa()
@RequirePermissions('admin:catalog:moderate')
export class CatalogModerationController {
  constructor(@Inject(CatalogService) private readonly catalogService: CatalogService) {}

  @Get('review-queue')
  @ApiOperation({ summary: 'List catalog items pending moderation review (MFA enforced)' })
  getReviewQueue(@Query('status') status?: string) {
    return this.catalogService.listModerationQueue(status);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get full product, variants, media, validation & moderation history' })
  getDetail(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.catalogService.getAdminProductReviewDetail(id);
  }

  @Post(':id/decision')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Approve, reject, request changes, or archive a catalog product' })
  decide(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(ModerationDecisionRequestSchema))
    body: ModerationDecisionRequestDto,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.catalogService.moderateProduct(req.principal!, id, body, extractMeta(req));
  }

  @Get('media/:assetId/content')
  @ApiOperation({ summary: 'Preview uploaded (including unapproved) media for moderation review' })
  async getAdminMedia(
    @Param('assetId', new ParseUUIDPipe()) assetId: string,
    @Res() res: Response,
  ) {
    const media = await this.catalogService.getAdminMediaContent(assetId);
    res.setHeader('Content-Type', media.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(media.buffer);
  }

  @Post('search/rebuild')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Rebuild search index strictly from approved public products' })
  rebuildSearch(@Req() req: RequestWithPrincipal) {
    return this.catalogService.rebuildPublicSearchIndex(req.principal!, extractMeta(req));
  }
}
