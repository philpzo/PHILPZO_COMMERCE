import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { RequestWithPrincipal } from '../identity.types';
import { REQUIRE_MFA_KEY } from './decorators';

@Injectable()
export class MfaGuard implements CanActivate {
  constructor(@Inject(Reflector) private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const mfaRequired = this.reflector.getAllAndOverride<boolean | undefined>(REQUIRE_MFA_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!mfaRequired) {
      return true;
    }

    const req = context.switchToHttp().getRequest<RequestWithPrincipal>();
    const principal = req.principal;
    if (!principal || !principal.mfaVerified) {
      throw new ForbiddenException({
        code: 'MFA_REQUIRED',
        message: 'Verified admin MFA is required for this operation',
      });
    }

    return true;
  }
}
