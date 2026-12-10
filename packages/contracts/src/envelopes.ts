import { z } from 'zod';

export const ApiMetaSchema = z.object({
  requestId: z.string().min(1),
});
export type ApiMeta = z.infer<typeof ApiMetaSchema>;

export const ApiErrorDetailSchema = z.object({
  field: z.string().optional(),
  issue: z.string(),
});
export type ApiErrorDetail = z.infer<typeof ApiErrorDetailSchema>;

export const ApiErrorEnvelopeSchema = z.object({
  error: z.object({
    code: z.string().min(1),
    message: z.string().min(1),
    details: z.array(ApiErrorDetailSchema).optional(),
  }),
  meta: ApiMetaSchema,
});
export type ApiErrorEnvelope = z.infer<typeof ApiErrorEnvelopeSchema>;

export interface ApiSuccessEnvelope<T> {
  data: T;
  meta: ApiMeta;
}

export function createSuccessEnvelope<T>(data: T, requestId: string): ApiSuccessEnvelope<T> {
  return {
    data,
    meta: { requestId },
  };
}

export function createErrorEnvelope(
  code: string,
  message: string,
  requestId: string,
  details?: ApiErrorDetail[],
): ApiErrorEnvelope {
  return {
    error: {
      code,
      message,
      ...(details && details.length > 0 ? { details } : {}),
    },
    meta: { requestId },
  };
}
