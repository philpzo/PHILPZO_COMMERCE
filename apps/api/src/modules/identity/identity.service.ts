import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import type {
  AbacRefundApprovalCheck,
  AccountRecoveryConfirm,
  AssignRole,
  AuthRealm,
  AuthTokenPairResponse,
  LoginRequest,
  LogoutRequest,
  OtpRequest,
  OtpVerify,
  PermissionKey,
  RegisterRequest,
  RoleKey,
  ScopeType,
  UpdateLifecycle,
  UpdateMe,
  UserStatus,
} from '@philpzo/contracts';
import { schema, type PhilpzoDatabase } from '@philpzo/database';
import { and, eq, gt, inArray, isNull, or } from 'drizzle-orm';
import { randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import type { ApiEnv } from '../../common/env';
import { API_ENV, DRIZZLE_DB } from '../../infra/database.module';
import { AuditService } from '../audit/audit.service';
import { PasswordService } from './crypto/password.service';
import { TokenService } from './crypto/token.service';
import type { AuthenticatedPrincipal } from './identity.types';
import { OTP_PROVIDER, type OtpProvider } from './otp/otp-provider';

export interface RequestContextMeta {
  correlationId?: string;
  ipAddress?: string;
  userAgent?: string;
}

@Injectable()
export class IdentityService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: PhilpzoDatabase,
    @Inject(API_ENV) private readonly env: ApiEnv,
    @Inject(OTP_PROVIDER) private readonly otpProvider: OtpProvider,
    @Inject(PasswordService) private readonly passwordService: PasswordService,
    @Inject(TokenService) private readonly tokenService: TokenService,
    @Inject(AuditService) private readonly auditService: AuditService,
  ) {}

  async register(dto: RegisterRequest, ctx: RequestContextMeta): Promise<AuthTokenPairResponse> {
    if ((dto.realm as string) === 'admin' || (dto.realm as string) === 'operations') {
      throw new ForbiddenException({
        code: 'SELF_REGISTRATION_FORBIDDEN',
        message: 'Privileged realms cannot self-register',
      });
    }

    const email = dto.email ? dto.email.trim().toLowerCase() : null;
    const phone = dto.phone ? dto.phone.trim() : null;

    const existing = await this.db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(
        and(
          isNull(schema.users.deletedAt),
          or(
            ...(email ? [eq(schema.users.email, email)] : []),
            ...(phone ? [eq(schema.users.phone, phone)] : []),
          ),
        ),
      )
      .limit(1);

    if (existing.length > 0) {
      throw new ConflictException({
        code: 'ACCOUNT_EXISTS',
        message: 'An account with this email or phone already exists',
      });
    }

    const passwordHash = await this.passwordService.hashPassword(dto.password);
    const initialRoleKey: RoleKey =
      dto.realm === 'vendor'
        ? 'vendor_owner'
        : dto.realm === 'delivery'
          ? 'delivery_partner'
          : 'customer';

    const result = await this.db.transaction(async (tx) => {
      const [createdUser] = await tx
        .insert(schema.users)
        .values({
          email,
          phone,
          fullName: dto.fullName.trim(),
          passwordHash,
          status: 'PENDING_VERIFICATION',
        })
        .returning();

      if (!createdUser) {
        throw new Error('Failed to create user');
      }

      let scopeType: ScopeType = 'SELF';
      let scopeId: string | null = createdUser.id;
      let vendorId: string | null = null;

      if (dto.realm === 'vendor') {
        const [createdVendor] = await tx
          .insert(schema.vendors)
          .values({
            displayName: dto.vendorDisplayName?.trim() || `${dto.fullName.trim()} Store`,
            ownerUserId: createdUser.id,
            status: 'ONBOARDING_PENDING',
          })
          .returning();

        if (!createdVendor) {
          throw new Error('Failed to create vendor tenant');
        }
        vendorId = createdVendor.id;
        scopeType = 'VENDOR';
        scopeId = createdVendor.id;

        await tx.insert(schema.vendorMemberships).values({
          vendorId: createdVendor.id,
          userId: createdUser.id,
          roleKey: 'vendor_owner',
          status: 'ACTIVE',
          activatedAt: new Date(),
        });
      }

      await tx.insert(schema.userRoleAssignments).values({
        userId: createdUser.id,
        realm: dto.realm,
        roleKey: initialRoleKey,
        scopeType,
        scopeId,
      });

      const sessionTokens = await this.issueSessionAndTokenPair(
        tx,
        createdUser.id,
        dto.realm,
        false,
        { source: 'register' },
      );

      await tx.insert(schema.outboxEvents).values({
        aggregateType: 'user',
        aggregateId: createdUser.id,
        eventType: 'USER_REGISTERED',
        correlationId: ctx.correlationId ?? null,
        payload: {
          userId: createdUser.id,
          realm: dto.realm,
          roleKey: initialRoleKey,
          vendorId,
        },
      });

      await this.auditService.record(
        {
          actorUserId: createdUser.id,
          actorRealm: dto.realm,
          action: 'AUTH_REGISTER',
          targetType: 'user',
          targetId: createdUser.id,
          realm: dto.realm,
          vendorId,
          correlationId: ctx.correlationId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: { roleKey: initialRoleKey },
        },
        tx,
      );

      return { createdUser, sessionTokens };
    });

    const roles = await this.loadUserRolesForResponse(result.createdUser.id, dto.realm);

    return {
      accessToken: result.sessionTokens.accessToken,
      refreshToken: result.sessionTokens.rawRefreshToken,
      expiresInSeconds: result.sessionTokens.expiresInSeconds,
      realm: dto.realm,
      mfaRequired: false,
      mfaVerified: false,
      user: {
        id: result.createdUser.id,
        email: result.createdUser.email,
        phone: result.createdUser.phone,
        fullName: result.createdUser.fullName,
        status: result.createdUser.status as UserStatus,
        roles,
      },
    };
  }

  async login(dto: LoginRequest, ctx: RequestContextMeta): Promise<AuthTokenPairResponse> {
    const normalizedIdentifier = dto.identifier.includes('@')
      ? dto.identifier.trim().toLowerCase()
      : dto.identifier.trim();

    const [user] = await this.db
      .select()
      .from(schema.users)
      .where(
        and(
          isNull(schema.users.deletedAt),
          or(
            eq(schema.users.email, normalizedIdentifier),
            eq(schema.users.phone, normalizedIdentifier),
          ),
        ),
      )
      .limit(1);

    const passwordValid = await this.passwordService.verifyPassword(
      user?.passwordHash,
      dto.password,
    );

    if (!user || !passwordValid) {
      await this.auditService.record({
        actorUserId: user?.id ?? null,
        actorRealm: dto.realm,
        action: 'AUTH_LOGIN_FAILURE',
        targetType: 'user',
        targetId: user?.id ?? null,
        realm: dto.realm,
        correlationId: ctx.correlationId,
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
        metadata: { reason: 'invalid_credentials' },
      });
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid credentials',
      });
    }

    if (user.status === 'SUSPENDED' || user.status === 'DEACTIVATED') {
      await this.auditService.record({
        actorUserId: user.id,
        actorRealm: dto.realm,
        action: 'AUTH_LOGIN_BLOCKED',
        targetType: 'user',
        targetId: user.id,
        realm: dto.realm,
        correlationId: ctx.correlationId,
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
        metadata: { status: user.status },
      });
      throw new ForbiddenException({
        code: 'ACCOUNT_DISABLED',
        message: `Account is ${user.status.toLowerCase()}`,
      });
    }

    const roles = await this.loadUserRolesForResponse(user.id, dto.realm);
    if (roles.length === 0) {
      await this.auditService.record({
        actorUserId: user.id,
        actorRealm: dto.realm,
        action: 'AUTH_LOGIN_REALM_MISMATCH',
        targetType: 'user',
        targetId: user.id,
        realm: dto.realm,
        correlationId: ctx.correlationId,
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
      });
      throw new ForbiddenException({
        code: 'REALM_ACCESS_DENIED',
        message: `Account is not authorized for realm "${dto.realm}"`,
      });
    }

    const mfaRequired = dto.realm === 'admin';
    const sessionTokens = await this.db.transaction(async (tx) => {
      const issued = await this.issueSessionAndTokenPair(tx, user.id, dto.realm, false, {
        deviceName: dto.deviceName ?? 'unknown',
      });

      await this.auditService.record(
        {
          actorUserId: user.id,
          actorRealm: dto.realm,
          action: 'AUTH_LOGIN_SUCCESS',
          targetType: 'auth_session',
          targetId: issued.sessionId,
          realm: dto.realm,
          correlationId: ctx.correlationId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: { mfaRequired },
        },
        tx,
      );

      return issued;
    });

    return {
      accessToken: sessionTokens.accessToken,
      refreshToken: sessionTokens.rawRefreshToken,
      expiresInSeconds: sessionTokens.expiresInSeconds,
      realm: dto.realm,
      mfaRequired,
      mfaVerified: false,
      user: {
        id: user.id,
        email: user.email,
        phone: user.phone,
        fullName: user.fullName,
        status: user.status as UserStatus,
        roles,
      },
    };
  }

  async refresh(rawRefreshToken: string, ctx: RequestContextMeta): Promise<AuthTokenPairResponse> {
    const tokenHash = this.tokenService.hashToken(rawRefreshToken);
    const now = new Date();

    const outcome = await this.db.transaction(async (tx) => {
      const [tokenRow] = await tx
        .select()
        .from(schema.refreshTokens)
        .where(eq(schema.refreshTokens.tokenHash, tokenHash))
        .for('update')
        .limit(1);

      if (!tokenRow) {
        return { kind: 'INVALID' as const };
      }

      // Reuse detection: if an already used or revoked refresh token is presented, revoke the entire family & session
      if (tokenRow.usedAt !== null || tokenRow.revokedAt !== null) {
        await tx
          .update(schema.refreshTokens)
          .set({ revokedAt: now })
          .where(
            and(
              eq(schema.refreshTokens.familyId, tokenRow.familyId),
              isNull(schema.refreshTokens.revokedAt),
            ),
          );

        await tx
          .update(schema.authSessions)
          .set({
            revokedAt: now,
            revocationReason: 'REFRESH_TOKEN_REUSE_DETECTED',
            updatedAt: now,
          })
          .where(
            and(
              eq(schema.authSessions.id, tokenRow.sessionId),
              isNull(schema.authSessions.revokedAt),
            ),
          );

        await this.auditService.record(
          {
            actorUserId: tokenRow.userId,
            action: 'REFRESH_TOKEN_REUSE_DETECTED',
            targetType: 'auth_session',
            targetId: tokenRow.sessionId,
            correlationId: ctx.correlationId,
            ipAddress: ctx.ipAddress,
            userAgent: ctx.userAgent,
            metadata: { familyId: tokenRow.familyId },
          },
          tx,
        );

        return { kind: 'REUSE_DETECTED' as const };
      }

      if (tokenRow.expiresAt <= now) {
        await tx
          .update(schema.refreshTokens)
          .set({ revokedAt: now })
          .where(eq(schema.refreshTokens.id, tokenRow.id));
        return { kind: 'EXPIRED' as const };
      }

      const [sessionRow] = await tx
        .select()
        .from(schema.authSessions)
        .where(eq(schema.authSessions.id, tokenRow.sessionId))
        .for('update')
        .limit(1);

      if (!sessionRow || sessionRow.revokedAt !== null || sessionRow.expiresAt <= now) {
        return { kind: 'SESSION_REVOKED' as const };
      }

      const [user] = await tx
        .select()
        .from(schema.users)
        .where(and(eq(schema.users.id, tokenRow.userId), isNull(schema.users.deletedAt)))
        .limit(1);

      if (!user || user.status === 'SUSPENDED' || user.status === 'DEACTIVATED') {
        await tx
          .update(schema.authSessions)
          .set({ revokedAt: now, revocationReason: 'USER_DISABLED', updatedAt: now })
          .where(eq(schema.authSessions.id, sessionRow.id));
        return { kind: 'ACCOUNT_DISABLED' as const };
      }

      const nextPair = this.tokenService.generateOpaqueRefreshToken();
      const refreshExpiresAt = new Date(now.getTime() + this.env.JWT_REFRESH_TTL_SECONDS * 1000);

      const [insertedNext] = await tx
        .insert(schema.refreshTokens)
        .values({
          sessionId: sessionRow.id,
          userId: user.id,
          tokenHash: nextPair.tokenHash,
          familyId: tokenRow.familyId,
          parentTokenId: tokenRow.id,
          expiresAt: refreshExpiresAt,
        })
        .returning();

      if (!insertedNext) {
        throw new Error('Failed to rotate refresh token');
      }

      await tx
        .update(schema.refreshTokens)
        .set({
          usedAt: now,
          replacedByTokenId: insertedNext.id,
        })
        .where(eq(schema.refreshTokens.id, tokenRow.id));

      const mfaVerified = Boolean(sessionRow.mfaVerifiedAt);
      const access = this.tokenService.signAccessToken({
        userId: user.id,
        sessionId: sessionRow.id,
        realm: sessionRow.realm as AuthRealm,
        mfaVerified,
      });

      await this.auditService.record(
        {
          actorUserId: user.id,
          actorRealm: sessionRow.realm as AuthRealm,
          action: 'AUTH_REFRESH',
          targetType: 'auth_session',
          targetId: sessionRow.id,
          realm: sessionRow.realm as AuthRealm,
          correlationId: ctx.correlationId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
        },
        tx,
      );

      return {
        kind: 'OK' as const,
        user,
        realm: sessionRow.realm as AuthRealm,
        mfaVerified,
        accessToken: access.token,
        expiresInSeconds: access.expiresInSeconds,
        refreshToken: nextPair.rawToken,
      };
    });

    if (outcome.kind === 'REUSE_DETECTED') {
      throw new UnauthorizedException({
        code: 'TOKEN_REUSE_DETECTED',
        message: 'Refresh token reuse detected; session family revoked',
      });
    }
    if (outcome.kind === 'ACCOUNT_DISABLED') {
      throw new ForbiddenException({
        code: 'ACCOUNT_DISABLED',
        message: 'Account is disabled',
      });
    }
    if (outcome.kind !== 'OK') {
      throw new UnauthorizedException({
        code: 'INVALID_REFRESH_TOKEN',
        message: 'Refresh token is invalid, expired, or revoked',
      });
    }

    const roles = await this.loadUserRolesForResponse(outcome.user.id, outcome.realm);

    return {
      accessToken: outcome.accessToken,
      refreshToken: outcome.refreshToken,
      expiresInSeconds: outcome.expiresInSeconds,
      realm: outcome.realm,
      mfaRequired: outcome.realm === 'admin',
      mfaVerified: outcome.mfaVerified,
      user: {
        id: outcome.user.id,
        email: outcome.user.email,
        phone: outcome.user.phone,
        fullName: outcome.user.fullName,
        status: outcome.user.status as UserStatus,
        roles,
      },
    };
  }

  async logout(
    principal: AuthenticatedPrincipal,
    dto: LogoutRequest,
    ctx: RequestContextMeta,
  ): Promise<{ revokedSessions: number }> {
    const now = new Date();
    const revokedSessions = await this.db.transaction(async (tx) => {
      const targetSessions = dto.allSessions
        ? await tx
            .update(schema.authSessions)
            .set({ revokedAt: now, revocationReason: 'USER_LOGOUT_ALL', updatedAt: now })
            .where(
              and(
                eq(schema.authSessions.userId, principal.userId),
                eq(schema.authSessions.realm, principal.realm),
                isNull(schema.authSessions.revokedAt),
              ),
            )
            .returning({ id: schema.authSessions.id })
        : await tx
            .update(schema.authSessions)
            .set({ revokedAt: now, revocationReason: 'USER_LOGOUT', updatedAt: now })
            .where(
              and(
                eq(schema.authSessions.id, principal.sessionId),
                isNull(schema.authSessions.revokedAt),
              ),
            )
            .returning({ id: schema.authSessions.id });

      const sessionIds = targetSessions.map((s) => s.id);
      if (sessionIds.length > 0) {
        await tx
          .update(schema.refreshTokens)
          .set({ revokedAt: now })
          .where(
            and(
              inArray(schema.refreshTokens.sessionId, sessionIds),
              isNull(schema.refreshTokens.revokedAt),
            ),
          );
      }

      await this.auditService.record(
        {
          actorUserId: principal.userId,
          actorRealm: principal.realm,
          action: 'AUTH_LOGOUT',
          targetType: 'auth_session',
          targetId: principal.sessionId,
          realm: principal.realm,
          correlationId: ctx.correlationId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: { allSessions: dto.allSessions, count: sessionIds.length },
        },
        tx,
      );

      return sessionIds.length;
    });

    return { revokedSessions };
  }

  async requestOtp(dto: OtpRequest, ctx: RequestContextMeta) {
    const destination =
      dto.channel === 'email' ? dto.destination.trim().toLowerCase() : dto.destination.trim();

    const [matchingUser] = await this.db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(
        and(
          isNull(schema.users.deletedAt),
          dto.channel === 'email'
            ? eq(schema.users.email, destination)
            : eq(schema.users.phone, destination),
        ),
      )
      .limit(1);

    const rawCode = String(randomInt(100000, 1000000));
    const codeHash = this.tokenService.hashToken(rawCode);
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000);
    const challengeId = randomUUID();

    await this.db.insert(schema.otpChallenges).values({
      id: challengeId,
      userId: matchingUser?.id ?? null,
      realm: dto.realm,
      channel: dto.channel,
      destination,
      purpose: dto.purpose,
      codeHash,
      expiresAt,
    });

    const dispatched = await this.otpProvider.dispatch({
      challengeId,
      channel: dto.channel,
      destination,
      realm: dto.realm,
      purpose: dto.purpose,
      code: rawCode,
    });

    await this.auditService.record({
      actorUserId: matchingUser?.id ?? null,
      actorRealm: dto.realm,
      action: 'OTP_REQUESTED',
      targetType: 'otp_challenge',
      targetId: challengeId,
      realm: dto.realm,
      correlationId: ctx.correlationId,
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
      metadata: { channel: dto.channel, purpose: dto.purpose, provider: dispatched.provider },
    });

    return {
      challengeId,
      expiresAt: expiresAt.toISOString(),
      provider: dispatched.provider,
    };
  }

  async verifyOtp(dto: OtpVerify, ctx: RequestContextMeta) {
    const now = new Date();

    // A5: Use transaction with SELECT FOR UPDATE to prevent concurrent consumption
    return this.db.transaction(async (tx) => {
      const [challenge] = await tx
        .select()
        .from(schema.otpChallenges)
        .where(eq(schema.otpChallenges.id, dto.challengeId))
        .for('update')
        .limit(1);

      if (!challenge || challenge.realm !== dto.realm) {
        throw new UnauthorizedException({
          code: 'OTP_INVALID',
          message: 'OTP challenge not found for realm',
        });
      }

      if (challenge.consumedAt || challenge.expiresAt <= now) {
        throw new UnauthorizedException({
          code: 'OTP_EXPIRED_OR_CONSUMED',
          message: 'OTP challenge is expired or already consumed',
        });
      }

      if (challenge.attempts >= challenge.maxAttempts) {
        throw new ForbiddenException({
          code: 'OTP_MAX_ATTEMPTS',
          message: 'Maximum OTP verification attempts exceeded',
        });
      }

      const candidateHash = this.tokenService.hashToken(dto.code);
      const match = timingSafeEqual(
        Buffer.from(candidateHash, 'utf8'),
        Buffer.from(challenge.codeHash, 'utf8'),
      );

      if (!match) {
        await tx
          .update(schema.otpChallenges)
          .set({ attempts: challenge.attempts + 1 })
          .where(eq(schema.otpChallenges.id, challenge.id));

        await this.auditService.record({
          actorUserId: challenge.userId,
          actorRealm: dto.realm,
          action: 'OTP_VERIFY_FAILED',
          targetType: 'otp_challenge',
          targetId: challenge.id,
          realm: dto.realm,
          correlationId: ctx.correlationId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
        }, tx);

        throw new UnauthorizedException({
          code: 'OTP_INVALID_CODE',
          message: 'Invalid OTP code',
        });
      }

      // Successful verification - mark as consumed atomically
      await tx
        .update(schema.otpChallenges)
        .set({ consumedAt: now, attempts: challenge.attempts + 1 })
        .where(eq(schema.otpChallenges.id, challenge.id));

      if (challenge.purpose === 'verify_contact' && challenge.userId) {
        await tx
          .update(schema.users)
          .set({
            status: 'ACTIVE',
            verifiedAt: now,
            updatedAt: now,
          })
          .where(
            and(
              eq(schema.users.id, challenge.userId),
              eq(schema.users.status, 'PENDING_VERIFICATION'),
            ),
          );
      }

      await this.auditService.record({
        actorUserId: challenge.userId,
        actorRealm: dto.realm,
        action: 'OTP_VERIFIED',
        targetType: 'otp_challenge',
        targetId: challenge.id,
        realm: dto.realm,
        correlationId: ctx.correlationId,
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
        metadata: { purpose: challenge.purpose },
      }, tx);

      return { verified: true, purpose: challenge.purpose };
    });
  }

  async confirmAccountRecovery(dto: AccountRecoveryConfirm, ctx: RequestContextMeta) {
    const now = new Date();

    // A5: Use transaction with SELECT FOR UPDATE for consistent verification
    return this.db.transaction(async (tx) => {
      const [challenge] = await tx
        .select()
        .from(schema.otpChallenges)
        .where(eq(schema.otpChallenges.id, dto.challengeId))
        .for('update')
        .limit(1);

      if (
        !challenge ||
        challenge.realm !== dto.realm ||
        challenge.purpose !== 'password_reset' ||
        !challenge.userId ||
        challenge.consumedAt ||
        challenge.expiresAt <= now
      ) {
        throw new UnauthorizedException({
          code: 'RECOVERY_CHALLENGE_INVALID',
          message: 'Recovery challenge is invalid or expired',
        });
      }

      if (challenge.attempts >= challenge.maxAttempts) {
        throw new ForbiddenException({
          code: 'OTP_MAX_ATTEMPTS',
          message: 'Maximum OTP attempts exceeded',
        });
      }

      const candidateHash = this.tokenService.hashToken(dto.code);
      const match = timingSafeEqual(
        Buffer.from(candidateHash, 'utf8'),
        Buffer.from(challenge.codeHash, 'utf8'),
      );

      if (!match) {
        await tx
          .update(schema.otpChallenges)
          .set({ attempts: challenge.attempts + 1 })
          .where(eq(schema.otpChallenges.id, challenge.id));

        await this.auditService.record({
          actorUserId: challenge.userId,
          actorRealm: dto.realm,
          action: 'OTP_VERIFY_FAILED',
          targetType: 'otp_challenge',
          targetId: challenge.id,
          realm: dto.realm,
          correlationId: ctx.correlationId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
        }, tx);

        throw new UnauthorizedException({
          code: 'OTP_INVALID_CODE',
          message: 'Invalid recovery code',
        });
      }

      const newPasswordHash = await this.passwordService.hashPassword(dto.newPassword);
      const userId = challenge.userId;

      // Mark challenge as consumed atomically
      await tx
        .update(schema.otpChallenges)
        .set({ consumedAt: now, attempts: challenge.attempts + 1 })
        .where(eq(schema.otpChallenges.id, challenge.id));

      await tx
        .update(schema.users)
        .set({ passwordHash: newPasswordHash, updatedAt: now })
        .where(eq(schema.users.id, userId));

      await tx
        .update(schema.authSessions)
        .set({ revokedAt: now, revocationReason: 'PASSWORD_RESET', updatedAt: now })
        .where(and(eq(schema.authSessions.userId, userId), isNull(schema.authSessions.revokedAt)));

      await tx
        .update(schema.refreshTokens)
        .set({ revokedAt: now })
        .where(
          and(eq(schema.refreshTokens.userId, userId), isNull(schema.refreshTokens.revokedAt)),
        );

      await this.auditService.record(
        {
          actorUserId: userId,
          actorRealm: dto.realm,
          action: 'ACCOUNT_RECOVERY_COMPLETED',
          targetType: 'user',
          targetId: userId,
          realm: dto.realm,
          correlationId: ctx.correlationId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
        },
        tx,
      );

      return { recovered: true };
    });
  }

  async enrolAdminMfa(principal: AuthenticatedPrincipal, ctx: RequestContextMeta) {
    if (principal.realm !== 'admin') {
      throw new ForbiddenException({
        code: 'REALM_FORBIDDEN',
        message: 'MFA enrollment endpoint is restricted to admin realm',
      });
    }

    const now = new Date();

    // Check for existing enrollment and enforce re-enrollment protection
    const [existingEnrollment] = await this.db
      .select()
      .from(schema.adminMfaEnrollments)
      .where(eq(schema.adminMfaEnrollments.userId, principal.userId))
      .limit(1);

    if (existingEnrollment && existingEnrollment.status === 'ENABLED') {
      // Re-enrollment requires verified MFA on the current session
      if (!principal.mfaVerified) {
        await this.auditService.record({
          actorUserId: principal.userId,
          actorRealm: principal.realm,
          action: 'ADMIN_MFA_REENROL_BLOCKED',
          targetType: 'admin_mfa_enrollment',
          targetId: principal.userId,
          realm: 'admin',
          correlationId: ctx.correlationId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: { reason: 'mfa_not_verified_on_session' },
        });
        throw new ForbiddenException({
          code: 'MFA_REENROL_REQUIRES_VERIFIED_FACTOR',
          message: 'Re-enrollment requires a verified MFA factor on the current session. Use a separate authorized recovery process for lost factors.',
        });
      }

      // Verify possession of existing factor before allowing re-enrollment
      // The principal.mfaVerified already confirms this for the session
      // Proceed with replacement within a transaction
    }

    const secret = this.tokenService.generateBase32Secret();
    const encryptedSecret = this.tokenService.encryptMfaSecret(secret);
    const recoveryCodes = Array.from({ length: 8 }, () => randomBytes(5).toString('hex'));
    const recoveryCodeHashes = recoveryCodes.map((c) => this.tokenService.hashToken(c));

    await this.db.transaction(async (tx) => {
      if (existingEnrollment && existingEnrollment.status === 'ENABLED') {
        // Archive the previous enrollment record before replacement
        await this.auditService.record(
          {
            actorUserId: principal.userId,
            actorRealm: principal.realm,
            action: 'ADMIN_MFA_REENROLLED',
            targetType: 'admin_mfa_enrollment',
            targetId: principal.userId,
            realm: 'admin',
            correlationId: ctx.correlationId,
            ipAddress: ctx.ipAddress,
            userAgent: ctx.userAgent,
            metadata: {
              previousEnrollmentId: existingEnrollment.id,
              previousStatus: existingEnrollment.status,
              previousEnrolledAt: existingEnrollment.enrolledAt,
              previousVerifiedAt: existingEnrollment.verifiedAt,
            },
          },
          tx,
        );
      }

      await tx
        .insert(schema.adminMfaEnrollments)
        .values({
          userId: principal.userId,
          totpSecretEncrypted: encryptedSecret,
          recoveryCodeHashes,
          status: 'PENDING',
          enrolledAt: now,
        })
        .onConflictDoUpdate({
          target: schema.adminMfaEnrollments.userId,
          set: {
            totpSecretEncrypted: encryptedSecret,
            recoveryCodeHashes,
            status: 'PENDING',
            verifiedAt: null,
            enrolledAt: now,
            updatedAt: now,
          },
        });
    });

    await this.auditService.record({
      actorUserId: principal.userId,
      actorRealm: principal.realm,
      action: 'ADMIN_MFA_ENROLLED',
      targetType: 'admin_mfa_enrollment',
      targetId: principal.userId,
      realm: 'admin',
      correlationId: ctx.correlationId,
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
      metadata: { reenrollment: !!existingEnrollment && existingEnrollment.status === 'ENABLED' },
    });

    const label = principal.email ?? principal.phone ?? principal.userId;
    return {
      status: 'PENDING',
      otpauthUri: this.tokenService.buildOtpAuthUri(label, secret),
      manualEntryKey: secret,
      recoveryCodes,
    };
  }

  async verifyAdminMfa(principal: AuthenticatedPrincipal, code: string, ctx: RequestContextMeta) {
    if (principal.realm !== 'admin') {
      throw new ForbiddenException({
        code: 'REALM_FORBIDDEN',
        message: 'MFA verification is restricted to admin realm',
      });
    }

    const [enrollment] = await this.db
      .select()
      .from(schema.adminMfaEnrollments)
      .where(eq(schema.adminMfaEnrollments.userId, principal.userId))
      .limit(1);

    if (!enrollment || enrollment.status === 'DISABLED') {
      throw new BadRequestException({
        code: 'MFA_NOT_ENROLLED',
        message: 'Admin MFA must be enrolled before verification',
      });
    }

    const plainSecret = this.tokenService.decryptMfaSecret(enrollment.totpSecretEncrypted);
    const valid = this.tokenService.verifyTotpCode(plainSecret, code);

    if (!valid) {
      await this.auditService.record({
        actorUserId: principal.userId,
        actorRealm: principal.realm,
        action: 'ADMIN_MFA_VERIFY_FAILED',
        targetType: 'auth_session',
        targetId: principal.sessionId,
        realm: 'admin',
        correlationId: ctx.correlationId,
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
      });
      throw new UnauthorizedException({
        code: 'INVALID_MFA_CODE',
        message: 'Invalid TOTP verification code',
      });
    }

    const now = new Date();
    await this.db.transaction(async (tx) => {
      if (enrollment.status !== 'ENABLED') {
        await tx
          .update(schema.adminMfaEnrollments)
          .set({ status: 'ENABLED', verifiedAt: now, updatedAt: now })
          .where(eq(schema.adminMfaEnrollments.id, enrollment.id));
      }

      await tx
        .update(schema.authSessions)
        .set({ mfaVerifiedAt: now, updatedAt: now })
        .where(eq(schema.authSessions.id, principal.sessionId));

      await this.auditService.record(
        {
          actorUserId: principal.userId,
          actorRealm: principal.realm,
          action: 'ADMIN_MFA_VERIFIED',
          targetType: 'auth_session',
          targetId: principal.sessionId,
          realm: 'admin',
          correlationId: ctx.correlationId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
        },
        tx,
      );
    });

    const elevatedAccess = this.tokenService.signAccessToken({
      userId: principal.userId,
      sessionId: principal.sessionId,
      realm: 'admin',
      mfaVerified: true,
    });

    return {
      mfaVerified: true,
      accessToken: elevatedAccess.token,
      expiresInSeconds: elevatedAccess.expiresInSeconds,
    };
  }

  async getMe(principal: AuthenticatedPrincipal) {
    return {
      id: principal.userId,
      email: principal.email,
      phone: principal.phone,
      fullName: principal.fullName,
      status: principal.status,
      realm: principal.realm,
      mfaVerified: principal.mfaVerified,
      roles: principal.roles,
    };
  }

  async updateMe(principal: AuthenticatedPrincipal, dto: UpdateMe, ctx: RequestContextMeta) {
    const now = new Date();
    const [updated] = await this.db
      .update(schema.users)
      .set({
        ...(dto.fullName !== undefined ? { fullName: dto.fullName.trim() } : {}),
        ...(dto.phone !== undefined ? { phone: dto.phone.trim() } : {}),
        updatedAt: now,
      })
      .where(eq(schema.users.id, principal.userId))
      .returning();

    if (!updated) {
      throw new NotFoundException({ code: 'ACCOUNT_NOT_FOUND', message: 'User not found' });
    }

    await this.auditService.record({
      actorUserId: principal.userId,
      actorRealm: principal.realm,
      action: 'USER_PROFILE_UPDATED',
      targetType: 'user',
      targetId: principal.userId,
      realm: principal.realm,
      correlationId: ctx.correlationId,
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
    });

    return {
      id: updated.id,
      email: updated.email,
      phone: updated.phone,
      fullName: updated.fullName,
      status: updated.status,
    };
  }

  async getVendorSummary(vendorId: string) {
    const [vendor] = await this.db
      .select()
      .from(schema.vendors)
      .where(eq(schema.vendors.id, vendorId))
      .limit(1);

    if (!vendor) {
      throw new NotFoundException({ code: 'VENDOR_NOT_FOUND', message: 'Vendor not found' });
    }
    return vendor;
  }

  async getLocationContext(locationId: string) {
    const [loc] = await this.db
      .select()
      .from(schema.locations)
      .where(eq(schema.locations.id, locationId))
      .limit(1);

    if (!loc) {
      throw new NotFoundException({ code: 'LOCATION_NOT_FOUND', message: 'Location not found' });
    }
    return loc;
  }

  async assignRole(
    actor: AuthenticatedPrincipal,
    targetUserId: string,
    dto: AssignRole,
    ctx: RequestContextMeta,
  ) {
    if (actor.userId === targetUserId) {
      throw new ForbiddenException({
        code: 'SELF_ESCALATION_FORBIDDEN',
        message: 'Users cannot assign roles to themselves',
      });
    }

    const actorIsSuperAdmin = actor.roles.some((r) => r.roleKey === 'super_admin');
    if (dto.roleKey === 'super_admin' && !actorIsSuperAdmin) {
      throw new ForbiddenException({
        code: 'PRIVILEGE_ESCALATION_DENIED',
        message: 'Only a super_admin can assign the super_admin role',
      });
    }

    const [targetUser] = await this.db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(and(eq(schema.users.id, targetUserId), isNull(schema.users.deletedAt)))
      .limit(1);

    if (!targetUser) {
      throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'Target user not found' });
    }

    const [roleDef] = await this.db
      .select()
      .from(schema.roles)
      .where(eq(schema.roles.key, dto.roleKey))
      .limit(1);

    if (!roleDef || roleDef.realm !== dto.realm) {
      throw new BadRequestException({
        code: 'ROLE_REALM_MISMATCH',
        message: `Role "${dto.roleKey}" does not belong to realm "${dto.realm}"`,
      });
    }

    const [created] = await this.db.transaction(async (tx) => {
      const inserted = await tx
        .insert(schema.userRoleAssignments)
        .values({
          userId: targetUserId,
          realm: dto.realm,
          roleKey: dto.roleKey,
          scopeType: dto.scopeType,
          scopeId: dto.scopeId ?? null,
          attributes: dto.attributes ?? null,
          grantedBy: actor.userId,
        })
        .returning();

      await this.auditService.record(
        {
          actorUserId: actor.userId,
          actorRealm: actor.realm,
          action: 'ADMIN_ROLE_ASSIGNED',
          targetType: 'user_role_assignment',
          targetId: inserted[0]?.id ?? null,
          realm: dto.realm,
          vendorId: dto.scopeType === 'VENDOR' ? (dto.scopeId ?? null) : null,
          correlationId: ctx.correlationId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: {
            targetUserId,
            roleKey: dto.roleKey,
            scopeType: dto.scopeType,
            reason: dto.reason,
          },
        },
        tx,
      );

      return inserted;
    });

    return created;
  }

  async updateUserLifecycle(
    actor: AuthenticatedPrincipal,
    targetUserId: string,
    dto: UpdateLifecycle,
    ctx: RequestContextMeta,
  ) {
    if (actor.userId === targetUserId && dto.status !== 'ACTIVE') {
      throw new ForbiddenException({
        code: 'SELF_LIFECYCLE_FORBIDDEN',
        message: 'Admins cannot suspend or deactivate their own active account',
      });
    }

    const now = new Date();
    const updated = await this.db.transaction(async (tx) => {
      const [userRow] = await tx
        .update(schema.users)
        .set({ status: dto.status, updatedAt: now })
        .where(and(eq(schema.users.id, targetUserId), isNull(schema.users.deletedAt)))
        .returning();

      if (!userRow) {
        throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'User not found' });
      }

      if (dto.status === 'SUSPENDED' || dto.status === 'DEACTIVATED') {
        await tx
          .update(schema.authSessions)
          .set({
            revokedAt: now,
            revocationReason: `ACCOUNT_${dto.status}`,
            updatedAt: now,
          })
          .where(
            and(
              eq(schema.authSessions.userId, targetUserId),
              isNull(schema.authSessions.revokedAt),
            ),
          );

        await tx
          .update(schema.refreshTokens)
          .set({ revokedAt: now })
          .where(
            and(
              eq(schema.refreshTokens.userId, targetUserId),
              isNull(schema.refreshTokens.revokedAt),
            ),
          );
      }

      await this.auditService.record(
        {
          actorUserId: actor.userId,
          actorRealm: actor.realm,
          action: 'ADMIN_USER_LIFECYCLE_UPDATED',
          targetType: 'user',
          targetId: targetUserId,
          correlationId: ctx.correlationId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: { newStatus: dto.status, reason: dto.reason },
        },
        tx,
      );

      return userRow;
    });

    return {
      id: updated.id,
      status: updated.status,
      updatedAt: updated.updatedAt,
    };
  }

  async evaluateRefundApprovalAbac(
    actor: AuthenticatedPrincipal,
    dto: AbacRefundApprovalCheck,
    ctx: RequestContextMeta,
  ) {
    const isUnrestrictedAdmin = actor.roles.some(
      (r) => r.roleKey === 'super_admin' || r.roleKey === 'finance_admin',
    );

    let maxAllowedPaise: number | null = null;
    let permitted = isUnrestrictedAdmin;

    if (!permitted) {
      for (const role of actor.roles) {
        if (role.roleKey === 'support_agent') {
          const cap = role.attributes?.maxRefundPaise;
          if (typeof cap === 'number' && Number.isInteger(cap) && cap > 0) {
            maxAllowedPaise = maxAllowedPaise === null ? cap : Math.max(maxAllowedPaise, cap);
            if (dto.amountPaise <= cap) {
              permitted = true;
            }
          }
        }
      }
    }

    await this.auditService.record({
      actorUserId: actor.userId,
      actorRealm: actor.realm,
      action: permitted ? 'ABAC_REFUND_POLICY_ALLOWED' : 'ABAC_REFUND_POLICY_DENIED',
      targetType: 'refund_policy_check',
      targetId: dto.orderId,
      realm: actor.realm,
      correlationId: ctx.correlationId,
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
      metadata: { amountPaise: dto.amountPaise, maxAllowedPaise, permitted },
    });

    if (!permitted) {
      throw new ForbiddenException({
        code: 'ABAC_LIMIT_EXCEEDED',
        message: 'Requested refund exceeds your attribute-based approval authority',
      });
    }

    return {
      permitted: true,
      amountPaise: dto.amountPaise,
      maxAllowedPaise,
    };
  }

  private async issueSessionAndTokenPair(
    tx: PhilpzoDatabase,
    userId: string,
    realm: AuthRealm,
    mfaVerified: boolean,
    deviceMetadata: Record<string, unknown>,
  ) {
    const now = new Date();
    const refreshExpiresAt = new Date(now.getTime() + this.env.JWT_REFRESH_TTL_SECONDS * 1000);
    const familyId = randomUUID();

    const [session] = await tx
      .insert(schema.authSessions)
      .values({
        userId,
        realm,
        mfaVerifiedAt: mfaVerified ? now : null,
        expiresAt: refreshExpiresAt,
        deviceMetadata,
      })
      .returning();

    if (!session) {
      throw new Error('Failed to create auth session');
    }

    const refreshPair = this.tokenService.generateOpaqueRefreshToken();
    await tx.insert(schema.refreshTokens).values({
      sessionId: session.id,
      userId,
      tokenHash: refreshPair.tokenHash,
      familyId,
      expiresAt: refreshExpiresAt,
    });

    const access = this.tokenService.signAccessToken({
      userId,
      sessionId: session.id,
      realm,
      mfaVerified,
    });

    return {
      sessionId: session.id,
      accessToken: access.token,
      expiresInSeconds: access.expiresInSeconds,
      rawRefreshToken: refreshPair.rawToken,
    };
  }

  private async loadUserRolesForResponse(userId: string, realm: AuthRealm) {
    const now = new Date();
    const assignments = await this.db
      .select()
      .from(schema.userRoleAssignments)
      .where(
        and(
          eq(schema.userRoleAssignments.userId, userId),
          eq(schema.userRoleAssignments.realm, realm),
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

    const permsMap = new Map<string, PermissionKey[]>();
    for (const row of permRows) {
      const list = permsMap.get(row.roleKey) ?? [];
      list.push(row.permissionKey as PermissionKey);
      permsMap.set(row.roleKey, list);
    }

    return assignments.map((a) => ({
      roleKey: a.roleKey as RoleKey,
      scopeType: a.scopeType as ScopeType,
      scopeId: a.scopeId,
      permissions: permsMap.get(a.roleKey) ?? [],
    }));
  }
}
