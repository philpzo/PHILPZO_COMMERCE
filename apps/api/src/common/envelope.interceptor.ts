import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { createSuccessEnvelope } from '@philpzo/contracts';
import { Observable, map } from 'rxjs';
import type { RequestWithCorrelation } from './correlation.middleware';

@Injectable()
export class EnvelopeInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest<RequestWithCorrelation>();
    const requestId = req.correlationId ?? 'unknown';

    return next.handle().pipe(
      map((payload) => {
        if (payload && typeof payload === 'object' && 'data' in payload && 'meta' in payload) {
          return payload;
        }
        return createSuccessEnvelope(payload, requestId);
      }),
    );
  }
}
