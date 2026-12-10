import {
  BadRequestException,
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
  Put,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CreateVendorApplicationSchema,
  PresignKycDocumentSchema,
  UpdateVendorApplicationSchema,
  UpdateVendorProfileSchema,
  type CreateVendorApplicationDto,
  type PresignKycDocumentDto,
  type UpdateVendorApplicationDto,
  type UpdateVendorProfileDto,
} from '@philpzo/contracts';
import type { Response } from 'express';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AuthGuard } from '../identity/guards/auth.guard';
import { Realms, RequirePermissions } from '../identity/guards/decorators';
import { PolicyGuard } from '../identity/guards/policy.guard';
import { RateLimitGuard } from '../identity/guards/rate-limit.guard';
import { RealmGuard } from '../identity/guards/realm.guard';
import type { RequestWithPrincipal } from '../identity/identity.types';
import { VendorOnboardingService } from './vendor-onboarding.service';
import type { VendorRequestMeta } from './vendor-state';

function extractMeta(req: RequestWithPrincipal): VendorRequestMeta {
  return {
    correlationId: req.correlationId,
    ipAddress: req.ip,
    userAgent: req.header('user-agent'),
  };
}

@ApiTags('Vendor Applications & KYC')
@ApiBearerAuth()
@Controller('vendor')
@UseGuards(AuthGuard, RealmGuard, PolicyGuard)
@Realms('vendor')
export class VendorApplicationsController {
  constructor(
    @Inject(VendorOnboardingService) private readonly onboardingService: VendorOnboardingService,
  ) {}

  @Get('dashboard')
  @RequirePermissions('vendor:profile:read')
  @ApiOperation({ summary: 'Get authenticated vendor tenant dashboard summary' })
  getDashboard(@Req() req: RequestWithPrincipal) {
    return this.onboardingService.getMyVendorDashboard(req.principal!);
  }

  @Get('profile')
  @RequirePermissions('vendor:profile:read')
  @ApiOperation({ summary: 'Get own scoped vendor profile' })
  getProfile(@Req() req: RequestWithPrincipal) {
    return this.onboardingService.getMyVendorProfile(req.principal!);
  }

  @Patch('profile')
  @RequirePermissions('vendor:profile:write')
  @ApiOperation({ summary: 'Update permitted vendor store profile fields' })
  updateProfile(
    @Body(new ZodValidationPipe(UpdateVendorProfileSchema)) body: UpdateVendorProfileDto,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.onboardingService.updateMyVendorProfile(req.principal!, body, extractMeta(req));
  }

  @Get('applications/me')
  @RequirePermissions('vendor:profile:read')
  @ApiOperation({ summary: 'Retrieve own vendor application, KYC metadata, and history' })
  getMyApplication(@Req() req: RequestWithPrincipal) {
    return this.onboardingService.getMyApplication(req.principal!);
  }

  @Post('applications')
  @UseGuards(RateLimitGuard)
  @RequirePermissions('vendor:application:write')
  @ApiOperation({ summary: 'Create a draft vendor onboarding application' })
  createApplication(
    @Body(new ZodValidationPipe(CreateVendorApplicationSchema)) body: CreateVendorApplicationDto,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.onboardingService.createDraftApplication(req.principal!, body, extractMeta(req));
  }

  @Patch('applications/:applicationId')
  @RequirePermissions('vendor:application:write')
  @ApiOperation({ summary: 'Update draft or requested-changes vendor application' })
  updateApplication(
    @Param('applicationId', new ParseUUIDPipe()) applicationId: string,
    @Body(new ZodValidationPipe(UpdateVendorApplicationSchema)) body: UpdateVendorApplicationDto,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.onboardingService.updateApplication(
      req.principal!,
      applicationId,
      body,
      extractMeta(req),
    );
  }

  @Post('applications/:applicationId/submit')
  @HttpCode(HttpStatus.OK)
  @UseGuards(RateLimitGuard)
  @RequirePermissions('vendor:application:write')
  @ApiOperation({ summary: 'Submit or resubmit vendor application with private KYC documents' })
  submitApplication(
    @Param('applicationId', new ParseUUIDPipe()) applicationId: string,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.onboardingService.submitApplication(
      req.principal!,
      applicationId,
      extractMeta(req),
    );
  }

  @Post('applications/:applicationId/kyc/presign')
  @UseGuards(RateLimitGuard)
  @RequirePermissions('vendor:application:write')
  @ApiOperation({ summary: 'Presign private S3 upload for a KYC document' })
  presignKycDocument(
    @Param('applicationId', new ParseUUIDPipe()) applicationId: string,
    @Body(new ZodValidationPipe(PresignKycDocumentSchema)) body: PresignKycDocumentDto,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.onboardingService.presignKycDocument(
      req.principal!,
      applicationId,
      body,
      extractMeta(req),
    );
  }

  @Put('applications/kyc/:documentId/upload')
  @UseGuards(RateLimitGuard)
  @RequirePermissions('vendor:application:write')
  @ApiOperation({ summary: 'Direct API binary KYC upload with magic-byte & size checks' })
  uploadKycBinary(
    @Param('documentId', new ParseUUIDPipe()) documentId: string,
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
        message: 'Expected image/PDF binary or { base64 } payload',
      });
    }

    return this.onboardingService.uploadKycDocumentBinary(
      req.principal!,
      documentId,
      buf,
      extractMeta(req),
    );
  }

  @Post('applications/kyc/:documentId/complete')
  @HttpCode(HttpStatus.OK)
  @UseGuards(RateLimitGuard)
  @RequirePermissions('vendor:application:write')
  @ApiOperation({ summary: 'Verify presigned KYC upload against private object storage' })
  completeKycUpload(
    @Param('documentId', new ParseUUIDPipe()) documentId: string,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.onboardingService.completePresignedKycUpload(
      req.principal!,
      documentId,
      extractMeta(req),
    );
  }

  @Get('applications/kyc/:documentId/content')
  @RequirePermissions('vendor:application:write')
  @ApiOperation({ summary: 'Authorize and stream own private KYC document' })
  async streamOwnKycDocument(
    @Param('documentId', new ParseUUIDPipe()) documentId: string,
    @Req() req: RequestWithPrincipal,
    @Res() res: Response,
  ) {
    const doc = await this.onboardingService.getVendorOwnKycContent(req.principal!, documentId);
    res.setHeader('Content-Type', doc.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(doc.buffer);
  }
}
