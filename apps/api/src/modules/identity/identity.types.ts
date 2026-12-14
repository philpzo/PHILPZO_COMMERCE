import type { AuthRealm, PermissionKey, RoleKey, ScopeType, UserStatus } from '@philpzo/contracts';
import type { RequestWithCorrelation } from '../../common/correlation.middleware';

export interface PrincipalRoleAssignment {
  roleKey: RoleKey;
  scopeType: ScopeType;
  scopeId: string | null;
  attributes: Record<string, unknown> | null;
  permissions: PermissionKey[];
}

export interface ScopedPermission {
  permission: PermissionKey;
  sourceRoleKey: RoleKey;
  scopeType: ScopeType;
  scopeId: string | null;
}

export interface AuthenticatedPrincipal {
  userId: string;
  sessionId: string;
  realm: AuthRealm;
  email: string | null;
  phone: string | null;
  fullName: string;
  status: UserStatus;
  mfaVerified: boolean;
  roles: PrincipalRoleAssignment[];
  scopedPermissions: ScopedPermission[];
  // Backward compatibility: flat sets for global/admin permissions
  globalPermissions: Set<PermissionKey>;
  vendorIds: Set<string>;
  locationIds: Set<string>;
}

export interface RequestWithPrincipal extends RequestWithCorrelation {
  principal?: AuthenticatedPrincipal;
}

/**
 * Check if principal has a specific permission for a given vendor scope.
 * For GLOBAL/SELF permissions, scopeId is null and they apply universally.
 * For VENDOR/STORE/WAREHOUSE permissions, the scopeId must match the requested vendorId.
 */
export function hasPermissionForVendor(
  principal: AuthenticatedPrincipal,
  permission: PermissionKey,
  vendorId: string | null,
): boolean {
  // Check global permissions first (scopeType GLOBAL or SELF)
  if (principal.globalPermissions.has(permission)) {
    return true;
  }

  // If no vendor context required, global check is sufficient
  if (!vendorId) {
    return false;
  }

  // Check scoped permissions for the specific vendor
  return principal.scopedPermissions.some(
    (sp) =>
      sp.permission === permission &&
      (sp.scopeType === 'VENDOR' || sp.scopeType === 'STORE' || sp.scopeType === 'WAREHOUSE') &&
      sp.scopeId === vendorId,
  );
}

/**
 * Check if principal has a permission for a location scope.
 */
export function hasPermissionForLocation(
  principal: AuthenticatedPrincipal,
  permission: PermissionKey,
  locationId: string | null,
): boolean {
  if (principal.globalPermissions.has(permission)) {
    return true;
  }
  if (!locationId) {
    return false;
  }
  return principal.scopedPermissions.some(
    (sp) =>
      sp.permission === permission &&
      (sp.scopeType === 'STORE' || sp.scopeType === 'WAREHOUSE') &&
      sp.scopeId === locationId,
  );
}
