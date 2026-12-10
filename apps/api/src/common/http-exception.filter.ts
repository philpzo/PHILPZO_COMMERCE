import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus } from '@nestjs/common';
import { createErrorEnvelope, type ApiErrorDetail } from '@philpzo/contracts';
import { createStructuredLogger } from '@philpzo/observability';
import type { Response } from 'express';
import type { RequestWithCorrelation } from './correlation.middleware';

const logger = createStructuredLogger('philpzo-api');

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<RequestWithCorrelation>();
    const res = ctx.getResponse<Response>();
    const requestId = req.correlationId ?? 'unknown';

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();

      let code = statusToCode(status);
      let message = exception.message;
      let details: ApiErrorDetail[] | undefined;

      if (typeof body === 'object' && body !== null) {
        const record = body as Record<string, unknown>;
        if (typeof record.code === 'string') {
          code = record.code;
        }
        if (typeof record.message === 'string') {
          message = record.message;
        } else if (Array.isArray(record.message)) {
          message = 'Validation failed';
          details = record.message.map((m) => ({ issue: String(m) }));
        }
        if (Array.isArray(record.details)) {
          details = record.details as ApiErrorDetail[];
        }
      }

      res.status(status).json(createErrorEnvelope(code, message, requestId, details));
      return;
    }

    logger.error(
      'Unhandled exception',
      {
        path: req.url,
        method: req.method,
        errorName: exception instanceof Error ? exception.name : 'UnknownError',
      },
      requestId,
    );

    res
      .status(HttpStatus.INTERNAL_SERVER_ERROR)
      .json(createErrorEnvelope('INTERNAL_ERROR', 'An unexpected error occurred', requestId));
  }
}

function statusToCode(status: number): string {
  switch (status) {
    case HttpStatus.BAD_REQUEST:
      return 'VALIDATION_ERROR';
    case HttpStatus.UNAUTHORIZED:
      return 'UNAUTHENTICATED';
    case HttpStatus.FORBIDDEN:
      return 'FORBIDDEN';
    case HttpStatus.NOT_FOUND:
      return 'NOT_FOUND';
    case HttpStatus.CONFLICT:
      return 'CONFLICT';
    case HttpStatus.UNPROCESSABLE_ENTITY:
      return 'DOMAIN_VALIDATION';
    case HttpStatus.TOO_MANY_REQUESTS:
      return 'RATE_LIMITED';
    case HttpStatus.SERVICE_UNAVAILABLE:
      return 'SERVICE_UNAVAILABLE';
    default:
      return 'INTERNAL_ERROR';
  }
}
