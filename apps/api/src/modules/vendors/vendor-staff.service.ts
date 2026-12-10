import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { InviteVendorStaffDto, UpdateVendorMembershipDto } from '@philpzo/contracts';
import { schema, type PhilpzoDatabase } from '@philpzo/database';
import { and, asc, eq, isNull } from 'drizzle-orm';
import { DRIZZLE_DB } from '../../infra/database.module';
import { AuditService } from '../audit/audit.service';
import { PasswordService } from '../identity/crypto/password.service';
import type { AuthenticatedPrincipal } from '../identity/identity.types';
import { resolveScopedVendorId, type VendorRequestMeta } from './vendor-state';

@Injectable()
export class VendorStaffService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: PhilpzoDatabase,
    @Inject(PasswordService) private readonly passwordService: PasswordService,
    @Inject(AuditService) private readonly auditService: AuditService,
  ) {}

  async listMemberships(actor: AuthenticatedPrincipal) {
    const vendorId = resolveScopedVendorId(actor);
    const rows = await this.db
      .select({
        membership: schema.vendorMemberships,
        user: {
          id: schema.users.id,
          email: schema.users.email,
          fullName: schema.users.fullName,
          status: schema.users.status,
        },
      })
      .from(schema.vendorMemberships)
      .innerJoin(schema.users, eq(schema.vendorMemberships.userId, schema.users.id))
      .where(eq(schema.vendorMemberships.vendorId, vendorId))
      .orderBy(asc(schema.vendorMemberships.createdAt));

    return {
      vendorId,
      items: rows.map((r) => ({
        id: r.membership.id,
        vendorId: r.membership.vendorId,
        userId: r.membership.userId,
        roleKey: r.membership.roleKey,
        status: r.membership.status,
        invitedAt: r.membership.invitedAt,
        activatedAt: r.membership.activatedAt,
        revokedAt: r.membership.revokedAt,
        user: r.user,
      })),
    };
  }

  async inviteStaff(
    actor: AuthenticatedPrincipal,
    dto: InviteVendorStaffDto,
    ctx: VendorRequestMeta,
  ) {
    const vendorId = resolveScopedVendorId(actor);
    const normalizedEmail = dto.email.trim().toLowerCase();
    const now = new Date();

    const [roleDef] = await this.db
      .select()
      .from(schema.roles)
      .where(eq(schema.roles.key, dto.roleKey))
      .limit(1);

    if (!roleDef || roleDef.realm !== 'vendor') {
      throw new BadRequestException({
        code: 'INVALID_VENDOR_ROLE',
        message: 'Requested role is not permitted for vendor staff',
      });
    }

    const [existingUser] = await this.db
      .select()
      .from(schema.users)
      .where(and(eq(schema.users.email, normalizedEmail), isNull(schema.users.deletedAt)))
      .limit(1);

    if (existingUser) {
      if (existingUser.id === actor.userId) {
        throw new ForbiddenException({
          code: 'SELF_ESCALATION_FORBIDDEN',
          message: 'Users cannot invite or reassign their own vendor membership',
        });
      }

      const existingRoles = await this.db
        .select({ realm: schema.userRoleAssignments.realm })
        .from(schema.userRoleAssignments)
        .where(
          and(
            eq(schema.userRoleAssignments.userId, existingUser.id),
            isNull(schema.userRoleAssignments.revokedAt),
          ),
        );

      const hasPrivilegedNonVendorRealm = existingRoles.some(
        (r) => r.realm === 'admin' || r.realm === 'operations',
      );
      if (hasPrivilegedNonVendorRealm) {
        throw new ConflictException({
          code: 'REALM_SEPARATION_VIOLATION',
          message: 'Cannot attach an admin or operations realm account as vendor staff',
        });
      }
    }

    const result = await this.db.transaction(async (tx) => {
      let targetUserId: string;
      let membershipStatus = 'ACTIVE';

      if (existingUser) {
        targetUserId = existingUser.id;
      } else {
        const passwordHash = dto.temporaryPassword
          ? await this.passwordService.hashPassword(dto.temporaryPassword)
          : `INVITED_PENDING_PASSWORD_SETUP_${now.getTime()}`;

        const [createdUser] = await tx
          .insert(schema.users)
          .values({
            email: normalizedEmail,
            fullName: dto.fullName.trim(),
            passwordHash,
            status: dto.temporaryPassword ? 'ACTIVE' : 'PENDING_VERIFICATION',
          })
          .returning();

        if (!createdUser) {
          throw new Error('Failed to create invited staff user');
        }
        targetUserId = createdUser.id;
        membershipStatus = dto.temporaryPassword ? 'ACTIVE' : 'INVITED';
      }

      const [existingMembership] = await tx
        .select()
        .from(schema.vendorMemberships)
        .where(
          and(
            eq(schema.vendorMemberships.vendorId, vendorId),
            eq(schema.vendorMemberships.userId, targetUserId),
          ),
        )
        .limit(1);

      if (existingMembership && existingMembership.status === 'ACTIVE') {
        throw new ConflictException({
          code: 'MEMBERSHIP_ALREADY_ACTIVE',
          message: 'This user already has an active membership in this vendor tenant',
        });
      }

      let membershipRow: typeof schema.vendorMemberships.$inferSelect;
      if (existingMembership) {
        const [reactivated] = await tx
          .update(schema.vendorMemberships)
          .set({
            roleKey: dto.roleKey,
            status: membershipStatus,
            invitedByUserId: actor.userId,
            invitedAt: now,
            activatedAt: membershipStatus === 'ACTIVE' ? now : null,
            revokedAt: null,
            revokedByUserId: null,
            updatedAt: now,
          })
          .where(eq(schema.vendorMemberships.id, existingMembership.id))
          .returning();
        membershipRow = reactivated!;
      } else {
        const [inserted] = await tx
          .insert(schema.vendorMemberships)
          .values({
            vendorId,
            userId: targetUserId,
            roleKey: dto.roleKey,
            status: membershipStatus,
            invitedByUserId: actor.userId,
            invitedAt: now,
            activatedAt: membershipStatus === 'ACTIVE' ? now : null,
          })
          .returning();
        membershipRow = inserted!;
      }

      // Replace any active vendor-scoped role assignments for this user + vendor cleanly
      await tx
        .update(schema.userRoleAssignments)
        .set({ revokedAt: now })
        .where(
          and(
            eq(schema.userRoleAssignments.userId, targetUserId),
            eq(schema.userRoleAssignments.realm, 'vendor'),
            eq(schema.userRoleAssignments.scopeType, 'VENDOR'),
            eq(schema.userRoleAssignments.scopeId, vendorId),
            isNull(schema.userRoleAssignments.revokedAt),
          ),
        );

      await tx.insert(schema.userRoleAssignments).values({
        userId: targetUserId,
        realm: 'vendor',
        roleKey: dto.roleKey,
        scopeType: 'VENDOR',
        scopeId: vendorId,
        grantedBy: actor.userId,
      });

      await this.auditService.record(
        {
          actorUserId: actor.userId,
          actorRealm: actor.realm,
          action: 'VENDOR_STAFF_INVITED',
          targetType: 'vendor_membership',
          targetId: membershipRow.id,
          realm: 'vendor',
          vendorId,
          correlationId: ctx.correlationId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: { targetUserId, roleKey: dto.roleKey, status: membershipRow.status },
        },
        tx,
      );

      return membershipRow;
    });

    return result;
  }

  async updateMembership(
    actor: AuthenticatedPrincipal,
    membershipId: string,
    dto: UpdateVendorMembershipDto,
    ctx: VendorRequestMeta,
  ) {
    const vendorId = resolveScopedVendorId(actor);
    const [existing] = await this.db
      .select()
      .from(schema.vendorMemberships)
      .where(
        and(
          eq(schema.vendorMemberships.id, membershipId),
          eq(schema.vendorMemberships.vendorId, vendorId),
        ),
      )
      .limit(1);

    if (!existing) {
      throw new NotFoundException({
        code: 'MEMBERSHIP_NOT_FOUND',
        message: 'Vendor membership not found',
      });
    }

    if (existing.roleKey === 'vendor_owner') {
      throw new ForbiddenException({
        code: 'OWNER_MEMBERSHIP_PROTECTED',
        message: 'Vendor owner role cannot be demoted or suspended via staff management',
      });
    }

    if (existing.userId === actor.userId) {
      throw new ForbiddenException({
        code: 'SELF_ESCALATION_FORBIDDEN',
        message: 'Users cannot modify their own membership permissions or status',
      });
    }

    if (existing.status === 'REVOKED') {
      throw new ConflictException({
        code: 'MEMBERSHIP_REVOKED',
        message: 'Revoked memberships must be re-invited instead of modified in place',
      });
    }

    const now = new Date();
    const nextRole = dto.roleKey ?? existing.roleKey;
    const nextStatus = dto.status ?? existing.status;

    const [updated] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .update(schema.vendorMemberships)
        .set({
          roleKey: nextRole,
          status: nextStatus,
          ...(nextStatus === 'ACTIVE' ? { activatedAt: now } : {}),
          updatedAt: now,
        })
        .where(eq(schema.vendorMemberships.id, membershipId))
        .returning();

      await tx
        .update(schema.userRoleAssignments)
        .set({ revokedAt: now })
        .where(
          and(
            eq(schema.userRoleAssignments.userId, existing.userId),
            eq(schema.userRoleAssignments.realm, 'vendor'),
            eq(schema.userRoleAssignments.scopeType, 'VENDOR'),
            eq(schema.userRoleAssignments.scopeId, vendorId),
            isNull(schema.userRoleAssignments.revokedAt),
          ),
        );

      if (nextStatus === 'ACTIVE') {
        await tx.insert(schema.userRoleAssignments).values({
          userId: existing.userId,
          realm: 'vendor',
          roleKey: nextRole,
          scopeType: 'VENDOR',
          scopeId: vendorId,
          grantedBy: actor.userId,
        });
      }

      await this.auditService.record(
        {
          actorUserId: actor.userId,
          actorRealm: actor.realm,
          action: 'VENDOR_STAFF_UPDATED',
          targetType: 'vendor_membership',
          targetId: membershipId,
          realm: 'vendor',
          vendorId,
          correlationId: ctx.correlationId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: {
            targetUserId: existing.userId,
            roleKey: nextRole,
            status: nextStatus,
          },
        },
        tx,
      );

      return rows;
    });

    return updated;
  }

  async revokeMembership(
    actor: AuthenticatedPrincipal,
    membershipId: string,
    ctx: VendorRequestMeta,
  ) {
    const vendorId = resolveScopedVendorId(actor);
    const [existing] = await this.db
      .select()
      .from(schema.vendorMemberships)
      .where(
        and(
          eq(schema.vendorMemberships.id, membershipId),
          eq(schema.vendorMemberships.vendorId, vendorId),
        ),
      )
      .limit(1);

    if (!existing) {
      throw new NotFoundException({
        code: 'MEMBERSHIP_NOT_FOUND',
        message: 'Vendor membership not found',
      });
    }

    if (existing.roleKey === 'vendor_owner') {
      throw new ForbiddenException({
        code: 'OWNER_MEMBERSHIP_PROTECTED',
        message: 'Vendor owner membership cannot be revoked',
      });
    }

    if (existing.userId === actor.userId) {
      throw new ForbiddenException({
        code: 'SELF_REVOCATION_FORBIDDEN',
        message: 'Users cannot revoke their own membership',
      });
    }

    const now = new Date();
    const [revoked] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .update(schema.vendorMemberships)
        .set({
          status: 'REVOKED',
          revokedAt: now,
          revokedByUserId: actor.userId,
          updatedAt: now,
        })
        .where(eq(schema.vendorMemberships.id, membershipId))
        .returning();

      await tx
        .update(schema.userRoleAssignments)
        .set({ revokedAt: now })
        .where(
          and(
            eq(schema.userRoleAssignments.userId, existing.userId),
            eq(schema.userRoleAssignments.realm, 'vendor'),
            eq(schema.userRoleAssignments.scopeType, 'VENDOR'),
            eq(schema.userRoleAssignments.scopeId, vendorId),
            isNull(schema.userRoleAssignments.revokedAt),
          ),
        );

      await this.auditService.record(
        {
          actorUserId: actor.userId,
          actorRealm: actor.realm,
          action: 'VENDOR_STAFF_REVOKED',
          targetType: 'vendor_membership',
          targetId: membershipId,
          realm: 'vendor',
          vendorId,
          correlationId: ctx.correlationId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: { targetUserId: existing.userId, roleKey: existing.roleKey },
        },
        tx,
      );

      return rows;
    });

    return revoked;
  }
}
