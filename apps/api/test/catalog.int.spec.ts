import type { INestApplication } from '@nestjs/common';
import { schema, type PhilpzoDatabase } from '@philpzo/database';
import { runDemoSeed } from '@philpzo/database/seeds/demo-seed';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createConfiguredApp } from '../src/app.factory';
import { DRIZZLE_DB } from '../src/infra/database.module';
import { generateSyntheticPngBuffer } from '../src/modules/catalog/media/media-storage.adapter';
import { PasswordService } from '../src/modules/identity/crypto/password.service';
import { TokenService } from '../src/modules/identity/crypto/token.service';

describe('Phase 3 Product Catalog, Media Pipeline, Search & Moderation Integration', () => {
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

  it('verifies DEMO seed idempotency, category hierarchy, regulated suppression, media S3, moderation, RBAC/MFA & search fallback', async () => {
    const dbUrl = process.env.DATABASE_URL!;
    const seed1 = await runDemoSeed(dbUrl);
    const seed2 = await runDemoSeed(dbUrl);
    expect(seed1.categoriesSeeded).toBeGreaterThanOrEqual(4);
    expect(seed2.productsSeeded).toBe(0); // idempotent on second run

    // 1. Category hierarchy & regulated category hidden publicly
    const catRes = await request(app.getHttpServer()).get('/api/v1/categories').expect(200);
    const rootSlugs = (catRes.body.data.items as Array<{ slug: string }>).map((c) => c.slug);
    expect(rootSlugs).toContain('electronics');
    expect(rootSlugs).toContain('fashion');
    expect(rootSlugs).toContain('home-and-kitchen');
    expect(rootSlugs).not.toContain('regulated-restricted-disabled');

    await request(app.getHttpServer())
      .get('/api/v1/categories/regulated-restricted-disabled')
      .expect(404);

    // 2. Public catalog & search fallback: shows approved DEMO products, hides DRAFT & PENDING_REVIEW
    const pubList = await request(app.getHttpServer())
      .get('/api/v1/products?q=AetherPhone')
      .expect(200);
    expect(pubList.body.data.searchBackend).toBe('postgres_fallback');
    expect(pubList.body.data.items.length).toBe(1);
    expect(pubList.body.data.items[0].slug).toBe('demo-aetherphone-s1');
    expect(pubList.body.data.items[0].isDemo).toBe(true);

    // Pending & Draft demo products must NEVER leak via listing, detail, or search
    const hiddenSearch = await request(app.getHttpServer())
      .get('/api/v1/products?q=Pending')
      .expect(200);
    expect(hiddenSearch.body.data.items.length).toBe(0);
    await request(app.getHttpServer())
      .get('/api/v1/products/demo-pending-review-watch')
      .expect(404);
    await request(app.getHttpServer())
      .get('/api/v1/products/demo-draft-unlisted-mixer')
      .expect(404);

    // 3. Provision Vendor A, Vendor B, Customer, and MFA-verified Catalog Moderator
    const suffix = Date.now();
    const vendorAEmail = `cat-va-${suffix}@philpzo.test`;
    const vendorBEmail = `cat-vb-${suffix}@philpzo.test`;
    const custEmail = `cat-cust-${suffix}@philpzo.test`;
    const modEmail = `cat-mod-${suffix}@philpzo.test`;

    const vaReg = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: vendorAEmail,
        password: 'StrongPassword!123',
        realm: 'vendor',
        fullName: 'Vendor A Cat',
      })
      .expect(201);
    const vaToken = vaReg.body.data.accessToken as string;

    const vbReg = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: vendorBEmail,
        password: 'StrongPassword!123',
        realm: 'vendor',
        fullName: 'Vendor B Cat',
      })
      .expect(201);
    const vbToken = vbReg.body.data.accessToken as string;

    const custReg = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: custEmail,
        password: 'StrongPassword!123',
        realm: 'customer',
        fullName: 'Customer Cat',
      })
      .expect(201);
    const custToken = custReg.body.data.accessToken as string;

    const modHash = await passwordService.hashPassword('ModStrongPass!123');
    const [modUser] = await db
      .insert(schema.users)
      .values({
        email: modEmail,
        fullName: 'Catalog Moderator',
        passwordHash: modHash,
        status: 'ACTIVE',
      })
      .returning();
    await db.insert(schema.userRoleAssignments).values({
      userId: modUser!.id,
      realm: 'admin',
      roleKey: 'catalog_moderator',
      scopeType: 'GLOBAL',
    });

    const modLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ identifier: modEmail, password: 'ModStrongPass!123', realm: 'admin' })
      .expect(200);
    const unverifiedModToken = modLogin.body.data.accessToken as string;
    const enrol = await request(app.getHttpServer())
      .post('/api/v1/admin/mfa/enrol')
      .set('Authorization', `Bearer ${unverifiedModToken}`)
      .expect(200);
    const verify = await request(app.getHttpServer())
      .post('/api/v1/admin/mfa/verify')
      .set('Authorization', `Bearer ${unverifiedModToken}`)
      .send({ code: tokenService.generateTotpCode(enrol.body.data.manualEntryKey) })
      .expect(200);
    const modToken = verify.body.data.accessToken as string;

    const [electronicsCat] = await db
      .select()
      .from(schema.categories)
      .where(eq(schema.categories.slug, 'electronics'))
      .limit(1);
    const [demoBrand] = await db
      .select()
      .from(schema.brands)
      .where(eq(schema.brands.slug, 'demo-aethertech'))
      .limit(1);

    // 4. Attribute validation failure on product creation
    await request(app.getHttpServer())
      .post('/api/v1/catalog/products')
      .set('Authorization', `Bearer ${vaToken}`)
      .send({
        slug: `bad-attr-${suffix}`,
        name: 'Invalid Attributes Device',
        description: 'Missing required electronics connectivity and storageCapacity.',
        categoryId: electronicsCat!.id,
        brandId: demoBrand!.id,
        attributes: {},
        variants: [{ sku: `BAD-${suffix}`, title: 'Default', attributes: {} }],
      })
      .expect(422);

    // 5. Valid product creation (DRAFT) & duplicate SKU conflict
    const prodSlug = `vendor-a-gadget-${suffix}`;
    const validSku = `SKU-VA-${suffix}`;
    const createdRes = await request(app.getHttpServer())
      .post('/api/v1/catalog/products')
      .set('Authorization', `Bearer ${vaToken}`)
      .send({
        slug: prodSlug,
        name: `Vendor A Gadget ${suffix}`,
        description: 'Original catalog submission from Vendor A with valid category attributes.',
        categoryId: electronicsCat!.id,
        brandId: demoBrand!.id,
        attributes: { connectivity: 'USB-C, Bluetooth 5.3' },
        variants: [
          {
            sku: validSku,
            title: '128GB · Burgundy',
            attributes: { storageCapacity: '128GB', colour: 'Burgundy' },
            weightGrams: 150,
          },
        ],
      })
      .expect(201);
    const productId = createdRes.body.data.id as string;

    // Duplicate SKU rejected
    await request(app.getHttpServer())
      .post('/api/v1/catalog/products')
      .set('Authorization', `Bearer ${vaToken}`)
      .send({
        slug: `dup-sku-${suffix}`,
        name: 'Duplicate SKU Gadget',
        description: 'Must fail uniqueness check on variant SKU.',
        categoryId: electronicsCat!.id,
        brandId: demoBrand!.id,
        attributes: { connectivity: 'USB-C' },
        variants: [
          {
            sku: validSku,
            title: '128GB · Burgundy',
            attributes: { storageCapacity: '128GB', colour: 'Burgundy' },
          },
        ],
      })
      .expect(409);

    // Cross-vendor IDOR: Vendor B cannot modify Vendor A's product
    await request(app.getHttpServer())
      .patch(`/api/v1/catalog/products/${productId}`)
      .set('Authorization', `Bearer ${vbToken}`)
      .send({ name: 'Hijacked Name' })
      .expect(403);

    // DRAFT product hidden publicly
    await request(app.getHttpServer()).get(`/api/v1/products/${prodSlug}`).expect(404);

    // 6. Media upload pipeline: presign + spoofed rejection + real SeaweedFS presigned PUT + verify + hidden until approved
    const presignBad = await request(app.getHttpServer())
      .post('/api/v1/catalog/media/presign')
      .set('Authorization', `Bearer ${vaToken}`)
      .send({
        productId,
        mimeType: 'image/png',
        sizeBytes: 128,
        altText: 'Spoofed file test',
        provenanceSource: 'VENDOR_ORIGINAL',
        rightsLicenseBasis: 'Vendor owns original photo copyright',
      })
      .expect(201);
    const badAssetId = presignBad.body.data.assetId as string;

    await request(app.getHttpServer())
      .put(`/api/v1/catalog/media/${badAssetId}/upload`)
      .set('Authorization', `Bearer ${vaToken}`)
      .send({ base64: Buffer.from('<html>not-a-png</html>').toString('base64') })
      .expect(422);

    const presignGood = await request(app.getHttpServer())
      .post('/api/v1/catalog/media/presign')
      .set('Authorization', `Bearer ${vaToken}`)
      .send({
        productId,
        mimeType: 'image/png',
        sizeBytes: 1024,
        altText: 'Vendor A Gadget front studio image',
        provenanceSource: 'VENDOR_ORIGINAL',
        rightsLicenseBasis: 'Vendor owns original photo copyright',
      })
      .expect(201);
    const goodAssetId = presignGood.body.data.assetId as string;
    const presignedUrl = presignGood.body.data.presignedPutUrl as string;

    // Upload real PNG bytes directly to SeaweedFS S3 via presigned PUT URL!
    const pngBytes = generateSyntheticPngBuffer(85, 38, 58);
    const s3PutRes = await fetch(presignedUrl, {
      method: 'PUT',
      headers: { 'Content-Type': 'image/png' },
      body: new Uint8Array(pngBytes),
    });
    expect(s3PutRes.ok).toBe(true);

    const completeRes = await request(app.getHttpServer())
      .post(`/api/v1/catalog/media/${goodAssetId}/complete`)
      .set('Authorization', `Bearer ${vaToken}`)
      .expect(200);
    expect(completeRes.body.data.uploadStatus).toBe('UPLOADED');
    expect(completeRes.body.data.checksumSha256).toBeTruthy();

    // Unapproved media must NOT be publicly accessible
    await request(app.getHttpServer())
      .get(`/api/v1/catalog/media/${goodAssetId}/content`)
      .expect(404);

    // 7. Submit for moderation -> still hidden publicly; unauthorized users cannot approve
    await request(app.getHttpServer())
      .post(`/api/v1/catalog/products/${productId}/submit`)
      .set('Authorization', `Bearer ${vaToken}`)
      .expect(200);

    await request(app.getHttpServer()).get(`/api/v1/products/${prodSlug}`).expect(404);

    // Customer, Vendor, and unverified-MFA Admin cannot moderate
    await request(app.getHttpServer())
      .post(`/api/v1/admin/catalog/${productId}/decision`)
      .set('Authorization', `Bearer ${custToken}`)
      .send({ decision: 'APPROVED' })
      .expect(403);
    await request(app.getHttpServer())
      .post(`/api/v1/admin/catalog/${productId}/decision`)
      .set('Authorization', `Bearer ${vaToken}`)
      .send({ decision: 'APPROVED' })
      .expect(403);
    await request(app.getHttpServer())
      .post(`/api/v1/admin/catalog/${productId}/decision`)
      .set('Authorization', `Bearer ${unverifiedModToken}`)
      .send({ decision: 'APPROVED' })
      .expect(403);

    // Moderator rejects with reason -> remains hidden
    await request(app.getHttpServer())
      .post(`/api/v1/admin/catalog/${productId}/decision`)
      .set('Authorization', `Bearer ${modToken}`)
      .send({ decision: 'REJECTED', reason: 'Please clarify packaging specs in description' })
      .expect(200);
    await request(app.getHttpServer()).get(`/api/v1/products/${prodSlug}`).expect(404);

    // Vendor resubmits and Moderator approves
    await request(app.getHttpServer())
      .post(`/api/v1/catalog/products/${productId}/submit`)
      .set('Authorization', `Bearer ${vaToken}`)
      .expect(200);
    await request(app.getHttpServer())
      .post(`/api/v1/admin/catalog/${productId}/decision`)
      .set('Authorization', `Bearer ${modToken}`)
      .send({ decision: 'APPROVED', approvePendingMedia: true })
      .expect(200);

    // Approved product + approved media are now publicly visible!
    const detailRes = await request(app.getHttpServer())
      .get(`/api/v1/products/${prodSlug}`)
      .expect(200);
    expect(detailRes.body.data.media.length).toBe(1);

    const mediaRes = await request(app.getHttpServer())
      .get(`/api/v1/catalog/media/${goodAssetId}/content`)
      .expect(200);
    expect(mediaRes.headers['content-type']).toBe('image/png');

    // Post-approval edit triggers re-review & hides product from public storefront immediately
    await request(app.getHttpServer())
      .patch(`/api/v1/catalog/products/${productId}`)
      .set('Authorization', `Bearer ${vaToken}`)
      .send({ name: `Vendor A Gadget ${suffix} v2` })
      .expect(200);

    await request(app.getHttpServer()).get(`/api/v1/products/${prodSlug}`).expect(404);
    await request(app.getHttpServer())
      .get(`/api/v1/catalog/media/${goodAssetId}/content`)
      .expect(404);

    // Append-only moderation history check
    const modHistory = await db
      .select()
      .from(schema.catalogModerationRecords)
      .where(eq(schema.catalogModerationRecords.productId, productId));
    expect(modHistory.length).toBe(2);
    await expect(
      db
        .update(schema.catalogModerationRecords)
        .set({ reason: 'TAMPERED' })
        .where(eq(schema.catalogModerationRecords.id, modHistory[0]!.id)),
    ).rejects.toThrow();
  });
});
