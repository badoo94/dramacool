export interface ApiHealth {
  status: 'ok' | 'quota_exhausted' | 'invalid_key' | 'error';
  httpStatus: number | null;
  limit: number | null;
  used: number | null;
  remaining: number | null;
  resetAt: string | null;
  observedAt: string;
}
const numberValue = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : null;
};
/** Only documented numeric quota fields are retained; never retain raw payloads or credentials. */
export function responseHealth(status: number, headers: Headers, payload: unknown): ApiHealth {
  const obj = payload && typeof payload === 'object' ? payload as Record<string, unknown> : {};
  const quota = obj['quota'] && typeof obj['quota'] === 'object' ? obj['quota'] as Record<string, unknown> : obj;
  const limit = numberValue(headers.get('x-ratelimit-limit') ?? headers.get('ratelimit-limit') ?? quota['limit']);
  const used = numberValue(quota['used']);
  const remaining = numberValue(headers.get('x-ratelimit-remaining') ?? headers.get('ratelimit-remaining') ?? quota['remaining']) ?? (limit !== null && used !== null ? Math.max(0, limit - used) : null);
  const reset = headers.get('x-ratelimit-reset') ?? quota['reset_at'];
  const resetMs = typeof reset === 'string' && /^\d+$/.test(reset) ? Number(reset) * 1000 : typeof reset === 'string' ? Date.parse(reset) : NaN;
  return {
    status: status === 429 ? 'quota_exhausted' : status === 401 || status === 403 ? 'invalid_key' : status >= 200 && status < 300 ? 'ok' : 'error',
    httpStatus: status, limit, used, remaining, resetAt: Number.isFinite(resetMs) ? new Date(resetMs).toISOString() : null,
    observedAt: new Date().toISOString(),
  };
}
