import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createConfiguredApp } from '../src/app.factory';

describe('Phase 1 API Health & Readiness Integration', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const built = await createConfiguredApp();
    app = built.app;
    await app.init();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('GET /api/v1/health returns envelope with correlationId', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/health')
      .set('X-Correlation-Id', 'phase1-health-check')
      .expect(200);

    expect(res.headers['x-correlation-id']).toBe('phase1-health-check');
    expect(res.body.data.status).toBe('ok');
    expect(res.body.meta.requestId).toBe('phase1-health-check');
  });

  it('GET /api/v1/ready verifies live PostgreSQL + PostGIS and Redis', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/ready').expect(200);

    expect(res.body.data.status).toBe('ready');
    expect(res.body.data.checks.database).toBe('ok');
    expect(res.body.data.checks.redis).toBe('ok');
    expect(res.body.data.checks.postgis).toBeTruthy();
  });
});
