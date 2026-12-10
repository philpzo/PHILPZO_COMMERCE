import {
  CreateBucketCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { createHash } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import { eq } from 'drizzle-orm';
import * as schema from '../drizzle/schema.js';
import { createDatabasePool, createDrizzleClient } from '../src/client.js';

function generateDemoPng(r: number, g: number, b: number): Buffer {
  const width = 96;
  const height = 96;
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const rowSize = 1 + width * 3;
  const raw = Buffer.alloc(rowSize * height);
  for (let y = 0; y < height; y++) {
    const start = y * rowSize;
    raw[start] = 0;
    for (let x = 0; x < width; x++) {
      const px = start + 1 + x * 3;
      const border = x < 6 || y < 6 || x >= width - 6 || y >= height - 6;
      raw[px] = border ? 214 : r;
      raw[px + 1] = border ? 168 : g;
      raw[px + 2] = border ? 75 : b;
    }
  }
  const idat = deflateSync(raw);
  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function chunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const byte of buf) {
    c ^= byte;
    for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return (c ^ 0xffffffff) >>> 0;
}

const DEMO_CATEGORIES: Array<{
  slug: string;
  parentSlug: string | null;
  name: string;
  description: string;
  status: 'ACTIVE' | 'INACTIVE';
  isRegulated: boolean;
  displayOrder: number;
  attributeSchema: schema.CategoryAttributeDefinition[];
}> = [
  {
    slug: 'electronics',
    parentSlug: null,
    name: 'Electronics (DEMO)',
    description: 'Demonstration electronics catalog category. No real vendor offers implied.',
    status: 'ACTIVE',
    isRegulated: false,
    displayOrder: 1,
    attributeSchema: [
      {
        key: 'connectivity',
        label: 'Connectivity',
        type: 'string',
        required: true,
        level: 'product',
      },
      {
        key: 'storageCapacity',
        label: 'Storage Capacity',
        type: 'enum',
        required: true,
        level: 'variant',
        enumValues: ['64GB', '128GB', '256GB', '512GB', 'N/A'],
      },
      { key: 'colour', label: 'Colour', type: 'string', required: true, level: 'variant' },
    ],
  },
  {
    slug: 'electronics-audio',
    parentSlug: 'electronics',
    name: 'Personal Audio (DEMO)',
    description: 'Demonstration audio devices subcategory under Electronics.',
    status: 'ACTIVE',
    isRegulated: false,
    displayOrder: 2,
    attributeSchema: [
      {
        key: 'connectivity',
        label: 'Connectivity',
        type: 'string',
        required: true,
        level: 'product',
      },
      {
        key: 'storageCapacity',
        label: 'Storage Capacity',
        type: 'enum',
        required: false,
        level: 'variant',
        enumValues: ['64GB', '128GB', '256GB', '512GB', 'N/A'],
      },
      { key: 'colour', label: 'Colour', type: 'string', required: true, level: 'variant' },
    ],
  },
  {
    slug: 'fashion',
    parentSlug: null,
    name: 'Fashion (DEMO)',
    description: 'Demonstration apparel and footwear catalog category.',
    status: 'ACTIVE',
    isRegulated: false,
    displayOrder: 3,
    attributeSchema: [
      { key: 'material', label: 'Material', type: 'string', required: true, level: 'product' },
      {
        key: 'fit',
        label: 'Fit',
        type: 'enum',
        required: true,
        level: 'product',
        enumValues: ['Regular', 'Slim', 'Relaxed'],
      },
      {
        key: 'size',
        label: 'Size',
        type: 'enum',
        required: true,
        level: 'variant',
        enumValues: ['S', 'M', 'L', 'XL'],
      },
      { key: 'colour', label: 'Colour', type: 'string', required: true, level: 'variant' },
    ],
  },
  {
    slug: 'home-and-kitchen',
    parentSlug: null,
    name: 'Home & Kitchen (DEMO)',
    description: 'Demonstration homeware and kitchen appliances catalog category.',
    status: 'ACTIVE',
    isRegulated: false,
    displayOrder: 4,
    attributeSchema: [
      { key: 'dimensions', label: 'Dimensions', type: 'string', required: true, level: 'product' },
      { key: 'material', label: 'Material', type: 'string', required: true, level: 'product' },
      { key: 'capacity', label: 'Capacity', type: 'string', required: true, level: 'variant' },
      { key: 'colour', label: 'Colour', type: 'string', required: true, level: 'variant' },
    ],
  },
  {
    slug: 'regulated-restricted-disabled',
    parentSlug: null,
    name: 'Regulated Goods (Disabled Placeholder)',
    description: 'Disabled by default pending qualified Indian legal/licensing controls.',
    status: 'INACTIVE',
    isRegulated: true,
    displayOrder: 99,
    attributeSchema: [],
  },
];

const DEMO_BRANDS = [
  {
    slug: 'demo-aethertech',
    name: 'DEMO — AetherTech',
    description: 'Fictional demonstration electronics brand for development testing only.',
    demoDisclaimer: 'DEMO BRAND ONLY — No real manufacturer authorization or partnership claimed.',
  },
  {
    slug: 'demo-loomcraft',
    name: 'DEMO — LoomCraft',
    description: 'Fictional demonstration apparel brand for development testing only.',
    demoDisclaimer: 'DEMO BRAND ONLY — No real manufacturer authorization or partnership claimed.',
  },
  {
    slug: 'demo-hearthveda',
    name: 'DEMO — HearthVeda',
    description: 'Fictional demonstration home & kitchen brand for development testing only.',
    demoDisclaimer: 'DEMO BRAND ONLY — No real manufacturer authorization or partnership claimed.',
  },
];

export async function runDemoSeed(connectionString?: string): Promise<{
  categoriesSeeded: number;
  brandsSeeded: number;
  productsSeeded: number;
  demoOffersSeeded: number;
}> {
  const dbUrl = connectionString ?? process.env.DATABASE_URL;
  if (!dbUrl) {
    throw new Error('DATABASE_URL is required to run demo seed');
  }

  const pool = createDatabasePool(dbUrl);
  const db = createDrizzleClient(pool);

  const bucket = process.env.S3_BUCKET_MEDIA ?? 'philpzo-dev-media';
  const s3Endpoint = process.env.S3_ENDPOINT ?? 'http://localhost:9000';
  const s3 = new S3Client({
    endpoint: s3Endpoint,
    region: process.env.S3_REGION ?? 'ap-south-1',
    forcePathStyle: true,
    credentials: {
      accessKeyId: process.env.S3_ACCESS_KEY ?? 'philpzo_minio_dev_key',
      secretAccessKey: process.env.S3_SECRET_KEY ?? 'philpzo_minio_dev_secret_change_me',
    },
  });

  let s3Available = false;
  try {
    try {
      await s3.send(new HeadBucketCommand({ Bucket: bucket }));
    } catch {
      await s3.send(new CreateBucketCommand({ Bucket: bucket }));
    }
    s3Available = true;
  } catch {
    console.warn('[seed] S3 endpoint unreachable; seeding DB metadata without S3 upload.');
  }

  try {
    // Non-loginable synthetic moderator anchor for demo moderation history (NO password in source)
    const demoModEmail = 'demo-catalog-moderator@philpzo.invalid';
    await db
      .insert(schema.users)
      .values({
        email: demoModEmail,
        fullName: 'DEMO Seed Moderator Anchor (Disabled)',
        passwordHash: 'DISABLED_NON_LOGINABLE_SEED_ANCHOR',
        status: 'DEACTIVATED',
      })
      .onConflictDoNothing();

    const [modUser] = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.email, demoModEmail))
      .limit(1);

    const catIds = new Map<string, string>();
    for (const cat of DEMO_CATEGORIES) {
      const parentId = cat.parentSlug ? (catIds.get(cat.parentSlug) ?? null) : null;
      await db
        .insert(schema.categories)
        .values({
          parentId,
          slug: cat.slug,
          name: cat.name,
          description: cat.description,
          status: cat.status,
          isRegulated: cat.isRegulated,
          isDemo: true,
          displayOrder: cat.displayOrder,
          seoTitle: cat.name,
          seoDescription: cat.description,
          attributeSchema: cat.attributeSchema,
        })
        .onConflictDoNothing();

      const [row] = await db
        .select()
        .from(schema.categories)
        .where(eq(schema.categories.slug, cat.slug))
        .limit(1);
      if (row) catIds.set(cat.slug, row.id);
    }

    const brandIds = new Map<string, string>();
    for (const br of DEMO_BRANDS) {
      await db
        .insert(schema.brands)
        .values({
          slug: br.slug,
          name: br.name,
          description: br.description,
          status: 'ACTIVE',
          isDemo: true,
          demoDisclaimer: br.demoDisclaimer,
        })
        .onConflictDoNothing();

      const [row] = await db
        .select()
        .from(schema.brands)
        .where(eq(schema.brands.slug, br.slug))
        .limit(1);
      if (row) brandIds.set(br.slug, row.id);
    }

    const demoProducts = [
      {
        slug: 'demo-aetherphone-s1',
        name: 'DEMO — AetherPhone S1 5G Smartphone',
        description:
          'Synthetic DEMO product for catalog browsing verification. Displays multi-variant storage and colour options without seller pricing.',
        categorySlug: 'electronics',
        brandSlug: 'demo-aethertech',
        moderationStatus: 'APPROVED' as const,
        publicationStatus: 'PUBLISHED' as const,
        attributes: { connectivity: '5G, Wi-Fi 6, Bluetooth 5.3, USB-C' },
        searchKeywords: 'smartphone 5g mobile electronics demo',
        colorRgb: [85, 38, 58] as [number, number, number],
        variants: [
          {
            sku: 'DEMO-AETH-S1-128-BURG',
            title: '128GB · Burgundy Plum',
            attributes: { storageCapacity: '128GB', colour: 'Burgundy Plum' },
            weightGrams: 184,
          },
          {
            sku: 'DEMO-AETH-S1-256-CHAR',
            title: '256GB · Charcoal Slate',
            attributes: { storageCapacity: '256GB', colour: 'Charcoal Slate' },
            weightGrams: 184,
          },
        ],
      },
      {
        slug: 'demo-aetherbuds-studio',
        name: 'DEMO — AetherBuds Studio Wireless Earbuds',
        description: 'Synthetic DEMO wireless audio product under the Personal Audio subcategory.',
        categorySlug: 'electronics-audio',
        brandSlug: 'demo-aethertech',
        moderationStatus: 'APPROVED' as const,
        publicationStatus: 'PUBLISHED' as const,
        attributes: { connectivity: 'Bluetooth 5.3, Multipoint' },
        searchKeywords: 'earbuds audio wireless bluetooth demo',
        colorRgb: [63, 27, 43] as [number, number, number],
        variants: [
          {
            sku: 'DEMO-ABUD-IVORY',
            title: 'Warm Ivory Edition',
            attributes: { storageCapacity: 'N/A', colour: 'Warm Ivory' },
            weightGrams: 52,
          },
        ],
      },
      {
        slug: 'demo-loomcraft-linen-kurta',
        name: 'DEMO — LoomCraft Handloom Cotton-Linen Kurta',
        description:
          'Synthetic DEMO apparel product demonstrating Fashion attribute schema (size, colour, material, fit).',
        categorySlug: 'fashion',
        brandSlug: 'demo-loomcraft',
        moderationStatus: 'APPROVED' as const,
        publicationStatus: 'PUBLISHED' as const,
        attributes: { material: '70% Combed Cotton, 30% Linen', fit: 'Regular' },
        searchKeywords: 'kurta linen cotton fashion apparel demo',
        colorRgb: [140, 103, 24] as [number, number, number],
        variants: [
          {
            sku: 'DEMO-LC-KURTA-M-IVORY',
            title: 'Size M · Warm Ivory',
            attributes: { size: 'M', colour: 'Warm Ivory' },
            weightGrams: 260,
          },
          {
            sku: 'DEMO-LC-KURTA-L-BURG',
            title: 'Size L · Deep Burgundy',
            attributes: { size: 'L', colour: 'Deep Burgundy' },
            weightGrams: 280,
          },
        ],
      },
      {
        slug: 'demo-hearthveda-copper-kettle',
        name: 'DEMO — HearthVeda Tri-Ply Kettle & Carafe',
        description:
          'Synthetic DEMO Home & Kitchen product demonstrating dimensions, material, capacity, and colour.',
        categorySlug: 'home-and-kitchen',
        brandSlug: 'demo-hearthveda',
        moderationStatus: 'APPROVED' as const,
        publicationStatus: 'PUBLISHED' as const,
        attributes: { dimensions: '22cm x 16cm x 19cm', material: '304 Stainless Steel' },
        searchKeywords: 'kettle carafe kitchen stainless steel demo',
        colorRgb: [52, 48, 45] as [number, number, number],
        variants: [
          {
            sku: 'DEMO-HV-KETTLE-12L',
            title: '1.2 Litre · Brushed Charcoal',
            attributes: { capacity: '1.2 Litre', colour: 'Brushed Charcoal' },
            weightGrams: 920,
          },
        ],
      },
      {
        slug: 'demo-pending-review-watch',
        name: 'DEMO — AetherWatch Chrono (Pending Review)',
        description:
          'Synthetic DEMO product intentionally left in PENDING_REVIEW so moderators can inspect and test the Admin Moderation Queue.',
        categorySlug: 'electronics',
        brandSlug: 'demo-aethertech',
        moderationStatus: 'PENDING_REVIEW' as const,
        publicationStatus: 'UNPUBLISHED' as const,
        attributes: { connectivity: 'Bluetooth 5.2, NFC' },
        searchKeywords: 'watch pending moderation demo',
        colorRgb: [109, 53, 77] as [number, number, number],
        variants: [
          {
            sku: 'DEMO-AWATCH-64-BLK',
            title: '64GB · Matte Charcoal',
            attributes: { storageCapacity: '64GB', colour: 'Matte Charcoal' },
            weightGrams: 48,
          },
        ],
      },
      {
        slug: 'demo-draft-unlisted-mixer',
        name: 'DEMO — HearthVeda Spice Grinder (Draft)',
        description:
          'Synthetic DEMO product intentionally left in DRAFT state; must never appear on public storefront.',
        categorySlug: 'home-and-kitchen',
        brandSlug: 'demo-hearthveda',
        moderationStatus: 'DRAFT' as const,
        publicationStatus: 'UNPUBLISHED' as const,
        attributes: { dimensions: '18cm x 18cm x 28cm', material: 'Cast Aluminium' },
        searchKeywords: 'grinder draft hidden demo',
        colorRgb: [93, 86, 81] as [number, number, number],
        variants: [
          {
            sku: 'DEMO-HV-GRINDER-500ML',
            title: '500 ml · Matte Steel',
            attributes: { capacity: '500 ml', colour: 'Matte Steel' },
            weightGrams: 1650,
          },
        ],
      },
    ];

    let productsSeeded = 0;
    for (const p of demoProducts) {
      const existing = await db
        .select({ id: schema.products.id })
        .from(schema.products)
        .where(eq(schema.products.slug, p.slug))
        .limit(1);

      if (existing.length > 0) {
        continue;
      }

      const categoryId = catIds.get(p.categorySlug);
      const brandId = brandIds.get(p.brandSlug);
      if (!categoryId || !brandId) continue;

      const [insertedProduct] = await db
        .insert(schema.products)
        .values({
          slug: p.slug,
          name: p.name,
          description: p.description,
          categoryId,
          brandId,
          moderationStatus: p.moderationStatus,
          publicationStatus: p.publicationStatus,
          isDemo: true,
          demoLabel: 'DEMO PRODUCT — Synthetic Data Only',
          attributes: p.attributes,
          searchKeywords: p.searchKeywords,
          lastModeratedBy: p.moderationStatus === 'APPROVED' ? (modUser?.id ?? null) : null,
          lastModeratedAt: p.moderationStatus === 'APPROVED' ? new Date() : null,
        })
        .returning();

      if (!insertedProduct) continue;
      productsSeeded += 1;

      await db.insert(schema.productVariants).values(
        p.variants.map((v, idx) => ({
          productId: insertedProduct.id,
          sku: v.sku,
          title: v.title,
          attributes: v.attributes,
          weightGrams: v.weightGrams,
          displayOrder: idx,
          status: 'ACTIVE' as const,
          isDemo: true,
        })),
      );

      const pngBuffer = generateDemoPng(p.colorRgb[0], p.colorRgb[1], p.colorRgb[2]);
      const sha256 = createHash('sha256').update(pngBuffer).digest('hex');
      const objectKey = `catalog/demo/${insertedProduct.id}/primary.png`;

      if (s3Available) {
        await s3.send(
          new PutObjectCommand({
            Bucket: bucket,
            Key: objectKey,
            Body: pngBuffer,
            ContentType: 'image/png',
          }),
        );
      }

      await db.insert(schema.mediaAssets).values({
        productId: insertedProduct.id,
        storageProvider: s3Available ? 's3_seaweedfs' : 'demo_synthetic',
        bucket,
        objectKey,
        mimeType: 'image/png',
        sizeBytes: pngBuffer.length,
        checksumSha256: sha256,
        widthPx: 96,
        heightPx: 96,
        altText: `${p.name} synthetic demonstration artwork`,
        provenanceSource: 'DEMO_SYNTHETIC',
        rightsLicenseBasis: 'PHILPZO generated synthetic PNG demo asset',
        uploadStatus: 'UPLOADED',
        moderationStatus: p.moderationStatus === 'APPROVED' ? 'APPROVED' : 'PENDING_REVIEW',
        displayOrder: 0,
        isDemo: true,
      });

      if (p.moderationStatus === 'APPROVED' && modUser) {
        await db.insert(schema.catalogModerationRecords).values({
          productId: insertedProduct.id,
          moderatorUserId: modUser.id,
          fromStatus: 'PENDING_REVIEW',
          toStatus: 'APPROVED',
          decision: 'APPROVED',
          reason: 'DEMO baseline seed approval',
        });
      }
    }

    // Optional clearly-labelled DEMO vendors & offers for storefront offer comparison visualization (zero real PII/KYC)
    const demoVendorConfigs = [
      {
        slug: 'demo-philpzo-showcase-seller',
        displayName: 'DEMO — Zenith Retail Showcase',
        legalName: 'DEMO Synthetic Seller Entity A (Non-Commercial)',
        pricePaise: 3999000,
        compareAtPricePaise: 4499000,
        sellerSku: 'DEMO-OFFER-AETH-S1-128-A',
        handlingDays: 2,
      },
      {
        slug: 'demo-kaveri-digital-demo',
        displayName: 'DEMO — Kaveri Digital Showcase',
        legalName: 'DEMO Synthetic Seller Entity B (Non-Commercial)',
        pricePaise: 4149000,
        compareAtPricePaise: 4499000,
        sellerSku: 'DEMO-OFFER-AETH-S1-128-B',
        handlingDays: 3,
      },
    ];

    let demoOffersSeeded = 0;
    const [aetherPhone] = await db
      .select()
      .from(schema.products)
      .where(eq(schema.products.slug, 'demo-aetherphone-s1'))
      .limit(1);

    const [aetherVariant] = aetherPhone
      ? await db
          .select()
          .from(schema.productVariants)
          .where(eq(schema.productVariants.sku, 'DEMO-AETH-S1-128-BURG'))
          .limit(1)
      : [];

    if (aetherPhone && aetherVariant) {
      for (const dv of demoVendorConfigs) {
        let [vendorRow] = await db
          .select()
          .from(schema.vendors)
          .where(eq(schema.vendors.slug, dv.slug))
          .limit(1);

        if (!vendorRow) {
          const [insertedVendor] = await db
            .insert(schema.vendors)
            .values({
              slug: dv.slug,
              displayName: dv.displayName,
              publicStoreName: dv.displayName,
              legalName: dv.legalName,
              businessType: 'PRIVATE_LIMITED',
              status: 'APPROVED',
              kycStatus: 'APPROVED',
              externalGovKycStatus: 'NOT_AVAILABLE_EXTERNAL_DEPENDENCY',
              isDemo: true,
              demoDisclaimer:
                'DEMO VENDOR ONLY — Synthetic test fixture. No real commercial seller, KYC, or inventory.',
              approvedAt: new Date(),
            })
            .returning();
          vendorRow = insertedVendor;
        }

        if (vendorRow) {
          const existingOffer = await db
            .select({ id: schema.vendorOffers.id })
            .from(schema.vendorOffers)
            .where(eq(schema.vendorOffers.sellerSku, dv.sellerSku))
            .limit(1);

          if (existingOffer.length === 0) {
            await db.insert(schema.vendorOffers).values({
              vendorId: vendorRow.id,
              productId: aetherPhone.id,
              productVariantId: aetherVariant.id,
              sellerSku: dv.sellerSku,
              currency: 'INR',
              pricePaise: dv.pricePaise,
              compareAtPricePaise: dv.compareAtPricePaise,
              conditionNote: 'DEMO synthetic offer fixture — not a live listing',
              dispatchHandlingDays: dv.handlingDays,
              status: 'ACTIVE',
              moderationStatus: 'APPROVED',
              isDemo: true,
              submittedAt: new Date(),
              approvedAt: new Date(),
              lastModeratedBy: modUser?.id ?? null,
              lastModeratedAt: new Date(),
            });
            demoOffersSeeded += 1;
          }
        }
      }
    }

    return {
      categoriesSeeded: catIds.size,
      brandsSeeded: brandIds.size,
      productsSeeded,
      demoOffersSeeded,
    };
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  runDemoSeed()
    .then((summary) => {
      console.warn('[database] DEMO seed completed:', JSON.stringify(summary));
    })
    .catch((err) => {
      console.error('[database] DEMO seed failed:', err);
      process.exit(1);
    });
}
