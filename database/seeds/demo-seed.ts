import {
  CreateBucketCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import { eq } from 'drizzle-orm';
import * as schema from '../drizzle/schema.js';
import { createDatabasePool, createDrizzleClient } from '../src/client.js';

function loadShowcaseAssetBuffer(assetFile: string): { buffer: Buffer; mimeType: 'image/jpeg' } | null {
  const candidates = [
    resolve(__dirname, 'assets', assetFile),
    resolve(__dirname, '../../seeds/assets', assetFile),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return { buffer: readFileSync(candidate), mimeType: 'image/jpeg' };
    }
  }
  return null;
}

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

    const showcaseSeedResult = await seedFlipkartBlinkitShowcase(
      db,
      s3,
      bucket,
      s3Available,
      modUser?.id ?? null,
    );

    return {
      categoriesSeeded: catIds.size,
      brandsSeeded: brandIds.size,
      productsSeeded: productsSeeded + showcaseSeedResult.productsSeeded,
      demoOffersSeeded: demoOffersSeeded + showcaseSeedResult.offersSeeded,
    };
  } finally {
    await pool.end();
  }
}

async function seedFlipkartBlinkitShowcase(
  db: ReturnType<typeof createDrizzleClient>,
  s3: S3Client,
  bucket: string,
  s3Available: boolean,
  modUserId: string | null,
): Promise<{ productsSeeded: number; offersSeeded: number }> {
  const showcaseCategories: Array<{
    slug: string;
    name: string;
    description: string;
    displayOrder: number;
    attributeSchema: schema.CategoryAttributeDefinition[];
  }> = [
    {
      slug: 'groceries-fresh',
      name: 'Fruits & Vegetables',
      description: 'Farm-fresh seasonal fruits and vegetables delivered in minutes.',
      displayOrder: 10,
      attributeSchema: [
        { key: 'origin', label: 'Origin', type: 'string', required: false, level: 'product' },
        { key: 'packSize', label: 'Pack Size', type: 'string', required: true, level: 'variant' },
      ],
    },
    {
      slug: 'dairy-breakfast',
      name: 'Dairy, Bread & Eggs',
      description: 'Chilled A2 milk, artisan loaves, and farm-fresh eggs.',
      displayOrder: 11,
      attributeSchema: [
        { key: 'shelfLife', label: 'Shelf Life', type: 'string', required: false, level: 'product' },
        { key: 'packSize', label: 'Pack Size', type: 'string', required: true, level: 'variant' },
      ],
    },
    {
      slug: 'snacks-beverages',
      name: 'Snacks & Cold Drinks',
      description: 'Craft cold brews, kettle chips, and instant munchies.',
      displayOrder: 12,
      attributeSchema: [
        { key: 'dietary', label: 'Dietary', type: 'string', required: false, level: 'product' },
        { key: 'packSize', label: 'Pack Size', type: 'string', required: true, level: 'variant' },
      ],
    },
    {
      slug: 'smartphones-5g',
      name: 'Smartphones & 5G',
      description: 'Flagship AMOLED 5G smartphones with multi-seller deals.',
      displayOrder: 13,
      attributeSchema: [
        { key: 'connectivity', label: 'Connectivity', type: 'string', required: true, level: 'product' },
        { key: 'storageCapacity', label: 'Storage', type: 'string', required: true, level: 'variant' },
        { key: 'colour', label: 'Colour', type: 'string', required: true, level: 'variant' },
      ],
    },
    {
      slug: 'laptops-computing',
      name: 'Laptops & Computing',
      description: 'Thin-and-light OLED ultrabooks and workstation gear.',
      displayOrder: 14,
      attributeSchema: [
        { key: 'processor', label: 'Processor', type: 'string', required: false, level: 'product' },
        { key: 'configuration', label: 'RAM / SSD', type: 'string', required: true, level: 'variant' },
      ],
    },
    {
      slug: 'audio-wearables',
      name: 'Audio & Earbuds',
      description: 'Active noise cancelling earbuds and studio wireless audio.',
      displayOrder: 15,
      attributeSchema: [
        { key: 'connectivity', label: 'Connectivity', type: 'string', required: true, level: 'product' },
        { key: 'colour', label: 'Colour', type: 'string', required: true, level: 'variant' },
      ],
    },
    {
      slug: 'footwear-sneakers',
      name: 'Sneakers & Footwear',
      description: 'Performance running shoes and everyday street sneakers.',
      displayOrder: 16,
      attributeSchema: [
        { key: 'upperMaterial', label: 'Upper Material', type: 'string', required: false, level: 'product' },
        { key: 'size', label: 'UK Size', type: 'string', required: true, level: 'variant' },
      ],
    },
    {
      slug: 'mens-fashion',
      name: 'Apparel & Fashion',
      description: 'Breathable handspun cotton-linen kurtas and everyday wear.',
      displayOrder: 17,
      attributeSchema: [
        { key: 'material', label: 'Material', type: 'string', required: true, level: 'product' },
        { key: 'size', label: 'Size', type: 'string', required: true, level: 'variant' },
      ],
    },
    {
      slug: 'kitchen-appliances',
      name: 'Kitchen Appliances',
      description: 'Smart digital air fryers and modern countertop essentials.',
      displayOrder: 18,
      attributeSchema: [
        { key: 'wattage', label: 'Power', type: 'string', required: false, level: 'product' },
        { key: 'capacity', label: 'Capacity', type: 'string', required: true, level: 'variant' },
      ],
    },
  ];

  const catMap = new Map<string, string>();
  for (const cat of showcaseCategories) {
    await db
      .insert(schema.categories)
      .values({
        slug: cat.slug,
        name: cat.name,
        description: cat.description,
        status: 'ACTIVE',
        isRegulated: false,
        isDemo: false,
        displayOrder: cat.displayOrder,
        seoTitle: cat.name,
        seoDescription: cat.description,
        attributeSchema: cat.attributeSchema,
      })
      .onConflictDoNothing();
    const [row] = await db
      .select({ id: schema.categories.id })
      .from(schema.categories)
      .where(eq(schema.categories.slug, cat.slug))
      .limit(1);
    if (row) catMap.set(cat.slug, row.id);
  }

  const showcaseBrands = [
    { slug: 'kisanpure', name: 'KisanPure', description: 'Direct-from-orchard Indian produce.' },
    { slug: 'dairycraft', name: 'DairyCraft', description: 'Single-origin A2 dairy and artisan bakery.' },
    { slug: 'brewbox', name: 'BrewBox', description: 'Small-batch Chikmagalur cold brews.' },
    { slug: 'spiceroute', name: 'SpiceRoute', description: 'Hand-cooked Indian spice snacks.' },
    { slug: 'voltedge', name: 'VoltEdge', description: 'Next-gen 5G smartphones and OLED laptops.' },
    { slug: 'aurasound', name: 'AuraSound', description: 'Precision acoustic wireless audio.' },
    { slug: 'urbanstep', name: 'UrbanStep', description: 'Engineered knit running and lifestyle footwear.' },
    { slug: 'loomcraft-india', name: 'LoomCraft', description: 'Handspun Indian cotton-linen apparel.' },
    { slug: 'hearthveda-home', name: 'HearthVeda', description: 'Modern smart kitchen appliances.' },
  ];

  const brandMap = new Map<string, string>();
  for (const br of showcaseBrands) {
    await db
      .insert(schema.brands)
      .values({
        slug: br.slug,
        name: br.name,
        description: br.description,
        status: 'ACTIVE',
        isDemo: false,
        demoDisclaimer: null,
      })
      .onConflictDoNothing();
    const [row] = await db
      .select({ id: schema.brands.id })
      .from(schema.brands)
      .where(eq(schema.brands.slug, br.slug))
      .limit(1);
    if (row) brandMap.set(br.slug, row.id);
  }

  const showcaseVendors = [
    {
      slug: 'blinkfresh-express-hub',
      displayName: 'BlinkFresh Dark Store',
      legalName: 'BlinkFresh Hyperlocal Fulfilment Pvt Ltd',
    },
    {
      slug: 'cloudtail-india-retail',
      displayName: 'CloudTail India Retail',
      legalName: 'CloudTail Commerce India Pvt Ltd',
    },
    {
      slug: 'supercomnet-direct',
      displayName: 'SuperComNet Direct',
      legalName: 'SuperComNet Electronics Distributors LLP',
    },
  ];

  const vendorMap = new Map<string, string>();
  for (const sv of showcaseVendors) {
    await db
      .insert(schema.vendors)
      .values({
        slug: sv.slug,
        displayName: sv.displayName,
        publicStoreName: sv.displayName,
        legalName: sv.legalName,
        businessType: 'PRIVATE_LIMITED',
        status: 'APPROVED',
        kycStatus: 'APPROVED',
        externalGovKycStatus: 'NOT_AVAILABLE_EXTERNAL_DEPENDENCY',
        isDemo: false,
        demoDisclaimer: null,
        approvedAt: new Date(),
      })
      .onConflictDoNothing();
    const [row] = await db
      .select({ id: schema.vendors.id })
      .from(schema.vendors)
      .where(eq(schema.vendors.slug, sv.slug))
      .limit(1);
    if (row) vendorMap.set(sv.slug, row.id);
  }

  const showcaseProducts: Array<{
    slug: string;
    name: string;
    description: string;
    categorySlug: string;
    brandSlug: string;
    assetFile: string;
    attributes: Record<string, unknown>;
    searchKeywords: string;
    variants: Array<{
      sku: string;
      title: string;
      attributes: Record<string, unknown>;
      weightGrams: number;
      offers: Array<{
        vendorSlug: string;
        sellerSku: string;
        pricePaise: number;
        compareAtPricePaise: number;
        handlingDays: number;
        conditionNote: string;
      }>;
    }>;
  }> = [
    {
      slug: 'kisanpure-ratnagiri-alphonso-mangoes',
      name: 'Ratnagiri Alphonso Mangoes (GI Tagged)',
      description:
        'Naturally ripened, carbide-free Ratnagiri Hapus mangoes packed fresh at dark stores for 12-minute doorstep delivery.',
      categorySlug: 'groceries-fresh',
      brandSlug: 'kisanpure',
      assetFile: 'alphonso-mangoes.jpg',
      attributes: {
        origin: 'Ratnagiri, Maharashtra',
        fulfillmentMode: 'QUICK',
        etaText: '12 mins',
        rating: 4.8,
        reviewCount: 2430,
        badge: 'FRESH PICK',
        highlights: ['100% Carbide-Free', 'GI Certified Ratnagiri', 'Chilled Dark-Store Pack'],
      },
      searchKeywords: 'alphonso mangoes hapus fresh fruits blinkit quick grocery',
      variants: [
        {
          sku: 'KP-MANGO-4PC-800G',
          title: '4 Pieces (800g Box)',
          attributes: { packSize: '4 Pieces (800g)' },
          weightGrams: 800,
          offers: [
            {
              vendorSlug: 'blinkfresh-express-hub',
              sellerSku: 'BF-KP-MANGO-4PC',
              pricePaise: 54900,
              compareAtPricePaise: 69900,
              handlingDays: 0,
              conditionNote: 'Packed fresh at local dark store · 12 min express dispatch',
            },
          ],
        },
        {
          sku: 'KP-MANGO-6PC-1200G',
          title: '6 Pieces (1.2kg Family Box)',
          attributes: { packSize: '6 Pieces (1.2kg)' },
          weightGrams: 1200,
          offers: [
            {
              vendorSlug: 'blinkfresh-express-hub',
              sellerSku: 'BF-KP-MANGO-6PC',
              pricePaise: 79900,
              compareAtPricePaise: 99900,
              handlingDays: 0,
              conditionNote: 'Packed fresh at local dark store · 12 min express dispatch',
            },
          ],
        },
      ],
    },
    {
      slug: 'dairycraft-a2-gir-cow-milk',
      name: 'DairyCraft A2 Gir Cow Farm Milk (Glass Bottle)',
      description:
        'Chilled, hormone-free A2 milk from grass-fed Gir cows delivered in sealed reusable glass bottles within 12 minutes.',
      categorySlug: 'dairy-breakfast',
      brandSlug: 'dairycraft',
      assetFile: 'farm-milk.jpg',
      attributes: {
        shelfLife: '48 Hours Chilled',
        fulfillmentMode: 'QUICK',
        etaText: '10 mins',
        rating: 4.9,
        reviewCount: 4180,
        badge: 'MORNING ESSENTIAL',
        highlights: ['Single-Origin A2 Protein', '4°C Cold-Chain', 'Zero Preservatives'],
      },
      searchKeywords: 'a2 milk dairy cow glass bottle breakfast fresh quick',
      variants: [
        {
          sku: 'DC-MILK-500ML',
          title: '500 ml Chilled Bottle',
          attributes: { packSize: '500 ml' },
          weightGrams: 720,
          offers: [
            {
              vendorSlug: 'blinkfresh-express-hub',
              sellerSku: 'BF-DC-MILK-500',
              pricePaise: 7500,
              compareAtPricePaise: 8500,
              handlingDays: 0,
              conditionNote: '4°C insulated dark-store delivery',
            },
          ],
        },
        {
          sku: 'DC-MILK-1000ML',
          title: '1 Litre Chilled Bottle',
          attributes: { packSize: '1 Litre' },
          weightGrams: 1350,
          offers: [
            {
              vendorSlug: 'blinkfresh-express-hub',
              sellerSku: 'BF-DC-MILK-1L',
              pricePaise: 13900,
              compareAtPricePaise: 16000,
              handlingDays: 0,
              conditionNote: '4°C insulated dark-store delivery',
            },
          ],
        },
      ],
    },
    {
      slug: 'dairycraft-sourdough-eggs-combo',
      name: 'Multigrain Sourdough & Free-Range Brown Eggs',
      description:
        'Same-morning stone-baked multigrain sourdough loaf paired with 6 nutrient-rich free-range brown farm eggs.',
      categorySlug: 'dairy-breakfast',
      brandSlug: 'dairycraft',
      assetFile: 'artisan-bread-eggs.jpg',
      attributes: {
        shelfLife: '4 Days',
        fulfillmentMode: 'QUICK',
        etaText: '12 mins',
        rating: 4.7,
        reviewCount: 1290,
        badge: 'BREAKFAST COMBO',
        highlights: ['24-Hour Fermented Sourdough', '6 Free-Range Eggs', 'Baked Today'],
      },
      searchKeywords: 'sourdough bread brown eggs breakfast bakery quick grocery',
      variants: [
        {
          sku: 'DC-BREAD-EGGS-COMBO',
          title: '400g Loaf + 6 Brown Eggs',
          attributes: { packSize: '400g + 6 Eggs' },
          weightGrams: 780,
          offers: [
            {
              vendorSlug: 'blinkfresh-express-hub',
              sellerSku: 'BF-DC-BRUNCH-1',
              pricePaise: 24900,
              compareAtPricePaise: 29500,
              handlingDays: 0,
              conditionNote: 'Fresh morning batch from dark store',
            },
          ],
        },
      ],
    },
    {
      slug: 'brewbox-chikmagalur-cold-brew',
      name: 'BrewBox Chikmagalur Arabica Cold Brew Coffee',
      description:
        '18-hour slow-steeped single-estate Chikmagalur 100% Arabica iced cold brew with smooth dark-chocolate notes.',
      categorySlug: 'snacks-beverages',
      brandSlug: 'brewbox',
      assetFile: 'cold-brew-coffee.jpg',
      attributes: {
        dietary: 'Zero Sugar · Vegan',
        fulfillmentMode: 'QUICK',
        etaText: '11 mins',
        rating: 4.8,
        reviewCount: 980,
        badge: 'CHILLED',
        highlights: ['100% Chikmagalur Arabica', 'Zero Added Sugar', 'Served Chilled'],
      },
      searchKeywords: 'cold brew coffee iced arabica beverage drink quick',
      variants: [
        {
          sku: 'BB-COLD-250ML',
          title: '250 ml Chilled Bottle',
          attributes: { packSize: '250 ml' },
          weightGrams: 410,
          offers: [
            {
              vendorSlug: 'blinkfresh-express-hub',
              sellerSku: 'BF-BB-COLD-250',
              pricePaise: 14500,
              compareAtPricePaise: 17500,
              handlingDays: 0,
              conditionNote: 'Delivered chilled from dark store',
            },
          ],
        },
        {
          sku: 'BB-COLD-4PACK',
          title: 'Pack of 4 (4 × 250 ml)',
          attributes: { packSize: '1 Litre (4 Pack)' },
          weightGrams: 1640,
          offers: [
            {
              vendorSlug: 'blinkfresh-express-hub',
              sellerSku: 'BF-BB-COLD-4PK',
              pricePaise: 52000,
              compareAtPricePaise: 70000,
              handlingDays: 0,
              conditionNote: 'Value 4-pack · chilled express delivery',
            },
          ],
        },
      ],
    },
    {
      slug: 'spiceroute-malabar-kettle-chips',
      name: 'SpiceRoute Malabar Pepper & Chilli Kettle Chips',
      description:
        'Small-batch thick-cut potato chips kettle-cooked in cold-pressed sunflower oil and tossed with Tellicherry black pepper & Guntur chilli.',
      categorySlug: 'snacks-beverages',
      brandSlug: 'spiceroute',
      assetFile: 'kettle-chips-snacks.jpg',
      attributes: {
        dietary: 'Vegetarian · No Palm Oil',
        fulfillmentMode: 'QUICK',
        etaText: '12 mins',
        rating: 4.6,
        reviewCount: 3120,
        badge: 'BESTSELLER',
        highlights: ['Zero Palm Oil', 'Tellicherry Pepper', 'Extra Crunch Kettle Cut'],
      },
      searchKeywords: 'chips snacks masala kettle potato namkeen quick',
      variants: [
        {
          sku: 'SR-CHIPS-150G',
          title: '150g Party Pack',
          attributes: { packSize: '150g' },
          weightGrams: 165,
          offers: [
            {
              vendorSlug: 'blinkfresh-express-hub',
              sellerSku: 'BF-SR-CHIPS-150',
              pricePaise: 9900,
              compareAtPricePaise: 12000,
              handlingDays: 0,
              conditionNote: 'Instant snack dispatch · 12 mins',
            },
          ],
        },
        {
          sku: 'SR-CHIPS-300G',
          title: '300g Family Pack',
          attributes: { packSize: '300g' },
          weightGrams: 330,
          offers: [
            {
              vendorSlug: 'blinkfresh-express-hub',
              sellerSku: 'BF-SR-CHIPS-300',
              pricePaise: 18900,
              compareAtPricePaise: 24000,
              handlingDays: 0,
              conditionNote: 'Instant snack dispatch · 12 mins',
            },
          ],
        },
      ],
    },
    {
      slug: 'voltedge-obsidian-x1-5g',
      name: 'VoltEdge Obsidian X1 5G (120Hz AMOLED, 50MP OIS)',
      description:
        'Flagship 5G smartphone featuring a 6.7-inch LTPO AMOLED 120Hz display, Snapdragon 8-series silicon, 50MP Sony OIS triple camera, and 80W fast charging.',
      categorySlug: 'smartphones-5g',
      brandSlug: 'voltedge',
      assetFile: 'smartphone-pro.jpg',
      attributes: {
        connectivity: '5G SA/NSA, Wi-Fi 7, Bluetooth 5.4, NFC',
        fulfillmentMode: 'MARKETPLACE',
        etaText: '2 days',
        rating: 4.7,
        reviewCount: 6840,
        badge: 'TOP RATED',
        highlights: ['6.7" 120Hz LTPO AMOLED', '50MP OIS Triple Camera', '5500mAh · 80W Flash Charge'],
      },
      searchKeywords: 'smartphone 5g mobile phone amoled flagship flipkart',
      variants: [
        {
          sku: 'VE-OBS-128-BURG',
          title: '128GB · Burgundy Titanium',
          attributes: { storageCapacity: '128GB', colour: 'Burgundy Titanium' },
          weightGrams: 192,
          offers: [
            {
              vendorSlug: 'cloudtail-india-retail',
              sellerSku: 'CT-VE-OBS-128',
              pricePaise: 3499900,
              compareAtPricePaise: 4199900,
              handlingDays: 1,
              conditionNote: '1 Year Brand Warranty · Open-Box Delivery',
            },
            {
              vendorSlug: 'supercomnet-direct',
              sellerSku: 'SC-VE-OBS-128',
              pricePaise: 3579900,
              compareAtPricePaise: 4199900,
              handlingDays: 2,
              conditionNote: '1 Year Brand Warranty · GST Invoice Included',
            },
          ],
        },
        {
          sku: 'VE-OBS-256-SLATE',
          title: '256GB · Slate Titanium',
          attributes: { storageCapacity: '256GB', colour: 'Slate Titanium' },
          weightGrams: 192,
          offers: [
            {
              vendorSlug: 'cloudtail-india-retail',
              sellerSku: 'CT-VE-OBS-256',
              pricePaise: 3899900,
              compareAtPricePaise: 4599900,
              handlingDays: 1,
              conditionNote: '1 Year Brand Warranty · Open-Box Delivery',
            },
          ],
        },
      ],
    },
    {
      slug: 'voltedge-airbook-14-oled',
      name: 'VoltEdge AirBook 14 OLED Ultrabook (16GB / 512GB)',
      description:
        'Ultra-thin 1.18 kg CNC aluminum laptop with a 2.8K 120Hz OLED display, 16GB LPDDR5X RAM, 512GB NVMe SSD, and 16-hour battery life.',
      categorySlug: 'laptops-computing',
      brandSlug: 'voltedge',
      assetFile: 'ultrabook-laptop.jpg',
      attributes: {
        processor: 'Core Ultra 7 · 16-Core',
        fulfillmentMode: 'MARKETPLACE',
        etaText: '2-3 days',
        rating: 4.8,
        reviewCount: 1920,
        badge: 'EXCHANGE AVAILABLE',
        highlights: ['2.8K 120Hz OLED Display', '16GB LPDDR5X · 512GB Gen4 SSD', '1.18 kg CNC Aluminum'],
      },
      searchKeywords: 'laptop ultrabook oled notebook computer voltedge',
      variants: [
        {
          sku: 'VE-AIR14-16-512',
          title: '16GB RAM / 512GB SSD · Silver',
          attributes: { configuration: '16GB / 512GB SSD' },
          weightGrams: 1180,
          offers: [
            {
              vendorSlug: 'cloudtail-india-retail',
              sellerSku: 'CT-VE-AIR14',
              pricePaise: 6499000,
              compareAtPricePaise: 7999000,
              handlingDays: 1,
              conditionNote: '1 Year Onsite Warranty · Open-Box Inspection',
            },
            {
              vendorSlug: 'supercomnet-direct',
              sellerSku: 'SC-VE-AIR14',
              pricePaise: 6649000,
              compareAtPricePaise: 7999000,
              handlingDays: 2,
              conditionNote: '1 Year Onsite Warranty · Free Sleeve Included',
            },
          ],
        },
      ],
    },
    {
      slug: 'aurasound-pro-anc-earbuds',
      name: 'AuraSound Pro 48dB Hybrid ANC Wireless Earbuds',
      description:
        '11mm dual dynamic drivers with LDAC Hi-Res audio, 48dB adaptive noise cancellation, 42-hour case battery, and dual-device multipoint.',
      categorySlug: 'audio-wearables',
      brandSlug: 'aurasound',
      assetFile: 'anc-earbuds.jpg',
      attributes: {
        connectivity: 'Bluetooth 5.4, LDAC, Multipoint',
        fulfillmentMode: 'MARKETPLACE',
        etaText: '1-2 days',
        rating: 4.6,
        reviewCount: 5410,
        badge: 'DEAL OF THE DAY',
        highlights: ['48dB Hybrid ANC', '42 Hours Total Playback', 'IP55 Sweat & Rain Resistant'],
      },
      searchKeywords: 'earbuds wireless anc bluetooth tws audio headphones',
      variants: [
        {
          sku: 'AS-PRO-CHARCOAL',
          title: 'Matte Charcoal & Champagne Gold',
          attributes: { colour: 'Matte Charcoal & Gold' },
          weightGrams: 54,
          offers: [
            {
              vendorSlug: 'supercomnet-direct',
              sellerSku: 'SC-AS-PRO-BLK',
              pricePaise: 399900,
              compareAtPricePaise: 699900,
              handlingDays: 1,
              conditionNote: '7-Day Replacement · 1 Year Warranty',
            },
            {
              vendorSlug: 'cloudtail-india-retail',
              sellerSku: 'CT-AS-PRO-BLK',
              pricePaise: 419900,
              compareAtPricePaise: 699900,
              handlingDays: 1,
              conditionNote: '1 Year Brand Warranty',
            },
          ],
        },
      ],
    },
    {
      slug: 'urbanstep-velocity-knit-runners',
      name: 'UrbanStep Velocity Knit Running Sneakers',
      description:
        'Breathable 3D-engineered mesh upper with responsive nitrogen-infused foam midsole and high-abrasion rubber outsole built for Indian roads.',
      categorySlug: 'footwear-sneakers',
      brandSlug: 'urbanstep',
      assetFile: 'running-sneakers.jpg',
      attributes: {
        upperMaterial: 'Breathable 3D Engineered Knit',
        fulfillmentMode: 'MARKETPLACE',
        etaText: '2-3 days',
        rating: 4.5,
        reviewCount: 2150,
        badge: 'TRENDING',
        highlights: ['Nitrogen Cushion Midsole', 'Ultra-Light 245g', '14-Day Easy Size Exchange'],
      },
      searchKeywords: 'shoes sneakers running sports footwear urbanstep',
      variants: [
        {
          sku: 'US-VEL-UK8',
          title: 'UK 8 · Cream & Burgundy',
          attributes: { size: 'UK 8' },
          weightGrams: 490,
          offers: [
            {
              vendorSlug: 'cloudtail-india-retail',
              sellerSku: 'CT-US-VEL-UK8',
              pricePaise: 329900,
              compareAtPricePaise: 499900,
              handlingDays: 1,
              conditionNote: '14-Day Free Size Exchange',
            },
          ],
        },
        {
          sku: 'US-VEL-UK9',
          title: 'UK 9 · Cream & Burgundy',
          attributes: { size: 'UK 9' },
          weightGrams: 510,
          offers: [
            {
              vendorSlug: 'cloudtail-india-retail',
              sellerSku: 'CT-US-VEL-UK9',
              pricePaise: 329900,
              compareAtPricePaise: 499900,
              handlingDays: 1,
              conditionNote: '14-Day Free Size Exchange',
            },
          ],
        },
      ],
    },
    {
      slug: 'loomcraft-handspun-linen-kurta',
      name: 'LoomCraft Handspun Linen-Cotton Mandarin Kurta',
      description:
        'Pre-washed breathable 70% combed cotton, 30% European flax linen kurta tailored with a structured mandarin collar and coconut-shell buttons.',
      categorySlug: 'mens-fashion',
      brandSlug: 'loomcraft-india',
      assetFile: 'cotton-kurta.jpg',
      attributes: {
        material: '70% Combed Cotton, 30% Linen',
        fulfillmentMode: 'MARKETPLACE',
        etaText: '2-3 days',
        rating: 4.7,
        reviewCount: 1640,
        badge: 'HANDLOOM EDIT',
        highlights: ['Pre-Washed Zero Shrink', 'Breathable Summer Weave', '14-Day Easy Returns'],
      },
      searchKeywords: 'kurta shirt linen cotton mens fashion ethnic apparel',
      variants: [
        {
          sku: 'LC-KURTA-M-BURG',
          title: 'Size M · Deep Burgundy',
          attributes: { size: 'M' },
          weightGrams: 270,
          offers: [
            {
              vendorSlug: 'cloudtail-india-retail',
              sellerSku: 'CT-LC-KURTA-M',
              pricePaise: 189900,
              compareAtPricePaise: 279900,
              handlingDays: 1,
              conditionNote: '14-Day Easy Return & Exchange',
            },
          ],
        },
        {
          sku: 'LC-KURTA-L-BURG',
          title: 'Size L · Deep Burgundy',
          attributes: { size: 'L' },
          weightGrams: 290,
          offers: [
            {
              vendorSlug: 'cloudtail-india-retail',
              sellerSku: 'CT-LC-KURTA-L',
              pricePaise: 189900,
              compareAtPricePaise: 279900,
              handlingDays: 1,
              conditionNote: '14-Day Easy Return & Exchange',
            },
          ],
        },
      ],
    },
    {
      slug: 'hearthveda-digital-air-fryer-5l',
      name: 'HearthVeda Digital Copper-Accent Air Fryer (5.5L)',
      description:
        '1700W Rapid-Air 360° convection air fryer with 8 one-touch Indian presets, ceramic non-stick basket, and up to 85% less oil.',
      categorySlug: 'kitchen-appliances',
      brandSlug: 'hearthveda-home',
      assetFile: 'air-fryer.jpg',
      attributes: {
        wattage: '1700W · 230V Indian Plug',
        fulfillmentMode: 'MARKETPLACE',
        etaText: '2 days',
        rating: 4.8,
        reviewCount: 3890,
        badge: 'PHILPZO CHOICE',
        highlights: ['5.5L Family Basket', '8 One-Touch Presets', '2 Year Home Service Warranty'],
      },
      searchKeywords: 'air fryer kitchen appliance cooking healthy home hearthveda',
      variants: [
        {
          sku: 'HV-AF55-BLK-COP',
          title: '5.5 Litre · Matte Black & Copper',
          attributes: { capacity: '5.5 Litre' },
          weightGrams: 4600,
          offers: [
            {
              vendorSlug: 'supercomnet-direct',
              sellerSku: 'SC-HV-AF55',
              pricePaise: 549900,
              compareAtPricePaise: 849900,
              handlingDays: 1,
              conditionNote: '2 Year Manufacturer Warranty',
            },
            {
              vendorSlug: 'cloudtail-india-retail',
              sellerSku: 'CT-HV-AF55',
              pricePaise: 569900,
              compareAtPricePaise: 849900,
              handlingDays: 2,
              conditionNote: '2 Year Manufacturer Warranty',
            },
          ],
        },
      ],
    },
  ];

  let productsSeeded = 0;
  let offersSeeded = 0;

  for (const sp of showcaseProducts) {
    const existing = await db
      .select({ id: schema.products.id })
      .from(schema.products)
      .where(eq(schema.products.slug, sp.slug))
      .limit(1);

    if (existing.length > 0) {
      continue;
    }

    const categoryId = catMap.get(sp.categorySlug);
    const brandId = brandMap.get(sp.brandSlug);
    if (!categoryId || !brandId) continue;

    const [insertedProduct] = await db
      .insert(schema.products)
      .values({
        slug: sp.slug,
        name: sp.name,
        description: sp.description,
        categoryId,
        brandId,
        moderationStatus: 'APPROVED',
        publicationStatus: 'PUBLISHED',
        isDemo: false,
        demoLabel: null,
        attributes: sp.attributes,
        searchKeywords: sp.searchKeywords,
        lastModeratedBy: modUserId,
        lastModeratedAt: new Date(),
      })
      .returning();

    if (!insertedProduct) continue;
    productsSeeded += 1;

    const asset = loadShowcaseAssetBuffer(sp.assetFile);
    const imgBuffer = asset ? asset.buffer : generateDemoPng(85, 38, 58);
    const mimeType = asset ? asset.mimeType : 'image/png';
    const ext = asset ? 'jpg' : 'png';
    const sha256 = createHash('sha256').update(imgBuffer).digest('hex');
    const objectKey = `catalog/showcase/${insertedProduct.id}/primary.${ext}`;

    if (s3Available) {
      await s3.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: objectKey,
          Body: imgBuffer,
          ContentType: mimeType,
        }),
      );
    }

    await db.insert(schema.mediaAssets).values({
      productId: insertedProduct.id,
      storageProvider: s3Available ? 's3_seaweedfs' : 'local_seed',
      bucket,
      objectKey,
      mimeType,
      sizeBytes: imgBuffer.length,
      checksumSha256: sha256,
      widthPx: 1024,
      heightPx: 1024,
      altText: sp.name,
      provenanceSource: 'DEMO_SYNTHETIC',
      rightsLicenseBasis: 'PHILPZO generated studio catalog asset',
      uploadStatus: 'UPLOADED',
      moderationStatus: 'APPROVED',
      displayOrder: 0,
      isDemo: false,
    });

    if (modUserId) {
      await db.insert(schema.catalogModerationRecords).values({
        productId: insertedProduct.id,
        moderatorUserId: modUserId,
        fromStatus: 'PENDING_REVIEW',
        toStatus: 'APPROVED',
        decision: 'APPROVED',
        reason: 'Showcase catalog publication',
      });
    }

    for (let idx = 0; idx < sp.variants.length; idx++) {
      const v = sp.variants[idx]!;
      const [insertedVariant] = await db
        .insert(schema.productVariants)
        .values({
          productId: insertedProduct.id,
          sku: v.sku,
          title: v.title,
          attributes: v.attributes,
          weightGrams: v.weightGrams,
          displayOrder: idx,
          status: 'ACTIVE',
          isDemo: false,
        })
        .returning();

      if (!insertedVariant) continue;

      for (const off of v.offers) {
        const vendorId = vendorMap.get(off.vendorSlug);
        if (!vendorId) continue;

        const existingOffer = await db
          .select({ id: schema.vendorOffers.id })
          .from(schema.vendorOffers)
          .where(eq(schema.vendorOffers.sellerSku, off.sellerSku))
          .limit(1);

        if (existingOffer.length === 0) {
          await db.insert(schema.vendorOffers).values({
            vendorId,
            productId: insertedProduct.id,
            productVariantId: insertedVariant.id,
            sellerSku: off.sellerSku,
            currency: 'INR',
            pricePaise: off.pricePaise,
            compareAtPricePaise: off.compareAtPricePaise,
            conditionNote: off.conditionNote,
            dispatchHandlingDays: off.handlingDays,
            status: 'ACTIVE',
            moderationStatus: 'APPROVED',
            isDemo: false,
            submittedAt: new Date(),
            approvedAt: new Date(),
            lastModeratedBy: modUserId,
            lastModeratedAt: new Date(),
          });
          offersSeeded += 1;
        }
      }
    }
  }

  return { productsSeeded, offersSeeded };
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
