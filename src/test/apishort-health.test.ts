import { describe, expect, it } from 'vitest';
import { responseHealth } from '@/lib/apishort-health';
describe('Quota fournisseur observé', () => {
  it('reports zero remaining when APIShort returns HTTP 429 with 100/100 used', () => {
    expect(responseHealth(429, new Headers(), { limit: 100, used: 100 })).toMatchObject({ status: 'quota_exhausted', used: 100, limit: 100, remaining: 0, resetAt: null });
  });
  it('does not invent a balance or reset time on successful responses without quota', () => {
    expect(responseHealth(200, new Headers(), {})).toMatchObject({ status: 'ok', remaining: null, used: null, limit: null, resetAt: null });
  });
  it('reads remaining credits from provider headers', () => {
    expect(responseHealth(200, new Headers({ 'x-ratelimit-limit': '100', 'x-ratelimit-remaining': '88' }), {})).toMatchObject({ limit: 100, remaining: 88 });
  });
  it('distinguishes rejected keys from exhausted quota', () => {
    expect(responseHealth(401, new Headers(), {}).status).toBe('invalid_key');
  });
});
