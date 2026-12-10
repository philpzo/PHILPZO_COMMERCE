import { describe, expect, it } from 'vitest';
import { ApiClientError, PhilpzoApiClient } from './index.js';

describe('api-client', () => {
  it('instantiates cleanly and exposes typed error class', () => {
    const client = new PhilpzoApiClient({ baseUrl: 'http://localhost:4000/api/v1/' });
    expect(client).toBeInstanceOf(PhilpzoApiClient);
    const err = new ApiClientError(403, 'FORBIDDEN', 'Denied', 'req-1');
    expect(err.status).toBe(403);
    expect(err.code).toBe('FORBIDDEN');
  });
});
