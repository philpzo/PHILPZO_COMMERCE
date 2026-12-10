import type { AuthRealm, PermissionKey, RoleKey, ScopeType, UserStatus } from '@philpzo/contracts';
import type { RequestWithCorrelation } from '../../common/correlation.middleware';

export interface PrincipalRoleAssignment {
  roleKey: RoleKey;
  scopeType: ScopeType;
  scopeId: string | null;
  attributes: Record<string, unknown> | null;
  permissions: PermissionKey[];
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
  permissions: Set<PermissionKey>;
  vendorIds: Set<string>;
  locationIds: Set<string>;
}

export interface RequestWithPrincipal extends RequestWithCorrelation {
  principal?: AuthenticatedPrincipal;
}
