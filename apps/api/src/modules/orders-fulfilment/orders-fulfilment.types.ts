import type { AuthRealm, UserStatus } from '@philpzo/contracts';
import type { RequestWithCorrelation } from '../../common/correlation.middleware';

export interface OrdersFulfilmentPrincipal {
  userId: string | null;
  sessionId: string;
  realm: AuthRealm;
  email: string | null;
  phone: string | null;
  fullName: string;
  status: UserStatus;
  mfaVerified: boolean;
  roles: Array<{
    roleKey: string;
    scopeType: string;
    scopeId: string | null;
    attributes: Record<string, unknown> | null;
    permissions: string[];
  }>;
  permissions: Set<string>;
  vendorIds: Set<string>;
  locationIds: Set<string>;
}

export interface RequestWithOrdersPrincipal extends RequestWithCorrelation {
  principal?: OrdersFulfilmentPrincipal;
}

export interface OrdersFulfilmentRequestMeta {
  correlationId?: string;
  ipAddress?: string;
  userAgent?: string;
}