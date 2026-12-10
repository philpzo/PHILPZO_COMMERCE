import type { INestApplication } from '@nestjs/common';
import { schema, type PhilpzoDatabase } from '@philpzo/database';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createConfiguredApp } from '../src/app.factory';
import { DRIZZLE_DB } from '../src/infra/database.module';
import { PasswordService } from '../src/modules/identity/crypto/password.service';
import { TokenService } from '../src/modules/identity/crypto/token.service';
import { ConfiguredOtpProvider } from '../src/modules/identity/otp/otp-provider';

describe('Phase 2 Security, Auth, MFA, RBAC/ABAC & Tenancy Integration Suite', () => {
  let app: INestApplication;
  let db: PhilpzoDatabase;
  let passwordService: PasswordService;
  let tokenService: TokenService;
  let otpProvider: ConfiguredOtpProvider;

  beforeAll(async () => {
    const built = await createConfiguredApp();
    app = built.app;
    await app.init();
    db = app.get<PhilpzoDatabase>(DRIZZLE_DB);
    passwordService = app.get(PasswordService);
    tokenService = app.get(TokenService);
    otpProvider = app.get(ConfiguredOtpProvider);
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('covers all 15 Phase 2 identity, token, MFA, RBAC/ABAC, isolation, lifecycle & audit gates', async () => {
    const suffix = Date.now();
    const customerEmail = `cust-${suffix}@philpzo.test`;
    const vendorAEmail = `vendora-${suffix}@philpzo.test`;
    const vendorBEmail = `vendorb-${suffix}@philpzo.test`;
    const adminEmail = `superadmin-${suffix}@philpzo.test`;
    const supportEmail = `support-${suffix}@philpzo.test`;
    const auditorEmail = `auditor-${suffix}@philpzo.test`;
    const opsEmail = `ops-${suffix}@philpzo.test`;

    // 8. Privilege escalation: reject public admin self-registration
    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: `evil-${suffix}@philpzo.test`,
        password: 'StrongPassword!123',
        realm: 'admin',
        fullName: 'Evil Attacker',
      })
      .expect(400);

    // 1. Register customer & Vendor A & Vendor B
    const custReg = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: customerEmail,
        password: 'StrongPassword!123',
        realm: 'customer',
        fullName: 'Customer One',
      })
      .expect(201);

    const vendorAReg = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: vendorAEmail,
        password: 'StrongPassword!123',
        realm: 'vendor',
        fullName: 'Vendor A Owner',
        vendorDisplayName: 'Vendor A Store',
      })
      .expect(201);

    const vendorBReg = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: vendorBEmail,
        password: 'StrongPassword!123',
        realm: 'vendor',
        fullName: 'Vendor B Owner',
        vendorDisplayName: 'Vendor B Store',
      })
      .expect(201);

    const vendorAId = vendorAReg.body.data.user.roles[0].scopeId as string;
    const vendorBId = vendorBReg.body.data.user.roles[0].scopeId as string;
    const customerToken = custReg.body.data.accessToken as string;
    const customerRefresh1 = custReg.body.data.refreshToken as string;
    const vendorAToken = vendorAReg.body.data.accessToken as string;

    // 7. Unauthorized access without Bearer token
    await request(app.getHttpServer()).get('/api/v1/me').expect(401);

    // 2. Invalid credentials rejected
    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ identifier: customerEmail, password: 'WrongPassword!123', realm: 'customer' })
      .expect(401);

    // 3. OTP request & verification activates PENDING_VERIFICATION -> ACTIVE
    const otpReq = await request(app.getHttpServer())
      .post('/api/v1/auth/otp/request')
      .send({
        channel: 'email',
        destination: customerEmail,
        realm: 'customer',
        purpose: 'verify_contact',
      })
      .expect(200);

    const challengeId = otpReq.body.data.challengeId as string;
    const devOtpCode = otpProvider.getLastDevCodeForTesting(challengeId)!;
    expect(devOtpCode).toMatch(/^\d{6}$/);

    // Wrong OTP rejected
    await request(app.getHttpServer())
      .post('/api/v1/auth/otp/verify')
      .send({ challengeId, code: '000000', realm: 'customer' })
      .expect(401);

    // Correct OTP succeeds
    await request(app.getHttpServer())
      .post('/api/v1/auth/otp/verify')
      .send({ challengeId, code: devOtpCode, realm: 'customer' })
      .expect(200);

    // 5 & 6. Refresh token rotation & reuse detection
    const rotated = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: customerRefresh1 })
      .expect(200);

    const customerRefresh2 = rotated.body.data.refreshToken as string;
    expect(customerRefresh2).not.toBe(customerRefresh1);

    // Reusing old customerRefresh1 triggers reuse detection and revokes entire session family
    const reuseRes = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: customerRefresh1 })
      .expect(401);
    expect(reuseRes.body.error.code).toBe('TOKEN_REUSE_DETECTED');

    // Even customerRefresh2 from the same family is now revoked
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: customerRefresh2 })
      .expect(401);

    // And existing access token for that revoked session is immediately rejected
    await request(app.getHttpServer())
      .get('/api/v1/me')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(401);

    // 4. Fresh login + logout session revocation
    const freshCustLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ identifier: customerEmail, password: 'StrongPassword!123', realm: 'customer' })
      .expect(200);
    const freshCustToken = freshCustLogin.body.data.accessToken as string;

    await request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${freshCustToken}`)
      .send({ allSessions: false })
      .expect(200);

    await request(app.getHttpServer())
      .get('/api/v1/me')
      .set('Authorization', `Bearer ${freshCustToken}`)
      .expect(401);

    // 11. Realm isolation: customer token cannot call vendor or admin routes
    const freshCustLogin2 = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ identifier: customerEmail, password: 'StrongPassword!123', realm: 'customer' })
      .expect(200);
    const custToken2 = freshCustLogin2.body.data.accessToken as string;

    await request(app.getHttpServer())
      .get(`/api/v1/vendor/tenants/${vendorAId}/summary`)
      .set('Authorization', `Bearer ${custToken2}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/admin/audit-logs')
      .set('Authorization', `Bearer ${custToken2}`)
      .expect(403);

    // 12. Vendor-to-vendor isolation (IDOR): Vendor A can read Vendor A, NOT Vendor B
    await request(app.getHttpServer())
      .get(`/api/v1/vendor/tenants/${vendorAId}/summary`)
      .set('Authorization', `Bearer ${vendorAToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .get(`/api/v1/vendor/tenants/${vendorBId}/summary`)
      .set('Authorization', `Bearer ${vendorAToken}`)
      .expect(403);

    // Provision admin, support_agent (ABAC maxRefundPaise = 50000), auditor & store_manager directly in test DB
    const adminHash = await passwordService.hashPassword('AdminStrongPass!123');
    const [adminUser] = await db
      .insert(schema.users)
      .values({
        email: adminEmail,
        fullName: 'Super Admin',
        passwordHash: adminHash,
        status: 'ACTIVE',
      })
      .returning();
    await db.insert(schema.userRoleAssignments).values({
      userId: adminUser!.id,
      realm: 'admin',
      roleKey: 'super_admin',
      scopeType: 'GLOBAL',
    });

    const [supportUser] = await db
      .insert(schema.users)
      .values({
        email: supportEmail,
        fullName: 'Support Agent',
        passwordHash: adminHash,
        status: 'ACTIVE',
      })
      .returning();
    await db.insert(schema.userRoleAssignments).values({
      userId: supportUser!.id,
      realm: 'admin',
      roleKey: 'support_agent',
      scopeType: 'GLOBAL',
      attributes: { maxRefundPaise: 50000 },
    });

    const [auditorUser] = await db
      .insert(schema.users)
      .values({
        email: auditorEmail,
        fullName: 'Read Only Auditor',
        passwordHash: adminHash,
        status: 'ACTIVE',
      })
      .returning();
    await db.insert(schema.userRoleAssignments).values({
      userId: auditorUser!.id,
      realm: 'admin',
      roleKey: 'read_only_auditor',
      scopeType: 'GLOBAL',
    });

    const [storeLoc] = await db
      .insert(schema.locations)
      .values({ code: `STR-${suffix}`, name: 'Test Store', locationType: 'STORE' })
      .returning();
    const [otherLoc] = await db
      .insert(schema.locations)
      .values({ code: `STR2-${suffix}`, name: 'Other Store', locationType: 'STORE' })
      .returning();
    const [opsUser] = await db
      .insert(schema.users)
      .values({
        email: opsEmail,
        fullName: 'Store Manager',
        passwordHash: adminHash,
        status: 'ACTIVE',
      })
      .returning();
    await db.insert(schema.userRoleAssignments).values({
      userId: opsUser!.id,
      realm: 'operations',
      roleKey: 'store_manager',
      scopeType: 'STORE',
      scopeId: storeLoc!.id,
    });

    // Operations location scope check
    const opsLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ identifier: opsEmail, password: 'AdminStrongPass!123', realm: 'operations' })
      .expect(200);
    await request(app.getHttpServer())
      .get(`/api/v1/operations/locations/${storeLoc!.id}/context`)
      .set('Authorization', `Bearer ${opsLogin.body.data.accessToken}`)
      .expect(200);
    await request(app.getHttpServer())
      .get(`/api/v1/operations/locations/${otherLoc!.id}/context`)
      .set('Authorization', `Bearer ${opsLogin.body.data.accessToken}`)
      .expect(403);

    // 13. Admin MFA mandatory before privileged admin endpoints
    const adminLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ identifier: adminEmail, password: 'AdminStrongPass!123', realm: 'admin' })
      .expect(200);
    const unverifiedAdminToken = adminLogin.body.data.accessToken as string;

    const noMfaRes = await request(app.getHttpServer())
      .get('/api/v1/admin/audit-logs')
      .set('Authorization', `Bearer ${unverifiedAdminToken}`)
      .expect(403);
    expect(noMfaRes.body.error.code).toBe('MFA_REQUIRED');

    const enrolRes = await request(app.getHttpServer())
      .post('/api/v1/admin/mfa/enrol')
      .set('Authorization', `Bearer ${unverifiedAdminToken}`)
      .expect(200);
    const totpSecret = enrolRes.body.data.manualEntryKey as string;
    const validTotp = tokenService.generateTotpCode(totpSecret);

    const verifyMfaRes = await request(app.getHttpServer())
      .post('/api/v1/admin/mfa/verify')
      .set('Authorization', `Bearer ${unverifiedAdminToken}`)
      .send({ code: validTotp })
      .expect(200);
    const mfaAdminToken = verifyMfaRes.body.data.accessToken as string;

    // 9. RBAC & 10. ABAC enforcement (support_agent + auditor with MFA verified)
    const supportLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ identifier: supportEmail, password: 'AdminStrongPass!123', realm: 'admin' })
      .expect(200);
    const supportEnrol = await request(app.getHttpServer())
      .post('/api/v1/admin/mfa/enrol')
      .set('Authorization', `Bearer ${supportLogin.body.data.accessToken}`)
      .expect(200);
    const supportMfa = await request(app.getHttpServer())
      .post('/api/v1/admin/mfa/verify')
      .set('Authorization', `Bearer ${supportLogin.body.data.accessToken}`)
      .send({ code: tokenService.generateTotpCode(supportEnrol.body.data.manualEntryKey) })
      .expect(200);
    const supportToken = supportMfa.body.data.accessToken as string;

    // Support agent cannot read audit logs (RBAC)
    await request(app.getHttpServer())
      .get('/api/v1/admin/audit-logs')
      .set('Authorization', `Bearer ${supportToken}`)
      .expect(403);

    // Support agent ABAC refund ceiling: 30000 paise allowed, 75000 paise denied
    const sampleOrderId = '99999999-9999-4999-8999-999999999999';
    await request(app.getHttpServer())
      .post('/api/v1/admin/support/refund-policy-check')
      .set('Authorization', `Bearer ${supportToken}`)
      .send({ amountPaise: 30000, orderId: sampleOrderId })
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/admin/support/refund-policy-check')
      .set('Authorization', `Bearer ${supportToken}`)
      .send({ amountPaise: 75000, orderId: sampleOrderId })
      .expect(403);

    // 14. Account lifecycle: super_admin suspends customer, revoking active sessions
    const custId = custReg.body.data.user.id as string;
    await request(app.getHttpServer())
      .post(`/api/v1/admin/users/${custId}/lifecycle`)
      .set('Authorization', `Bearer ${mfaAdminToken}`)
      .send({ status: 'SUSPENDED', reason: 'Security policy test suspension' })
      .expect(200);

    await request(app.getHttpServer())
      .get('/api/v1/me')
      .set('Authorization', `Bearer ${custToken2}`)
      .expect(401);

    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ identifier: customerEmail, password: 'StrongPassword!123', realm: 'customer' })
      .expect(403);

    // 15. Audit logs readable by MFA-verified admin, append-only enforced, and zero secrets stored
    const auditRes = await request(app.getHttpServer())
      .get('/api/v1/admin/audit-logs?limit=50')
      .set('Authorization', `Bearer ${mfaAdminToken}`)
      .expect(200);

    const actions = (auditRes.body.data.items as Array<{ action: string }>).map((i) => i.action);
    expect(actions).toContain('AUTH_REGISTER');
    expect(actions).toContain('REFRESH_TOKEN_REUSE_DETECTED');
    expect(actions).toContain('ADMIN_MFA_VERIFIED');
    expect(actions).toContain('ADMIN_USER_LIFECYCLE_UPDATED');

    const serializedAudit = JSON.stringify(auditRes.body.data.items);
    expect(serializedAudit).not.toContain('StrongPassword!123');
    expect(serializedAudit).not.toContain(devOtpCode);
    expect(serializedAudit).not.toContain(customerRefresh1);

    // Verify DB append-only trigger prevents UPDATE/DELETE on audit_logs
    const firstAuditId = auditRes.body.data.items[0].id as string;
    await expect(
      db
        .update(schema.auditLogs)
        .set({ action: 'TAMPERED' })
        .where(eq(schema.auditLogs.id, firstAuditId)),
    ).rejects.toThrow();
  });
});
