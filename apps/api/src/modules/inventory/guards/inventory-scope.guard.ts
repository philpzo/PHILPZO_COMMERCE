import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { INVENTORY_SCOPE_KEY } from '../inventory.decorators';
import type { RequestWithInventoryPrincipal } from '../inventory.types';

@Injectable()
export class InventoryScopeGuard implements CanActivate {
  constructor(@Inject(Reflector) private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<RequestWithInventoryPrincipal>();
    const principal = req.principal;

    if (!principal) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'Authentication principal missing',
      });
    }

    const requiredScope = this.reflector.getAllAndOverride<{ locationType: 'STORE' | 'WAREHOUSE'; locationId?: string } | undefined>(
      INVENTORY_SCOPE_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requiredScope) {
      return true;
    }

    const hasScope = principal.inventoryScopes.some(
      (scope) =>
        scope.locationType === requiredScope.locationType &&
        (!requiredScope.locationId || scope.locationId === requiredScope.locationId),
    );

    if (!hasScope) {
      throw new ForbiddenException({
        code: 'INVENTORY_SCOPE_FORBIDDEN',
        message: `Access to this ${requiredScope.locationType.toLowerCase()} inventory is denied`,
      });
    }

    return true;
  }
}