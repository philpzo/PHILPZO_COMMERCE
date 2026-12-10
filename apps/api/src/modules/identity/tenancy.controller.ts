import { Controller, Get, Inject, Param, ParseUUIDPipe, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from './guards/auth.guard';
import {
  Realms,
  RequireLocationScope,
  RequirePermissions,
  RequireVendorScope,
} from './guards/decorators';
import { PolicyGuard } from './guards/policy.guard';
import { RealmGuard } from './guards/realm.guard';
import { IdentityService } from './identity.service';
import type { RequestWithPrincipal } from './identity.types';

@ApiTags('Realm & Tenancy Isolation')
@ApiBearerAuth()
@Controller()
@UseGuards(AuthGuard, RealmGuard, PolicyGuard)
export class TenancyController {
  constructor(@Inject(IdentityService) private readonly identityService: IdentityService) {}

  @Get('vendor/tenants/:vendorId/summary')
  @Realms('vendor')
  @RequirePermissions('vendor:profile:read')
  @RequireVendorScope('vendorId')
  @ApiOperation({ summary: 'Vendor-scoped tenant summary (IDOR protected)' })
  getVendorSummary(@Param('vendorId', new ParseUUIDPipe()) vendorId: string) {
    return this.identityService.getVendorSummary(vendorId);
  }

  @Get('operations/locations/:locationId/context')
  @Realms('operations')
  @RequirePermissions('operations:location:read')
  @RequireLocationScope('locationId')
  @ApiOperation({ summary: 'Store/warehouse-scoped operations context (ABAC location protected)' })
  getLocationContext(@Param('locationId', new ParseUUIDPipe()) locationId: string) {
    return this.identityService.getLocationContext(locationId);
  }

  @Get('delivery/profile')
  @Realms('delivery')
  @RequirePermissions('delivery:profile:read')
  @ApiOperation({ summary: 'Delivery-realm authenticated partner identity profile' })
  getDeliveryProfile(@Req() req: RequestWithPrincipal) {
    return this.identityService.getMe(req.principal!);
  }
}
