import type { INestApplication } from '@nestjs/common';
import { schema, type PhilpzoDatabase } from '@philpzo/database';
import { runDemoSeed } from '@philpzo/database/seeds/demo-seed';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createConfiguredApp } from '../src/app.factory';
import { DRIZZLE_DB } from '../src/infra/database.module';
import { generateSyntheticPdfBuffer } from '../src/modules/catalog/media/media-storage.adapter';
import { PasswordService } from '../src/modules/identity/crypto/password.service';
import { TokenService } from '../src/modules/identity/crypto/token.service';

describe('Phase 4 Vendor Ecosystem, Private KYC, Staff RBAC, Offer Moderation & Deterministic Ranking Integration', () => {
  let app: INestApplication;
  let db: PhilpzoDatabase;
  let passwordService: PasswordService;
  let tokenService: TokenService;

  beforeAll(async () => {
    const built = await createConfiguredApp();
    app = built.app;
    await app.init();
    db = app.get<PhilpzoDatabase>(DRIZZLE_DB);
    passwordService = app.get(PasswordService);
    tokenService = app.get(TokenService);
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('enforces full vendor application, KYC S3 security, staff revocation, offer moderation, re-review, lifecycle & deterministic ranking', async () => {
    await runDemoSeed(process.env.DATABASE_URL!);

    const suffix = Date.now();
    const vaEmail = `v4-va-${suffix}@philpzo.test`;
    const vbEmail = `v4-vb-${suffix}@philpzo.test`;
    const custEmail = `v4-cust-${suffix}@philpzo.test`;
    const adminEmail = `v4-admin-${suffix}@philpzo.test`;

    // 1. Register Vendor A, Vendor B, Customer, and MFA-verified Marketplace Admin
    const vaReg = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: vaEmail,
        password: 'VendorStrong!123',
        realm: 'vendor',
        fullName: 'Vendor A Owner',
        vendorDisplayName: `Vendor A Tech ${suffix}`,
      })
      .expect(201);
    const vaToken = vaReg.body.data.accessToken as string;
    const vaVendorId = vaReg.body.data.user.roles[0].scopeId as string;

    const vbReg = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: vbEmail,
        password: 'VendorStrong!123',
        realm: 'vendor',
        fullName: 'Vendor B Owner',
        vendorDisplayName: `Vendor B Tech ${suffix}`,
      })
      .expect(201);
    const vbToken = vbReg.body.data.accessToken as string;
    const vbVendorId = vbReg.body.data.user.roles[0].scopeId as string;

    const custReg = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: custEmail,
        password: 'CustStrong!123',
        realm: 'customer',
        fullName: 'Customer Four',
      })
      .expect(201);
    const custToken = custReg.body.data.accessToken as string;

    const adminHash = await passwordService.hashPassword('AdminStrong!123');
    const [adminUser] = await db
      .insert(schema.users)
      .values({
        email: adminEmail,
        fullName: 'Marketplace Admin Four',
        passwordHash: adminHash,
        status: 'ACTIVE',
      })
      .returning();
    await db.insert(schema.userRoleAssignments).values({
      userId: adminUser!.id,
      realm: 'admin',
      roleKey: 'marketplace_admin',
      scopeType: 'GLOBAL',
    });

    const adminLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ identifier: adminEmail, password: 'AdminStrong!123', realm: 'admin' })
      .expect(200);
    const unverifiedAdminToken = adminLogin.body.data.accessToken as string;

    const enrol = await request(app.getHttpServer())
      .post('/api/v1/admin/mfa/enrol')
      .set('Authorization', `Bearer ${unverifiedAdminToken}`)
      .expect(200);
    const totpCode = tokenService.generateTotpCode(enrol.body.data.manualEntryKey);
    const verify = await request(app.getHttpServer())
      .post('/api/v1/admin/mfa/verify')
      .set('Authorization', `Bearer ${unverifiedAdminToken}`)
      .send({ code: totpCode })
      .expect(200);
    const adminToken = verify.body.data.accessToken as string;

    // 2. Vendor A creates draft application; pending vendor CANNOT create an offer
    const [aetherProduct] = await db
      .select()
      .from(schema.products)
      .where(eq(schema.products.slug, 'demo-aetherphone-s1'))
      .limit(1);
    const [aetherVariant] = await db
      .select()
      .from(schema.productVariants)
      .where(eq(schema.productVariants.sku, 'DEMO-AETH-S1-128-BURG'))
      .limit(1);
    expect(aetherProduct).toBeTruthy();
    expect(aetherVariant).toBeTruthy();

    await request(app.getHttpServer())
      .post('/api/v1/vendor/offers')
      .set('Authorization', `Bearer ${vaToken}`)
      .send({
        productId: aetherProduct!.id,
        productVariantId: aetherVariant!.id,
        sellerSku: `UNAPPROVED-SKU-${suffix}`,
        pricePaise: 3500000,
      })
      .expect(422);

    const appCreateA = await request(app.getHttpServer())
      .post('/api/v1/vendor/applications')
      .set('Authorization', `Bearer ${vaToken}`)
      .send({
        businessDisplayName: `Aether Seller ${suffix}`,
        legalBusinessName: `Aether Seller Pvt Ltd ${suffix}`,
        businessType: 'PRIVATE_LIMITED',
        publicStoreSlug: `aether-seller-${suffix}`,
        contactEmail: `ops-a-${suffix}@philpzo.invalid`,
        contactPhone: '+919800000001',
        businessAddress: {
          line1: '100 Residency Road',
          city: 'Bengaluru',
          state: 'Karnataka',
          postalCode: '560025',
          country: 'IN',
        },
      })
      .expect(201);
    const appAId = appCreateA.body.data.id as string;

    // Cannot submit before uploading private KYC document
    await request(app.getHttpServer())
      .post(`/api/v1/vendor/applications/${appAId}/submit`)
      .set('Authorization', `Bearer ${vaToken}`)
      .expect(422);

    // 3. KYC upload security: reject disallowed MIME & spoofed signature; accept valid PDF to SeaweedFS private bucket
    await request(app.getHttpServer())
      .post(`/api/v1/vendor/applications/${appAId}/kyc/presign`)
      .set('Authorization', `Bearer ${vaToken}`)
      .send({
        documentType: 'BUSINESS_REGISTRATION',
        mimeType: 'text/html',
        sizeBytes: 256,
        declarationAccepted: true,
      })
      .expect(400);

    const presignBadPdf = await request(app.getHttpServer())
      .post(`/api/v1/vendor/applications/${appAId}/kyc/presign`)
      .set('Authorization', `Bearer ${vaToken}`)
      .send({
        documentType: 'BUSINESS_REGISTRATION',
        mimeType: 'application/pdf',
        sizeBytes: 256,
        declarationAccepted: true,
      })
      .expect(201);
    const badDocId = presignBadPdf.body.data.documentId as string;

    await request(app.getHttpServer())
      .put(`/api/v1/vendor/applications/kyc/${badDocId}/upload`)
      .set('Authorization', `Bearer ${vaToken}`)
      .send({ base64: Buffer.from('<html>spoofed-pdf</html>').toString('base64') })
      .expect(422);

    // Presign and upload real PDF directly to SeaweedFS private KYC bucket
    const presignPdfV1 = await request(app.getHttpServer())
      .post(`/api/v1/vendor/applications/${appAId}/kyc/presign`)
      .set('Authorization', `Bearer ${vaToken}`)
      .send({
        documentType: 'BUSINESS_REGISTRATION',
        mimeType: 'application/pdf',
        sizeBytes: 1024,
        declarationAccepted: true,
        notes: 'Synthetic test incorporation PDF fixture',
      })
      .expect(201);
    const docV1Id = presignPdfV1.body.data.documentId as string;
    const presignedKycUrl = presignPdfV1.body.data.presignedPutUrl as string;
    expect(presignedKycUrl).toContain('philpzo-dev-kyc-private');

    const pdfBytes = generateSyntheticPdfBuffer(`VENDOR-A-KYC-V1-${suffix}`);
    const s3Res = await fetch(presignedKycUrl, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/pdf' },
      body: new Uint8Array(pdfBytes),
    });
    expect(s3Res.ok).toBe(true);

    const completeV1 = await request(app.getHttpServer())
      .post(`/api/v1/vendor/applications/kyc/${docV1Id}/complete`)
      .set('Authorization', `Bearer ${vaToken}`)
      .expect(200);
    expect(completeV1.body.data.uploadStatus).toBe('UPLOADED');
    expect(completeV1.body.data.externalVerificationStatus).toBe(
      'NOT_AVAILABLE_EXTERNAL_DEPENDENCY',
    );
    expect(completeV1.body.data.objectKey).toBeUndefined();

    // Private KYC access isolation checks
    await request(app.getHttpServer())
      .get(`/api/v1/vendor/applications/kyc/${docV1Id}/content`)
      .set('Authorization', `Bearer ${vaToken}`)
      .expect(200);
    await request(app.getHttpServer())
      .get(`/api/v1/vendor/applications/kyc/${docV1Id}/content`)
      .set('Authorization', `Bearer ${vbToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .get(`/api/v1/vendor/applications/kyc/${docV1Id}/content`)
      .set('Authorization', `Bearer ${custToken}`)
      .expect(403);
    // KYC object must never be served through public catalog media route
    await request(app.getHttpServer()).get(`/api/v1/catalog/media/${docV1Id}/content`).expect(404);
    await request(app.getHttpServer())
      .get(`/api/v1/admin/vendors/kyc/${docV1Id}/content`)
      .set('Authorization', `Bearer ${unverifiedAdminToken}`)
      .expect(403);

    // 4. Submit -> Under Review -> Request Changes -> Resubmit v2 -> Internal KYC Verify -> Approve
    await request(app.getHttpServer())
      .post(`/api/v1/vendor/applications/${appAId}/submit`)
      .set('Authorization', `Bearer ${vaToken}`)
      .expect(200);

    // Vendor A cannot self-approve application; Vendor B cannot mutate Vendor A's application
    await request(app.getHttpServer())
      .post(`/api/v1/admin/vendors/applications/${appAId}/decision`)
      .set('Authorization', `Bearer ${vaToken}`)
      .send({ decision: 'APPROVED' })
      .expect(403);
    await request(app.getHttpServer())
      .patch(`/api/v1/vendor/applications/${appAId}`)
      .set('Authorization', `Bearer ${vbToken}`)
      .send({ notes: 'IDOR tamper' })
      .expect(403);

    // Move UNDER_REVIEW; cannot APPROVE until KYC doc is VERIFIED_INTERNALLY
    await request(app.getHttpServer())
      .post(`/api/v1/admin/vendors/applications/${appAId}/decision`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'UNDER_REVIEW' })
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/admin/vendors/applications/${appAId}/decision`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'APPROVED' })
      .expect(422);

    // Admin requests changes on KYC doc and application
    await request(app.getHttpServer())
      .post(`/api/v1/admin/vendors/kyc/${docV1Id}/decision`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'NEEDS_CHANGES', reason: 'Re-upload clearer document border fixture' })
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/admin/vendors/applications/${appAId}/decision`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'NEEDS_CHANGES', reason: 'Update KYC certificate upload to v2' })
      .expect(200);

    // Vendor A uploads v2 KYC binary via proxy and resubmits
    const presignPdfV2 = await request(app.getHttpServer())
      .post(`/api/v1/vendor/applications/${appAId}/kyc/presign`)
      .set('Authorization', `Bearer ${vaToken}`)
      .send({
        documentType: 'BUSINESS_REGISTRATION',
        mimeType: 'application/pdf',
        sizeBytes: 1024,
        declarationAccepted: true,
      })
      .expect(201);
    const docV2Id = presignPdfV2.body.data.documentId as string;
    expect(presignPdfV2.body.data.version).toBe(3);

    await request(app.getHttpServer())
      .put(`/api/v1/vendor/applications/kyc/${docV2Id}/upload`)
      .set('Authorization', `Bearer ${vaToken}`)
      .send({ base64: generateSyntheticPdfBuffer(`VENDOR-A-KYC-V2-${suffix}`).toString('base64') })
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/vendor/applications/${appAId}/submit`)
      .set('Authorization', `Bearer ${vaToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/admin/vendors/applications/${appAId}/decision`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'UNDER_REVIEW' })
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/admin/vendors/kyc/${docV2Id}/decision`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'VERIFIED_INTERNALLY', reason: 'Internal review matched v2 fixture' })
      .expect(200);

    const approveA = await request(app.getHttpServer())
      .post(`/api/v1/admin/vendors/applications/${appAId}/decision`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'APPROVED' })
      .expect(200);
    expect(approveA.body.data.status).toBe('APPROVED');

    // Verify Vendor A profile & dashboard
    const dashA = await request(app.getHttpServer())
      .get('/api/v1/vendor/dashboard')
      .set('Authorization', `Bearer ${vaToken}`)
      .expect(200);
    expect(dashA.body.data.vendor.status).toBe('APPROVED');
    expect(dashA.body.data.vendor.kycStatus).toBe('APPROVED');
    expect(dashA.body.data.vendor.externalGovKycStatus).toBe('NOT_AVAILABLE_EXTERNAL_DEPENDENCY');

    // Approve Vendor B cleanly as well so two offers can compete deterministically
    const appCreateB = await request(app.getHttpServer())
      .post('/api/v1/vendor/applications')
      .set('Authorization', `Bearer ${vbToken}`)
      .send({
        businessDisplayName: `Bharat Retail ${suffix}`,
        legalBusinessName: `Bharat Retail LLP ${suffix}`,
        businessType: 'LLP',
        publicStoreSlug: `bharat-retail-${suffix}`,
        contactEmail: `ops-b-${suffix}@philpzo.invalid`,
        contactPhone: '+919800000002',
        businessAddress: {
          line1: '42 Anna Salai',
          city: 'Chennai',
          state: 'Tamil Nadu',
          postalCode: '600002',
          country: 'IN',
        },
      })
      .expect(201);
    const appBId = appCreateB.body.data.id as string;
    const presignB = await request(app.getHttpServer())
      .post(`/api/v1/vendor/applications/${appBId}/kyc/presign`)
      .set('Authorization', `Bearer ${vbToken}`)
      .send({
        documentType: 'BUSINESS_REGISTRATION',
        mimeType: 'application/pdf',
        sizeBytes: 512,
        declarationAccepted: true,
      })
      .expect(201);
    const docBId = presignB.body.data.documentId as string;
    await request(app.getHttpServer())
      .put(`/api/v1/vendor/applications/kyc/${docBId}/upload`)
      .set('Authorization', `Bearer ${vbToken}`)
      .send({ base64: generateSyntheticPdfBuffer(`VENDOR-B-KYC-${suffix}`).toString('base64') })
      .expect(200);
    await request(app.getHttpServer())
      .post(`/api/v1/vendor/applications/${appBId}/submit`)
      .set('Authorization', `Bearer ${vbToken}`)
      .expect(200);
    await request(app.getHttpServer())
      .post(`/api/v1/admin/vendors/applications/${appBId}/decision`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'UNDER_REVIEW' })
      .expect(200);
    await request(app.getHttpServer())
      .post(`/api/v1/admin/vendors/kyc/${docBId}/decision`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'VERIFIED_INTERNALLY' })
      .expect(200);
    await request(app.getHttpServer())
      .post(`/api/v1/admin/vendors/applications/${appBId}/decision`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'APPROVED' })
      .expect(200);

    // 5. Staff membership, RBAC enforcement, escalation blocks & immediate revocation
    const offerMgrInvite = await request(app.getHttpServer())
      .post('/api/v1/vendor/memberships')
      .set('Authorization', `Bearer ${vaToken}`)
      .send({
        email: `v4-om-${suffix}@philpzo.test`,
        fullName: 'Offer Manager Staff',
        roleKey: 'vendor_offer_manager',
        temporaryPassword: 'StaffStrong!1234',
      })
      .expect(201);
    const offerMgrMembershipId = offerMgrInvite.body.data.id as string;

    const readOnlyInvite = await request(app.getHttpServer())
      .post('/api/v1/vendor/memberships')
      .set('Authorization', `Bearer ${vaToken}`)
      .send({
        email: `v4-ro-${suffix}@philpzo.test`,
        fullName: 'Readonly Staff',
        roleKey: 'vendor_readonly',
        temporaryPassword: 'StaffStrong!1234',
      })
      .expect(201);
    expect(readOnlyInvite.body.data.roleKey).toBe('vendor_readonly');

    // Cannot invite non-vendor / privileged role
    await request(app.getHttpServer())
      .post('/api/v1/vendor/memberships')
      .set('Authorization', `Bearer ${vaToken}`)
      .send({
        email: `v4-bad-${suffix}@philpzo.test`,
        fullName: 'Escalation Bad',
        roleKey: 'super_admin',
      })
      .expect(400);

    const omLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        identifier: `v4-om-${suffix}@philpzo.test`,
        password: 'StaffStrong!1234',
        realm: 'vendor',
      })
      .expect(200);
    const omToken = omLogin.body.data.accessToken as string;

    const roLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        identifier: `v4-ro-${suffix}@philpzo.test`,
        password: 'StaffStrong!1234',
        realm: 'vendor',
      })
      .expect(200);
    const roToken = roLogin.body.data.accessToken as string;

    // Readonly staff can read offers, cannot create offer or manage staff
    await request(app.getHttpServer())
      .get('/api/v1/vendor/offers')
      .set('Authorization', `Bearer ${roToken}`)
      .expect(200);
    await request(app.getHttpServer())
      .post('/api/v1/vendor/offers')
      .set('Authorization', `Bearer ${roToken}`)
      .send({
        productId: aetherProduct!.id,
        productVariantId: aetherVariant!.id,
        sellerSku: `RO-DENIED-${suffix}`,
        pricePaise: 3200000,
      })
      .expect(403);

    // Nonexistent variant rejected
    await request(app.getHttpServer())
      .post('/api/v1/vendor/offers')
      .set('Authorization', `Bearer ${omToken}`)
      .send({
        productId: aetherProduct!.id,
        productVariantId: '00000000-0000-4000-8000-000000000099',
        sellerSku: `NO-VAR-${suffix}`,
        pricePaise: 3200000,
      })
      .expect(404);

    // Staff offer manager creates Offer A for Vendor A
    const createOfferA = await request(app.getHttpServer())
      .post('/api/v1/vendor/offers')
      .set('Authorization', `Bearer ${omToken}`)
      .send({
        productId: aetherProduct!.id,
        productVariantId: aetherVariant!.id,
        sellerSku: `VA-AETH-128-${suffix}`,
        pricePaise: 3499000,
        compareAtPricePaise: 4299000,
        dispatchHandlingDays: 2,
      })
      .expect(201);
    const offerAId = createOfferA.body.data.id as string;

    // Revoke Offer Manager membership -> still-valid JWT IMMEDIATELY loses access!
    await request(app.getHttpServer())
      .delete(`/api/v1/vendor/memberships/${offerMgrMembershipId}`)
      .set('Authorization', `Bearer ${vaToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .get('/api/v1/vendor/offers')
      .set('Authorization', `Bearer ${omToken}`)
      .expect(403);

    // 6. Cross-vendor isolation & offer moderation + re-review + ranking comparison
    await request(app.getHttpServer())
      .patch(`/api/v1/vendor/offers/${offerAId}`)
      .set('Authorization', `Bearer ${vbToken}`)
      .send({ pricePaise: 10000 })
      .expect(403);

    // Submit Offer A -> pending offer must NOT appear in customer variant offers
    await request(app.getHttpServer())
      .post(`/api/v1/vendor/offers/${offerAId}/submit`)
      .set('Authorization', `Bearer ${vaToken}`)
      .expect(200);

    const beforeApproveOffers = await request(app.getHttpServer())
      .get(`/api/v1/variants/${aetherVariant!.id}/offers`)
      .expect(200);
    expect(
      (beforeApproveOffers.body.data.offers as Array<{ offerId: string }>).some(
        (o) => o.offerId === offerAId,
      ),
    ).toBe(false);

    // Vendor A cannot approve its own offer; Admin rejects -> still hidden; resubmit -> Admin approves
    await request(app.getHttpServer())
      .post(`/api/v1/admin/vendors/offers/${offerAId}/decision`)
      .set('Authorization', `Bearer ${vaToken}`)
      .send({ decision: 'APPROVED' })
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/admin/vendors/offers/${offerAId}/decision`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'REJECTED', reason: 'Verify seller SKU format before approval' })
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/vendor/offers/${offerAId}/submit`)
      .set('Authorization', `Bearer ${vaToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/admin/vendors/offers/${offerAId}/decision`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'APPROVED' })
      .expect(200);

    // Vendor B creates & gets approved for a slightly higher price offer on same variant
    const createOfferB = await request(app.getHttpServer())
      .post('/api/v1/vendor/offers')
      .set('Authorization', `Bearer ${vbToken}`)
      .send({
        productId: aetherProduct!.id,
        productVariantId: aetherVariant!.id,
        sellerSku: `VB-AETH-128-${suffix}`,
        pricePaise: 3799000,
      })
      .expect(201);
    const offerBId = createOfferB.body.data.id as string;
    await request(app.getHttpServer())
      .post(`/api/v1/vendor/offers/${offerBId}/submit`)
      .set('Authorization', `Bearer ${vbToken}`)
      .expect(200);
    await request(app.getHttpServer())
      .post(`/api/v1/admin/vendors/offers/${offerBId}/decision`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'APPROVED' })
      .expect(200);

    const comparedRes = await request(app.getHttpServer())
      .get(`/api/v1/variants/${aetherVariant!.id}/offers`)
      .expect(200);
    const rankedList = comparedRes.body.data.offers as Array<{
      offerId: string;
      rank: number;
      pricePaise: number;
      rankingMode: string;
      rankingExplanation: string;
    }>;
    const idxA = rankedList.findIndex((o) => o.offerId === offerAId);
    const idxB = rankedList.findIndex((o) => o.offerId === offerBId);
    expect(idxA).toBeGreaterThanOrEqual(0);
    expect(idxB).toBeGreaterThan(idxA);
    expect(rankedList[idxA]!.pricePaise).toBe(3499000);
    expect(rankedList[idxA]!.rankingMode).toBe('DETERMINISTIC_PRICE_BASELINE');

    // Also embedded on public product detail
    const prodDetail = await request(app.getHttpServer())
      .get('/api/v1/products/demo-aetherphone-s1')
      .expect(200);
    expect(prodDetail.body.data.offersByVariantId[aetherVariant!.id].length).toBeGreaterThanOrEqual(
      2,
    );

    // Edit-triggered re-review: updating pricePaise hides Offer A until re-approved
    await request(app.getHttpServer())
      .patch(`/api/v1/vendor/offers/${offerAId}`)
      .set('Authorization', `Bearer ${vaToken}`)
      .send({ pricePaise: 3449000 })
      .expect(200);

    const afterEditOffers = await request(app.getHttpServer())
      .get(`/api/v1/variants/${aetherVariant!.id}/offers`)
      .expect(200);
    expect(
      (afterEditOffers.body.data.offers as Array<{ offerId: string }>).some(
        (o) => o.offerId === offerAId,
      ),
    ).toBe(false);

    // Suspend Vendor B -> Offer B hidden; Reactivate Vendor B -> Offer B restored
    await request(app.getHttpServer())
      .post(`/api/v1/admin/vendors/${vbVendorId}/suspend`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Compliance audit hold verification' })
      .expect(200);

    const afterSuspendB = await request(app.getHttpServer())
      .get(`/api/v1/variants/${aetherVariant!.id}/offers`)
      .expect(200);
    expect(
      (afterSuspendB.body.data.offers as Array<{ offerId: string }>).some(
        (o) => o.offerId === offerBId,
      ),
    ).toBe(false);

    await request(app.getHttpServer())
      .post(`/api/v1/admin/vendors/${vbVendorId}/reactivate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Audit verification completed cleanly' })
      .expect(200);

    const afterReactivateB = await request(app.getHttpServer())
      .get(`/api/v1/variants/${aetherVariant!.id}/offers`)
      .expect(200);
    expect(
      (afterReactivateB.body.data.offers as Array<{ offerId: string }>).some(
        (o) => o.offerId === offerBId,
      ),
    ).toBe(true);

    // Append-only triggers enforced on all 3 history tables
    const appHist = await db
      .select()
      .from(schema.vendorApplicationHistory)
      .where(eq(schema.vendorApplicationHistory.applicationId, appAId));
    expect(appHist.length).toBeGreaterThanOrEqual(4);
    await expect(
      db
        .update(schema.vendorApplicationHistory)
        .set({ reason: 'TAMPER' })
        .where(eq(schema.vendorApplicationHistory.id, appHist[0]!.id)),
    ).rejects.toThrow();

    const kycHist = await db
      .select()
      .from(schema.vendorKycReviewRecords)
      .where(eq(schema.vendorKycReviewRecords.vendorId, vaVendorId));
    expect(kycHist.length).toBeGreaterThanOrEqual(2);
    await expect(
      db
        .delete(schema.vendorKycReviewRecords)
        .where(eq(schema.vendorKycReviewRecords.id, kycHist[0]!.id)),
    ).rejects.toThrow();

    const offerHist = await db
      .select()
      .from(schema.vendorOfferModerationRecords)
      .where(eq(schema.vendorOfferModerationRecords.offerId, offerAId));
    expect(offerHist.length).toBeGreaterThanOrEqual(2);
    await expect(
      db
        .update(schema.vendorOfferModerationRecords)
        .set({ reason: 'TAMPER' })
        .where(eq(schema.vendorOfferModerationRecords.id, offerHist[0]!.id)),
    ).rejects.toThrow();
  });
});
