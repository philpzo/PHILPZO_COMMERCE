import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { AuthRealm, PermissionKey, RoleKey, ScopeType, UserStatus } from '@philpzo/contracts';
import { schema, type PhilpzoDatabase } from '@philpzo/database';
import { and, eq, gt, inArray, isNull, or } from 'drizzle-orm';
import { DRIZZLE_DB } from '../../../infra/database.module';
import { TokenService } from '../crypto/token.service';
import type {
  AuthenticatedPrincipal,
  PrincipalRoleAssignment,
  RequestWithPrincipal,
  ScopedPermission,
} from '../identity.types';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: PhilpzoDatabase,
    @Inject(TokenService) private readonly tokenService: TokenService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<RequestWithPrincipal>();
    const authHeader = req.header('authorization');

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException({
        code: 'UNAUTHENTICATED',
        message: 'Missing or invalid Authorization header',
      });
    }

    const token = authHeader.slice('Bearer '.length).trim();
    const claims = this.tokenService.verifyAccessToken(token);
    if (!claims) {
      throw new UnauthorizedException({
        code: 'INVALID_ACCESS_TOKEN',
        message: 'Access token is invalid or expired',
      });
    }

    const now = new Date();
    const [sessionRow] = await this.db
      .select()
      .from(schema.authSessions)
      .where(
        and(
          eq(schema.authSessions.id, claims.sid),
          eq(schema.authSessions.userId, claims.sub),
          isNull(schema.authSessions.revokedAt),
          gt(schema.authSessions.expiresAt, now),
        ),
      )
      .limit(1);

    if (!sessionRow || sessionRow.realm !== claims.realm) {
      throw new UnauthorizedException({
        code: 'SESSION_REVOKED_OR_EXPIRED',
        message: 'Session is no longer active',
      });
    }

    const [userRow] = await this.db
      .select()
      .from(schema.users)
      .where(and(eq(schema.users.id, claims.sub), isNull(schema.users.deletedAt)))
      .limit(1);

    if (!userRow) {
      throw new UnauthorizedException({
        code: 'ACCOUNT_NOT_FOUND',
        message: 'Account not found',
      });
    }

    if (userRow.status === 'SUSPENDED' || userRow.status === 'DEACTIVATED') {
      throw new ForbiddenException({
        code: 'ACCOUNT_DISABLED',
        message: `Account is ${userRow.status.toLowerCase()}`,
      });
    }

    const assignments = await this.db
      .select()
      .from(schema.userRoleAssignments)
      .where(
        and(
          eq(schema.userRoleAssignments.userId, userRow.id),
          eq(schema.userRoleAssignments.realm, claims.realm),
          isNull(schema.userRoleAssignments.revokedAt),
          or(
            isNull(schema.userRoleAssignments.expiresAt),
            gt(schema.userRoleAssignments.expiresAt, now),
          ),
        ),
      );

    const roleKeys = assignments.map((a) => a.roleKey);
    const permRows =
      roleKeys.length > 0
        ? await this.db
            .select()
            .from(schema.rolePermissions)
            .where(inArray(schema.rolePermissions.roleKey, roleKeys))
        : [];

    const permsByRole = new Map<string, PermissionKey[]>();
    for (const row of permRows) {
      const list = permsByRole.get(row.roleKey) ?? [];
      list.push(row.permissionKey as PermissionKey);
      permsByRole.set(row.roleKey, list);
    }

    const globalPermissions = new Set<PermissionKey>();
    const scopedPermissions: ScopedPermission[] = [];
    const vendorIds = new Set<string>();
    const locationIds = new Set<string>();

    const principalRoles: PrincipalRoleAssignment[] = assignments.map((a) => {
      const perms = permsByRole.get(a.roleKey) ?? [];
      const isGlobalScope = a.scopeType === 'GLOBAL' || a.scopeType === 'SELF';
      const isVendorScope = a.scopeType === 'VENDOR' || a.scopeType === 'STORE' || a.scopeType === 'WAREHOUSE';

      for (const p of perms) {
        if (isGlobalScope) {
          globalPermissions.add(p);
        } else if (isVendorScope && a.scopeId) {
          scopedPermissions.push({
            permission: p,
            sourceRoleKey: a.roleKey as RoleKey,
            scopeType: a.scopeType as ScopeType,
            scopeId: a.scopeId,
          });
        }
      }

      if (a.scopeType === 'VENDOR' && a.scopeId) {
        vendorIds.add(a.scopeId);
      }
      if ((a.scopeType === 'STORE' || a.scopeType === 'WAREHOUSE') && a.scopeId) {
        locationIds.add(a.scopeId);
      }
      if (a.attributes && Array.isArray(a.attributes.allowedVendorIds)) {
        for (const vid of a.attributes.allowedVendorIds) {
          if (typeof vid === 'string') {
            vendorIds.add(vid);
          }
        }
      }
      if (a.attributes && Array.isArray(a.attributes.allowedLocationIds)) {
        for (const lid of a.attributes.allowedLocationIds) {
          if (typeof lid === 'string') {
            locationIds.add(lid);
          }
        }
      }
      return {
        roleKey: a.roleKey as RoleKey,
        scopeType: a.scopeType as ScopeType,
        scopeId: a.scopeId,
        attributes: a.attributes,
        permissions: perms,
      };
    });

    if (claims.realm === 'vendor') {
      const memberships = await this.db
        .select()
        .from(schema.vendorMemberships)
        .where(
          and(
            eq(schema.vendorMemberships.userId, userRow.id),
            eq(schema.vendorMemberships.status, 'ACTIVE'),
          ),
        );
      for (const m of memberships) {
        vendorIds.add(m.vendorId);
      }
    }

    const principal: AuthenticatedPrincipal = {
      userId: userRow.id,
      sessionId: sessionRow.id,
      realm: claims.realm as AuthRealm,
      email: userRow.email,
      phone: userRow.phone,
      fullName: userRow.fullName,
      status: userRow.status as UserStatus,
      mfaVerified: Boolean(sessionRow.mfaVerifiedAt && claims.mfaVerified),
      roles: principalRoles,
      scopedPermissions,
      globalPermissions,
      vendorIds,
      locationIds,
    };

    req.principal = principal;
    return true;
  }
}
