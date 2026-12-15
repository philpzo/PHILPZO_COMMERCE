import type { AuthRealm, UserStatus } from '@philpzo/contracts';
import type { RequestWithCorrelation } from '../../common/correlation.middleware';

export interface PaymentsLedgerPrincipal {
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

export interface RequestWithPaymentsPrincipal extends RequestWithCorrelation {
  principal?: PaymentsLedgerPrincipal;
}

export interface PaymentsLedgerRequestMeta {
  correlationId?: string;
  ipAddress?: string;
  userAgent?: string;
}