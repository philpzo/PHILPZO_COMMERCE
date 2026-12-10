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
  AdminKycDocumentDecisionSchema,
  AdminOfferModerationDecisionSchema,
  AdminVendorApplicationDecisionSchema,
  AdminVendorLifecycleActionSchema,
  type AdminKycDocumentDecisionDto,
  type AdminOfferModerationDecisionDto,
  type AdminVendorApplicationDecisionDto,
  type AdminVendorLifecycleActionDto,
} from '@philpzo/contracts';
import type { Response } from 'express';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AuthGuard } from '../identity/guards/auth.guard';
import { Realms, RequireMfa, RequirePermissions } from '../identity/guards/decorators';
import { MfaGuard } from '../identity/guards/mfa.guard';
import { PolicyGuard } from '../identity/guards/policy.guard';
import { RealmGuard } from '../identity/guards/realm.guard';
import type { RequestWithPrincipal } from '../identity/identity.types';
import { VendorOffersService } from './vendor-offers.service';
import { VendorOnboardingService } from './vendor-onboarding.service';
import type { VendorRequestMeta } from './vendor-state';

function extractMeta(req: RequestWithPrincipal): VendorRequestMeta {
  return {
    correlationId: req.correlationId,
    ipAddress: req.ip,
    userAgent: req.header('user-agent'),
  };
}

@ApiTags('Admin Vendor KYC & Offer Moderation')
@ApiBearerAuth()
@Controller('admin/vendors')
@UseGuards(AuthGuard, RealmGuard, MfaGuard, PolicyGuard)
@Realms('admin')
@RequireMfa()
@RequirePermissions('admin:vendor:moderate')
export class AdminVendorsController {
  constructor(
    @Inject(VendorOnboardingService) private readonly onboardingService: VendorOnboardingService,
    @Inject(VendorOffersService) private readonly offersService: VendorOffersService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List vendor profiles for lifecycle administration (Admin + MFA)' })
  listVendors(@Query('status') status?: string) {
    return this.onboardingService.listAdminVendors(status);
  }

  @Get('applications')
  @ApiOperation({ summary: 'List vendor onboarding applications queue (Admin + MFA)' })
  listApplications(@Query('status') status?: string) {
    return this.onboardingService.listAdminApplications(status);
  }

  @Get('applications/:id')
  @ApiOperation({ summary: 'Get vendor application detail, private KYC metadata & history' })
  getApplicationDetail(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.onboardingService.getAdminApplicationDetail(id);
  }

  @Post('applications/:id/decision')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Move to UNDER_REVIEW, APPROVE, REJECT, or REQUEST_CHANGES on vendor application',
  })
  decideApplication(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(AdminVendorApplicationDecisionSchema))
    body: AdminVendorApplicationDecisionDto,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.onboardingService.decideVendorApplication(
      req.principal!,
      id,
      body,
      extractMeta(req),
    );
  }

  @Post('kyc/:documentId/decision')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Record internal KYC document review decision' })
  decideKycDocument(
    @Param('documentId', new ParseUUIDPipe()) documentId: string,
    @Body(new ZodValidationPipe(AdminKycDocumentDecisionSchema))
    body: AdminKycDocumentDecisionDto,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.onboardingService.decideKycDocument(
      req.principal!,
      documentId,
      body,
      extractMeta(req),
    );
  }

  @Get('kyc/:documentId/content')
  @ApiOperation({ summary: 'Stream private KYC document for MFA-verified admin review' })
  async getKycContent(
    @Param('documentId', new ParseUUIDPipe()) documentId: string,
    @Res() res: Response,
  ) {
    const doc = await this.onboardingService.getAdminKycContent(documentId);
    res.setHeader('Content-Type', doc.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(doc.buffer);
  }

  @Get('offers/review-queue')
  @ApiOperation({ summary: 'List vendor offers queue for moderation (Admin + MFA)' })
  listOfferQueue(@Query('status') status?: string) {
    return this.offersService.listAdminOfferQueue(status);
  }

  @Get('offers/:offerId')
  @ApiOperation({ summary: 'Get vendor offer detail & moderation history' })
  getOfferDetail(@Param('offerId', new ParseUUIDPipe()) offerId: string) {
    return this.offersService.getAdminOfferDetail(offerId);
  }

  @Post('offers/:offerId/decision')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Approve, reject, or request changes on a vendor offer' })
  decideOffer(
    @Param('offerId', new ParseUUIDPipe()) offerId: string,
    @Body(new ZodValidationPipe(AdminOfferModerationDecisionSchema))
    body: AdminOfferModerationDecisionDto,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.offersService.moderateOffer(req.principal!, offerId, body, extractMeta(req));
  }

  @Post(':vendorId/suspend')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Suspend an approved vendor with mandatory reason and audit' })
  suspendVendor(
    @Param('vendorId', new ParseUUIDPipe()) vendorId: string,
    @Body(new ZodValidationPipe(AdminVendorLifecycleActionSchema))
    body: AdminVendorLifecycleActionDto,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.onboardingService.suspendVendor(req.principal!, vendorId, body, extractMeta(req));
  }

  @Post(':vendorId/reactivate')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reactivate a suspended vendor with approved KYC' })
  reactivateVendor(
    @Param('vendorId', new ParseUUIDPipe()) vendorId: string,
    @Body(new ZodValidationPipe(AdminVendorLifecycleActionSchema))
    body: AdminVendorLifecycleActionDto,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.onboardingService.reactivateVendor(
      req.principal!,
      vendorId,
      body,
      extractMeta(req),
    );
  }
}
