import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  InviteVendorStaffSchema,
  UpdateVendorMembershipSchema,
  type InviteVendorStaffDto,
  type UpdateVendorMembershipDto,
} from '@philpzo/contracts';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AuthGuard } from '../identity/guards/auth.guard';
import { Realms, RequirePermissions } from '../identity/guards/decorators';
import { PolicyGuard } from '../identity/guards/policy.guard';
import { RateLimitGuard } from '../identity/guards/rate-limit.guard';
import { RealmGuard } from '../identity/guards/realm.guard';
import type { RequestWithPrincipal } from '../identity/identity.types';
import { VendorStaffService } from './vendor-staff.service';
import type { VendorRequestMeta } from './vendor-state';

function extractMeta(req: RequestWithPrincipal): VendorRequestMeta {
  return {
    correlationId: req.correlationId,
    ipAddress: req.ip,
    userAgent: req.header('user-agent'),
  };
}

@ApiTags('Vendor Staff & Memberships')
@ApiBearerAuth()
@Controller('vendor/memberships')
@UseGuards(AuthGuard, RealmGuard, PolicyGuard)
@Realms('vendor')
export class VendorStaffController {
  constructor(@Inject(VendorStaffService) private readonly staffService: VendorStaffService) {}

  @Get()
  @RequirePermissions('vendor:profile:read')
  @ApiOperation({ summary: 'List scoped vendor staff memberships' })
  listMemberships(@Req() req: RequestWithPrincipal) {
    return this.staffService.listMemberships(req.principal!);
  }

  @Post()
  @UseGuards(RateLimitGuard)
  @RequirePermissions('vendor:staff:manage')
  @ApiOperation({ summary: 'Invite or attach scoped staff member to vendor tenant' })
  inviteStaff(
    @Body(new ZodValidationPipe(InviteVendorStaffSchema)) body: InviteVendorStaffDto,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.staffService.inviteStaff(req.principal!, body, extractMeta(req));
  }

  @Patch(':membershipId')
  @RequirePermissions('vendor:staff:manage')
  @ApiOperation({ summary: 'Update vendor staff role or ACTIVE/SUSPENDED status' })
  updateMembership(
    @Param('membershipId', new ParseUUIDPipe()) membershipId: string,
    @Body(new ZodValidationPipe(UpdateVendorMembershipSchema)) body: UpdateVendorMembershipDto,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.staffService.updateMembership(req.principal!, membershipId, body, extractMeta(req));
  }

  @Delete(':membershipId')
  @RequirePermissions('vendor:staff:manage')
  @ApiOperation({ summary: 'Revoke vendor staff membership and active scoped role immediately' })
  revokeMembership(
    @Param('membershipId', new ParseUUIDPipe()) membershipId: string,
    @Req() req: RequestWithPrincipal,
  ) {
    return this.staffService.revokeMembership(req.principal!, membershipId, extractMeta(req));
  }
}
