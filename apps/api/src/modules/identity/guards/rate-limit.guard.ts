import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  OnModuleDestroy,
} from '@nestjs/common';
import type Redis from 'ioredis';
import type { RequestWithCorrelation } from '../../../common/correlation.middleware';
import { REDIS_CLIENT } from '../../../infra/redis.module';

interface RateLimitConfig {
  windowSeconds: number;
  maxRequests: number;
  failClosed: boolean;
}

const DEFAULT_CONFIG: RateLimitConfig = {
  windowSeconds: 60,
  maxRequests: 30,
  failClosed: false,
};

const CRITICAL_ENDPOINTS = new Set([
  '/api/v1/auth/login',
  '/api/v1/auth/register',
  '/api/v1/auth/otp/request',
  '/api/v1/auth/otp/verify',
  '/api/v1/auth/recovery/confirm',
  '/api/v1/admin/mfa/enrol',
  '/api/v1/admin/mfa/verify',
]);

function extractClientIp(req: RequestWithCorrelation): string {
  // Check for forwarded headers in order of preference
  const forwarded = req.header('x-forwarded-for');
  if (forwarded) {
    const firstIp = forwarded.split(',')[0]?.trim();
    if (firstIp) {
      return firstIp;
    }
  }
  const realIp = req.header('x-real-ip')?.trim();
  if (realIp) {
    return realIp;
  }
  return req.ip || 'unknown';
}

function isCriticalEndpoint(path: string): boolean {
  return CRITICAL_ENDPOINTS.has(path);
}

@Injectable()
export class RateLimitGuard implements CanActivate, OnModuleDestroy {
  private readonly memoryBuckets = new Map<string, { count: number; resetAt: number }>();
  private config: RateLimitConfig;
  private readonly cleanupInterval: NodeJS.Timeout;

  constructor(
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {
    this.config = { ...DEFAULT_CONFIG };
    // Periodic cleanup of expired memory buckets
    this.cleanupInterval = setInterval(() => this.cleanupMemoryBuckets(), 60_000);
    this.cleanupInterval.unref?.();
  }

  private cleanupMemoryBuckets(): void {
    const now = Date.now();
    for (const [key, entry] of this.memoryBuckets.entries()) {
      if (entry.resetAt <= now) {
        this.memoryBuckets.delete(key);
      }
    }
    // Hard cap to prevent unbounded growth
    if (this.memoryBuckets.size > 10_000) {
      const entries = Array.from(this.memoryBuckets.entries());
      entries.sort((a, b) => a[1].resetAt - b[1].resetAt);
      const toDelete = entries.slice(0, entries.length - 8_000);
      for (const [key] of toDelete) {
        this.memoryBuckets.delete(key);
      }
    }
  }

  onModuleDestroy(): void {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
    }
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<RequestWithCorrelation>();
    const ip = extractClientIp(req);
    const route = req.path || 'auth';
    const key = `rl:${route}:${ip}`;
    const isCritical = isCriticalEndpoint(route);

    // Try Redis first
    if (this.redis && this.redis.status === 'ready') {
      let redisCount: number | null = null;
      try {
        const count = await this.redis.incr(key);
        if (count === 1) {
          await this.redis.expire(key, this.config.windowSeconds);
        }
        redisCount = count;
      } catch {
        // Redis error - fall through to memory fallback
      }
      if (redisCount !== null) {
        if (redisCount > this.config.maxRequests) {
          throw new HttpException(
            {
              code: 'RATE_LIMITED',
              message: 'Too many authentication requests; please retry shortly',
            },
            HttpStatus.TOO_MANY_REQUESTS,
          );
        }
        return true;
      }
    }

    // Memory fallback with explicit bounds
    const now = Date.now();
    const entry = this.memoryBuckets.get(key);
    if (!entry || entry.resetAt <= now) {
      this.memoryBuckets.set(key, { count: 1, resetAt: now + this.config.windowSeconds * 1000 });
      return true;
    }

    entry.count += 1;
    if (entry.count > this.config.maxRequests) {
      // On critical endpoints with failClosed, deny even if Redis is down
      if (isCritical && this.config.failClosed) {
        throw new HttpException(
          {
            code: 'RATE_LIMITED',
            message: 'Rate limit exceeded; service temporarily unavailable',
          },
          HttpStatus.SERVICE_UNAVAILABLE,
        );
      }
      throw new HttpException(
        {
          code: 'RATE_LIMITED',
          message: 'Too many authentication requests; please retry shortly',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return true;
  }

  // Allow configuration for testing
  setConfig(config: Partial<RateLimitConfig>): void {
    this.config = { ...this.config, ...config };
  }
}
