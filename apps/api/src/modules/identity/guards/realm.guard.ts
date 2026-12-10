import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AuthRealm } from '@philpzo/contracts';
import type { RequestWithPrincipal } from '../identity.types';
import { REALMS_KEY } from './decorators';

@Injectable()
export class RealmGuard implements CanActivate {
  constructor(@Inject(Reflector) private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const allowedRealms = this.reflector.getAllAndOverride<AuthRealm[] | undefined>(REALMS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!allowedRealms || allowedRealms.length === 0) {
      return true;
    }

    const req = context.switchToHttp().getRequest<RequestWithPrincipal>();
    const principal = req.principal;
    if (!principal) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'Authentication principal missing',
      });
    }

    if (!allowedRealms.includes(principal.realm)) {
      throw new ForbiddenException({
        code: 'REALM_FORBIDDEN',
        message: `Realm "${principal.realm}" is not permitted for this resource`,
      });
    }

    return true;
  }
}
