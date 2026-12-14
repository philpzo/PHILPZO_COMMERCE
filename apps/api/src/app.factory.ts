import { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { loadApiEnv } from './common/env';
import { EnvelopeInterceptor } from './common/envelope.interceptor';
import { HttpExceptionFilter } from './common/http-exception.filter';
import { AppModule } from './app.module';
import { json, raw } from 'express';

export async function createConfiguredApp(): Promise<{
  app: INestApplication;
  openApiDocument: ReturnType<typeof SwaggerModule.createDocument>;
}> {
  const env = loadApiEnv();
  const app = await NestFactory.create(AppModule, { bufferLogs: true });

  app.use(helmet());
  app.enableCors({
    origin: env.CORS_ALLOWED_ORIGINS.split(',').map((o) => o.trim()),
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key', 'X-Correlation-Id'],
  });

  // Global JSON parser with standard limit (100kb default)
  app.use(json({ limit: '100kb' }));

  // A6: Route-specific raw body parsing for binary upload endpoints
  // These routes need larger limits for binary image/PDF uploads
  const binaryUploadRoutes = [
    '/api/v1/catalog/media/:assetId/upload',
    '/api/v1/vendor/applications/kyc/:documentId/upload',
  ];

  for (const route of binaryUploadRoutes) {
    app.use(route, raw({
      type: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'application/octet-stream'],
      limit: env.MEDIA_MAX_UPLOAD_BYTES ? `${env.MEDIA_MAX_UPLOAD_BYTES / 1024}kb` : '5mb',
    }));
  }

  app.setGlobalPrefix('api/v1');
  app.useGlobalInterceptors(new EnvelopeInterceptor());
  app.useGlobalFilters(new HttpExceptionFilter());

  const swaggerConfig = new DocumentBuilder()
    .setTitle('PHILPZO Commerce API')
    .setDescription('PHILPZO Commerce Modular Monolith REST API (/api/v1)')
    .setVersion('0.1.0')
    .addBearerAuth()
    .build();

  const openApiDocument = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, openApiDocument);

  return { app, openApiDocument };
}
