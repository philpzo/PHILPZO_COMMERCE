import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { PermissionKey } from '@philpzo/contracts';
import type { RequestWithPrincipal } from '../identity.types';
import { LOCATION_SCOPE_PARAM_KEY, PERMISSIONS_KEY, VENDOR_SCOPE_PARAM_KEY } from './decorators';

@Injectable()
export class PolicyGuard implements CanActivate {
  constructor(@Inject(Reflector) private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<RequestWithPrincipal>();
    const principal = req.principal;

    if (!principal) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'Authentication principal missing',
      });
    }

    const requiredPermissions = this.reflector.getAllAndOverride<PermissionKey[] | undefined>(
      PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (requiredPermissions && requiredPermissions.length > 0) {
      const missing = requiredPermissions.filter((perm) => !principal.permissions.has(perm));
      if (missing.length > 0) {
        throw new ForbiddenException({
          code: 'INSUFFICIENT_PERMISSIONS',
          message: 'You do not have permission to perform this action',
        });
      }
    }

    const vendorParam = this.reflector.getAllAndOverride<string | undefined>(
      VENDOR_SCOPE_PARAM_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (vendorParam) {
      const rawVendorId = req.params?.[vendorParam];
      const targetVendorId = typeof rawVendorId === 'string' ? rawVendorId : undefined;
      if (!targetVendorId || !principal.vendorIds.has(targetVendorId)) {
        throw new ForbiddenException({
          code: 'VENDOR_SCOPE_FORBIDDEN',
          message: 'Access to this vendor resource is denied',
        });
      }
    }

    const locationParam = this.reflector.getAllAndOverride<string | undefined>(
      LOCATION_SCOPE_PARAM_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (locationParam) {
      const rawLocationId = req.params?.[locationParam];
      const targetLocationId = typeof rawLocationId === 'string' ? rawLocationId : undefined;
      if (!targetLocationId || !principal.locationIds.has(targetLocationId)) {
        throw new ForbiddenException({
          code: 'LOCATION_SCOPE_FORBIDDEN',
          message: 'Access to this store/warehouse location is denied',
        });
      }
    }

    return true;
  }
}
