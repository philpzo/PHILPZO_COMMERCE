import type { Request } from 'express';

export interface ShippingPrincipal {
  userId: string;
  realm: 'user' | 'vendor' | 'vendor_staff' | 'admin' | 'operations' | 'delivery';
  vendorId?: string;
  roles: string[];
  permissions: string[];
  scopes: {
    locationType?: 'STORE' | 'WAREHOUSE';
    locationId?: string;
  };
}

export interface ShippingRequestMeta {
  correlationId: string | undefined;
  ipAddress: string | undefined;
  userAgent: string | undefined;
}

declare global {
  namespace Express {
    interface Request {
      principal?: ShippingPrincipal;
      correlationId?: string;
    }
  }
}