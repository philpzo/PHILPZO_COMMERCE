import { z } from 'zod';

const EnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'staging', 'production']).default('development'),
    API_PORT: z.coerce.number().int().positive().default(4000),
    API_PREFIX: z.string().default('api/v1'),
    CORS_ALLOWED_ORIGINS: z
      .string()
      .default(
        'http://localhost:3000,http://localhost:3001,http://localhost:3002,http://localhost:3003',
      ),
    DATABASE_URL: z.string().min(1),
    REDIS_URL: z.string().min(1).default('redis://localhost:6379'),
    JWT_ACCESS_SECRET: z.string().min(32),
    JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().positive().default(900),
    JWT_REFRESH_SECRET: z.string().min(32),
    JWT_REFRESH_TTL_SECONDS: z.coerce.number().int().positive().default(604800),
    MFA_ENCRYPTION_KEY: z.string().regex(/^[0-9a-fA-F]{64}$/, 'Must be 64 hex chars (32 bytes)'),
    AUTH_ISSUER: z.string().default('philpzo-commerce'),
    OTP_PROVIDER: z.enum(['local_dev', 'disabled']).default('local_dev'),
    OTP_DEV_ECHO_DISABLED_IN_PROD: z
      .string()
      .transform((v) => v !== 'false')
      .default('true'),
    PAYMENT_GATEWAY_PROVIDER: z.enum(['simulated_local', 'razorpay']).default('simulated_local'),
    S3_ENDPOINT: z.string().default('http://localhost:9000'),
    S3_REGION: z.string().default('ap-south-1'),
    S3_BUCKET_MEDIA: z.string().default('philpzo-dev-media'),
    S3_BUCKET_KYC_PRIVATE: z.string().default('philpzo-dev-kyc-private'),
    S3_ACCESS_KEY: z.string().default('philpzo_minio_dev_key'),
    S3_SECRET_KEY: z.string().default('philpzo_minio_dev_secret_change_me'),
    S3_FORCE_PATH_STYLE: z
      .string()
      .transform((v) => v !== 'false')
      .default('true'),
    MEDIA_MAX_UPLOAD_BYTES: z.coerce
      .number()
      .int()
      .positive()
      .default(5 * 1024 * 1024),
    KYC_MAX_UPLOAD_BYTES: z.coerce
      .number()
      .int()
      .positive()
      .default(10 * 1024 * 1024),
    SEARCH_PROVIDER: z.enum(['meilisearch', 'postgres_fallback']).default('meilisearch'),
    MEILISEARCH_URL: z.string().default('http://localhost:7700'),
    MEILISEARCH_MASTER_KEY: z.string().default(''),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production') {
      if (env.OTP_PROVIDER === 'local_dev') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['OTP_PROVIDER'],
          message: 'local_dev OTP provider is forbidden in production',
        });
      }
      if (env.PAYMENT_GATEWAY_PROVIDER === 'simulated_local') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['PAYMENT_GATEWAY_PROVIDER'],
          message: 'simulated_local payment gateway is forbidden in production',
        });
      }
    }
  });

export type ApiEnv = z.infer<typeof EnvSchema>;

export function loadApiEnv(raw: NodeJS.ProcessEnv = process.env): ApiEnv {
  const parsed = EnvSchema.safeParse(raw);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((i) => `${i.path.join('.') || 'env'}: ${i.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }
  return parsed.data;
}
