import { SetMetadata } from '@nestjs/common';
import type { AuthRealm, PermissionKey } from '@philpzo/contracts';

export const REALMS_KEY = 'philpzo:realms';
export const REQUIRE_MFA_KEY = 'philpzo:require_mfa';
export const PERMISSIONS_KEY = 'philpzo:permissions';
export const VENDOR_SCOPE_PARAM_KEY = 'philpzo:vendor_scope_param';
export const LOCATION_SCOPE_PARAM_KEY = 'philpzo:location_scope_param';

export const Realms = (...realms: AuthRealm[]) => SetMetadata(REALMS_KEY, realms);
export const RequireMfa = () => SetMetadata(REQUIRE_MFA_KEY, true);
export const RequirePermissions = (...permissions: PermissionKey[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);
export const RequireVendorScope = (paramName = 'vendorId') =>
  SetMetadata(VENDOR_SCOPE_PARAM_KEY, paramName);
export const RequireLocationScope = (paramName = 'locationId') =>
  SetMetadata(LOCATION_SCOPE_PARAM_KEY, paramName);
