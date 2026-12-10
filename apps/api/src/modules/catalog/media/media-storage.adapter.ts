import {
  CreateBucketCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Inject, Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import type { ApiEnv } from '../../../common/env';
import { API_ENV } from '../../../infra/database.module';

export const ALLOWED_MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export const ALLOWED_KYC_MIME_TO_EXT: Record<string, string> = {
  ...ALLOWED_MIME_TO_EXT,
  'application/pdf': 'pdf',
};

export function validateKycDocumentMagicBytes(buffer: Buffer, claimedMimeType: string): boolean {
  if (buffer.length < 8) {
    return false;
  }
  if (claimedMimeType === 'application/pdf') {
    return (
      buffer[0] === 0x25 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x44 &&
      buffer[3] === 0x46 &&
      buffer[4] === 0x2d
    );
  }
  return validateImageMagicBytes(buffer, claimedMimeType);
}

export function generateSyntheticPdfBuffer(label = 'PHILPZO-DEMO-KYC'): Buffer {
  const safeLabel = label.replace(/[()\\]/g, '');
  const content = `%PDF-1.4\n1 0 obj<<>>endobj\n2 0 obj<<>>endobj\n3 0 obj<< /Length 44 >>stream\n(${safeLabel}) Tj\nendstream\nendobj\ntrailer<<>>\n%%EOF\n`;
  return Buffer.from(content, 'ascii');
}

export function validateImageMagicBytes(buffer: Buffer, claimedMimeType: string): boolean {
  if (buffer.length < 12) {
    return false;
  }
  switch (claimedMimeType) {
    case 'image/jpeg':
      return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    case 'image/png':
      return (
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47 &&
        buffer[4] === 0x0d &&
        buffer[5] === 0x0a &&
        buffer[6] === 0x1a &&
        buffer[7] === 0x0a
      );
    case 'image/webp':
      return (
        buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
        buffer.subarray(8, 12).toString('ascii') === 'WEBP'
      );
    default:
      return false;
  }
}

/**
 * Generates a real valid 64x64 solid-color PNG buffer (with valid CRC32 & IHDR/IDAT/IEND)
 * for synthetic DEMO catalog assets so local dev never relies on external hotlinked URLs.
 */
export function generateSyntheticPngBuffer(r: number, g: number, b: number): Buffer {
  const width = 64;
  const height = 64;
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  const ihdrData = Buffer.alloc(13);
  ihdrData.writeUInt32BE(width, 0);
  ihdrData.writeUInt32BE(height, 4);
  ihdrData[8] = 8; // bit depth
  ihdrData[9] = 2; // RGB color type
  ihdrData[10] = 0;
  ihdrData[11] = 0;
  ihdrData[12] = 0;

  const rowSize = 1 + width * 3;
  const rawPixels = Buffer.alloc(rowSize * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * rowSize;
    rawPixels[rowStart] = 0; // filter type None
    for (let x = 0; x < width; x++) {
      const px = rowStart + 1 + x * 3;
      rawPixels[px] = r;
      rawPixels[px + 1] = g;
      rawPixels[px + 2] = b;
    }
  }
  const idatData = deflateSync(rawPixels);

  return Buffer.concat([
    signature,
    makePngChunk('IHDR', ihdrData),
    makePngChunk('IDAT', idatData),
    makePngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function makePngChunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of buf) {
    crc ^= byte;
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

@Injectable()
export class MediaStorageAdapter {
  private readonly s3: S3Client;
  private readonly ensuredBuckets = new Set<string>();

  constructor(@Inject(API_ENV) private readonly env: ApiEnv) {
    this.s3 = new S3Client({
      endpoint: env.S3_ENDPOINT,
      region: env.S3_REGION,
      forcePathStyle: env.S3_FORCE_PATH_STYLE,
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
      credentials: {
        accessKeyId: env.S3_ACCESS_KEY,
        secretAccessKey: env.S3_SECRET_KEY,
      },
    });
  }

  async ensurePrivateBucket(bucketName: string = this.env.S3_BUCKET_MEDIA): Promise<void> {
    if (this.ensuredBuckets.has(bucketName)) {
      return;
    }
    try {
      await this.s3.send(new HeadBucketCommand({ Bucket: bucketName }));
      this.ensuredBuckets.add(bucketName);
    } catch {
      await this.s3.send(new CreateBucketCommand({ Bucket: bucketName }));
      this.ensuredBuckets.add(bucketName);
    }
  }

  async createPresignedPutUrl(
    objectKey: string,
    mimeType: string,
    expiresInSeconds = 300,
    bucketName: string = this.env.S3_BUCKET_MEDIA,
  ): Promise<string> {
    await this.ensurePrivateBucket(bucketName);
    const cmd = new PutObjectCommand({
      Bucket: bucketName,
      Key: objectKey,
      ContentType: mimeType,
    });
    return getSignedUrl(this.s3, cmd, { expiresIn: expiresInSeconds });
  }

  async putObject(
    objectKey: string,
    body: Buffer,
    mimeType: string,
    bucketName: string = this.env.S3_BUCKET_MEDIA,
  ): Promise<{ sha256: string }> {
    await this.ensurePrivateBucket(bucketName);
    await this.s3.send(
      new PutObjectCommand({
        Bucket: bucketName,
        Key: objectKey,
        Body: body,
        ContentType: mimeType,
      }),
    );
    return {
      sha256: createHash('sha256').update(body).digest('hex'),
    };
  }

  async inspectUploadedObject(
    objectKey: string,
    expectedMimeType: string,
    maxBytes: number,
    bucketName: string = this.env.S3_BUCKET_MEDIA,
    validator: (buf: Buffer, mime: string) => boolean = validateImageMagicBytes,
  ): Promise<{ sizeBytes: number; sha256: string; validMagic: boolean }> {
    const head = await this.s3.send(
      new HeadObjectCommand({
        Bucket: bucketName,
        Key: objectKey,
      }),
    );
    const sizeBytes = Number(head.ContentLength ?? 0);
    if (sizeBytes <= 0 || sizeBytes > maxBytes) {
      return { sizeBytes, sha256: '', validMagic: false };
    }

    const obj = await this.s3.send(
      new GetObjectCommand({
        Bucket: bucketName,
        Key: objectKey,
      }),
    );
    const bytes = await streamToBuffer(obj.Body);
    const validMagic =
      bytes.length > 0 && bytes.length <= maxBytes && validator(bytes, expectedMimeType);
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    return { sizeBytes: bytes.length, sha256, validMagic };
  }

  async getObjectBuffer(
    objectKey: string,
    bucketName: string = this.env.S3_BUCKET_MEDIA,
  ): Promise<Buffer> {
    const obj = await this.s3.send(
      new GetObjectCommand({
        Bucket: bucketName,
        Key: objectKey,
      }),
    );
    return streamToBuffer(obj.Body);
  }
}

async function streamToBuffer(body: unknown): Promise<Buffer> {
  if (!body) {
    return Buffer.alloc(0);
  }
  if (
    typeof (body as { transformToByteArray?: () => Promise<Uint8Array> }).transformToByteArray ===
    'function'
  ) {
    const arr = await (
      body as { transformToByteArray: () => Promise<Uint8Array> }
    ).transformToByteArray();
    return Buffer.from(arr);
  }
  const chunks: Buffer[] = [];
  for await (const chunk of body as AsyncIterable<Uint8Array | string>) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}
