import type {
  ApiErrorEnvelope,
  ApiSuccessEnvelope,
  AuthTokenPairResponse,
  LoginRequest,
  RegisterRequest,
} from '@philpzo/contracts';

export class ApiClientError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly requestId: string,
    public readonly details?: Array<{ field?: string; issue: string }>,
  ) {
    super(message);
    this.name = 'ApiClientError';
  }
}

export interface ApiClientOptions {
  baseUrl: string;
  getAccessToken?: () => string | null | undefined;
}

export class PhilpzoApiClient {
  private readonly baseUrl: string;
  private readonly getAccessToken?: () => string | null | undefined;

  constructor(options: ApiClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, '');
    this.getAccessToken = options.getAccessToken;
  }

  async request<T>(
    path: string,
    init: RequestInit & { correlationId?: string; idempotencyKey?: string } = {},
  ): Promise<ApiSuccessEnvelope<T>> {
    const headers = new Headers(init.headers);
    headers.set('Content-Type', 'application/json');
    headers.set('X-Correlation-Id', init.correlationId ?? crypto.randomUUID());

    if (init.idempotencyKey) {
      headers.set('Idempotency-Key', init.idempotencyKey);
    }
    const token = this.getAccessToken?.();
    if (token && !headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${token}`);
    }

    const res = await fetch(`${this.baseUrl}${path}`, {
      ...init,
      headers,
    });

    const json = (await res.json()) as ApiSuccessEnvelope<T> | ApiErrorEnvelope;
    if (!res.ok || 'error' in json) {
      const err = 'error' in json ? json : null;
      throw new ApiClientError(
        res.status,
        err?.error.code ?? 'HTTP_ERROR',
        err?.error.message ?? `Request failed with status ${res.status}`,
        err?.meta.requestId ?? 'unknown',
        err?.error.details,
      );
    }

    return json;
  }

  health() {
    return this.request<{ status: string; service: string; timestamp: string }>('/health');
  }

  ready() {
    return this.request<{ status: string; checks: Record<string, string> }>('/ready');
  }

  register(payload: RegisterRequest) {
    return this.request<AuthTokenPairResponse>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  login(payload: LoginRequest) {
    return this.request<AuthTokenPairResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  me() {
    return this.request<AuthTokenPairResponse['user'] & { realm: string; mfaVerified: boolean }>(
      '/me',
    );
  }
}
