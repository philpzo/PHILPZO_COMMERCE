import { Controller, Get, Inject, ServiceUnavailableException } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { checkDatabaseReadiness } from '@philpzo/database';
import type Redis from 'ioredis';
import type { Pool } from 'pg';
import { PG_POOL } from '../../infra/database.module';
import { REDIS_CLIENT } from '../../infra/redis.module';

@ApiTags('Health')
@Controller()
export class HealthController {
  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {}

  @Get('health')
  @ApiOperation({ summary: 'Liveness probe' })
  @ApiResponse({ status: 200, description: 'API process is alive' })
  getHealth() {
    return {
      status: 'ok',
      service: 'philpzo-api',
      timestamp: new Date().toISOString(),
    };
  }

  @Get('ready')
  @ApiOperation({ summary: 'Readiness probe checking PostgreSQL/PostGIS and Redis' })
  @ApiResponse({ status: 200, description: 'All core backing services are reachable' })
  @ApiResponse({ status: 503, description: 'One or more backing services are unavailable' })
  async getReady() {
    const dbCheck = await checkDatabaseReadiness(this.pool);
    let redisOk = false;
    try {
      if (this.redis.status === 'wait') {
        await this.redis.connect();
      }
      const pong = await this.redis.ping();
      redisOk = pong === 'PONG';
    } catch {
      redisOk = false;
    }

    if (!dbCheck.ok || !redisOk) {
      throw new ServiceUnavailableException({
        code: 'DEPENDENCY_UNAVAILABLE',
        message: 'One or more backing services are not ready',
        details: [
          ...(!dbCheck.ok ? [{ field: 'database', issue: dbCheck.error ?? 'unavailable' }] : []),
          ...(!redisOk ? [{ field: 'redis', issue: 'ping failed' }] : []),
        ],
      });
    }

    return {
      status: 'ready',
      checks: {
        database: 'ok',
        postgis: dbCheck.postgisVersion ?? 'ok',
        redis: 'ok',
      },
      timestamp: new Date().toISOString(),
    };
  }
}
