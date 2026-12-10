import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module';
import { IdentityModule } from '../identity/identity.module';
import { AdminVendorsController } from './admin-vendors.controller';
import { VendorApplicationsController } from './vendor-applications.controller';
import { VendorOffersController } from './vendor-offers.controller';
import { VendorOffersService } from './vendor-offers.service';
import { VendorOnboardingService } from './vendor-onboarding.service';
import { VendorPublicController } from './vendor-public.controller';
import { VendorStaffController } from './vendor-staff.controller';
import { VendorStaffService } from './vendor-staff.service';

@Module({
  imports: [IdentityModule, CatalogModule],
  controllers: [
    VendorApplicationsController,
    VendorStaffController,
    VendorOffersController,
    AdminVendorsController,
    VendorPublicController,
  ],
  providers: [VendorOnboardingService, VendorStaffService, VendorOffersService],
  exports: [VendorOnboardingService, VendorStaffService, VendorOffersService],
})
export class VendorsModule {}
