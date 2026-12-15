import type { AuthRealm, PermissionKey, RoleKey, ScopeType, UserStatus } from '@philpzo/contracts';
import type { RequestWithCorrelation } from '../../common/correlation.middleware';

export interface InventoryScope {
  locationId: string;
  locationType: 'STORE' | 'WAREHOUSE';
}

export interface AuthenticatedInventoryPrincipal {
  userId: string;
  sessionId: string;
  realm: AuthRealm;
  email: string | null;
  phone: string | null;
  fullName: string;
  status: UserStatus;
  mfaVerified: boolean;
  roles: Array<{
    roleKey: RoleKey;
    scopeType: ScopeType;
    scopeId: string | null;
    attributes: Record<string, unknown> | null;
    permissions: PermissionKey[];
  }>;
  permissions: Set<PermissionKey>;
  vendorIds: Set<string>;
  locationIds: Set<string>;
  inventoryScopes: InventoryScope[];
}

export interface RequestWithInventoryPrincipal extends RequestWithCorrelation {
  principal?: AuthenticatedInventoryPrincipal;
}

export interface InventoryRequestMeta {
  correlationId?: string;
  ipAddress?: string;
  userAgent?: string;
}