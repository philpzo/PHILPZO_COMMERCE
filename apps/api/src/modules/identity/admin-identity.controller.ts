import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  AbacRefundApprovalCheckSchema,
  AdminMfaVerifySchema,
  AssignRoleSchema,
  UpdateLifecycleSchema,
  type AbacRefundApprovalCheck,
  type AdminMfaVerify,
  type AssignRole,
  type UpdateLifecycle,
} from '@philpzo/contracts';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AuditService } from '../audit/audit.service';
import { AuthGuard } from './guards/auth.guard';
import { Realms, RequireMfa, RequirePermissions } from './guards/decorators';
import { MfaGuard } from './guards/mfa.guard';
import { PolicyGuard } from './guards/policy.guard';
import { RealmGuard } from './guards/realm.guard';
import { IdentityService, type RequestContextMeta } from './identity.service';
import type { RequestWithPrincipal } from './identity.types';

function validateIntRange(value: string, paramName: string, min: number, max: number): number {
  const trimmed = value.trim();
  const parsed = trimmed.length > 0 ? Number(trimmed) : Number.NaN;
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new HttpException(
      {
        code: 'INVALID_QUERY_PARAMETER',
        message: `${paramName} must be an integer between ${min} and ${max}`,
      },
      HttpStatus.BAD_REQUEST,
    );
  }
  return parsed;
}

function extractMeta(req: RequestWithPrincipal): RequestContextMeta {
  return {
    correlationId: req.correlationId,
    ipAddress: req.ip,
    userAgent: req.header('user-agent'),
  };
}

@ApiTags('Admin Identity & Governance')
@ApiBearerAuth()
@Controller('admin')
@UseGuards(AuthGuard, RealmGuard, MfaGuard, PolicyGuard)
@Realms('admin')
export class AdminIdentityController {
  constructor(
    @Inject(IdentityService) private readonly identityService: IdentityService,
    @Inject(AuditService) private readonly auditService: AuditService,
  ) {}

  @Post('mfa/enrol')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('admin:mfa:manage')
  @ApiOperation({ summary: 'Enrol TOTP MFA for an authenticated admin user' })
  enrolMfa(@Req() req: RequestWithPrincipal) {
    return this.identityService.enrolAdminMfa(req.principal!, extractMeta(req));
  }

  @Post('mfa/verify')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('admin:mfa:manage')
  @ApiOperation({ summary: 'Verify TOTP code and elevate admin session with mfaVerified=true' })
  verifyMfa(
    @Body(new ZodValidationPipe(AdminMfaVerifySchema)) body: AdminMfaVerify,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.identityService.verifyAdminMfa(req.principal!, body.code, extractMeta(req));
  }

  @Get('audit-logs')
  @RequireMfa()
  @RequirePermissions('admin:audit:read')
  @ApiOperation({ summary: 'Read append-only audit logs (MFA + admin:audit:read required)' })
  listAuditLogs(
    @Query('action') action?: string,
    @Query('actorUserId') actorUserId?: string,
    @Query('vendorId') vendorId?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    const parsedLimit = limit !== undefined ? validateIntRange(limit, 'limit', 1, 1000) : undefined;
    const parsedOffset = offset !== undefined ? validateIntRange(offset, 'offset', 0, 100000) : undefined;
    return this.auditService.list({
      action,
      actorUserId,
      vendorId,
      limit: parsedLimit,
      offset: parsedOffset,
    });
  }

  @Post('users/:userId/roles')
  @RequireMfa()
  @RequirePermissions('admin:rbac:manage')
  @ApiOperation({ summary: 'Assign scoped RBAC/ABAC role to a user (MFA + audit enforced)' })
  assignRole(
    @Param('userId', new ParseUUIDPipe()) userId: string,
    @Body(new ZodValidationPipe(AssignRoleSchema)) body: AssignRole,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.identityService.assignRole(req.principal!, userId, body, extractMeta(req));
  }

  @Post('users/:userId/lifecycle')
  @HttpCode(HttpStatus.OK)
  @RequireMfa()
  @RequirePermissions('admin:users:lifecycle')
  @ApiOperation({ summary: 'Suspend, activate, or deactivate a user account (revokes sessions)' })
  updateLifecycle(
    @Param('userId', new ParseUUIDPipe()) userId: string,
    @Body(new ZodValidationPipe(UpdateLifecycleSchema)) body: UpdateLifecycle,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.identityService.updateUserLifecycle(req.principal!, userId, body, extractMeta(req));
  }

  @Post('support/refund-policy-check')
  @HttpCode(HttpStatus.OK)
  @RequireMfa()
  @RequirePermissions('admin:refund:approve')
  @ApiOperation({ summary: 'Evaluate ABAC refund approval ceiling for admin/support roles' })
  checkRefundAbac(
    @Body(new ZodValidationPipe(AbacRefundApprovalCheckSchema)) body: AbacRefundApprovalCheck,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.identityService.evaluateRefundApprovalAbac(req.principal!, body, extractMeta(req));
  }
}
