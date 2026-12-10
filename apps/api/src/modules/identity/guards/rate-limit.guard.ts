import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
} from '@nestjs/common';
import type Redis from 'ioredis';
import type { RequestWithCorrelation } from '../../../common/correlation.middleware';
import { REDIS_CLIENT } from '../../../infra/redis.module';

@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly memoryBuckets = new Map<string, { count: number; resetAt: number }>();
  private readonly windowSeconds = 60;
  private readonly maxRequests = 30;

  constructor(@Inject(REDIS_CLIENT) private readonly redis: Redis) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<RequestWithCorrelation>();
    const ip = req.ip || 'unknown';
    const route = req.path || 'auth';
    const key = `rl:${route}:${ip}`;

    if (this.redis && this.redis.status === 'ready') {
      const count = await this.redis.incr(key);
      if (count === 1) {
        await this.redis.expire(key, this.windowSeconds);
      }
      if (count > this.maxRequests) {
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

    const now = Date.now();
    const entry = this.memoryBuckets.get(key);
    if (!entry || entry.resetAt <= now) {
      this.memoryBuckets.set(key, { count: 1, resetAt: now + this.windowSeconds * 1000 });
      return true;
    }

    entry.count += 1;
    if (entry.count > this.maxRequests) {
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
