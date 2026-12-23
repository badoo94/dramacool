import { APISHORT_BASE_URL, endpointUrlPath, getProvider } from './apishort';
import { responseHealth, type ApiHealth } from './apishort-health';
import { ProviderError } from './refresh-strategy';

export async function recordApishortHealth(scope: string, health: ApiHealth) {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const { error } = await supabaseAdmin.from('apishort_health').upsert({
    scope_id: scope, status: health.status, http_status: health.httpStatus,
    limit_count: health.limit, used_count: health.used, remaining_count: health.remaining,
    reset_at: health.resetAt, observed_at: health.observedAt,
  });
  if (error) throw new Error('Impossible de sauvegarder le statut APIShort');
}
/** One HTTP request, no retries or alias fallbacks. A null scope skips the health record (bulk renewals). The key is never logged. */
export async function apishortRequest(providerId: string, endpointKey: string, values: Record<string, string>, apiKey: string | undefined, scope: string | null = 'server', timeoutMs = 12000): Promise<unknown> {
  const provider = getProvider(providerId);
  const ep = provider?.endpoints[endpointKey];
  if (!provider || !ep) throw new Error(`Endpoint inconnu ${providerId}/${endpointKey}`);
  if (!apiKey) throw new ProviderError('Aucune clé APIShort enregistrée', 'auth');
  const url = new URL(`${APISHORT_BASE_URL}${endpointUrlPath(provider, endpointKey, values)}`);
  url.searchParams.set('api_key', apiKey);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    let res: Response;
    try {
      res = await fetch(url, { headers: { 'X-API-Key': apiKey, Accept: 'application/json' }, signal: controller.signal });
    } catch {
      if (scope) await recordApishortHealth(scope, { status: 'error', httpStatus: null, limit: null, used: null, remaining: null, resetAt: null, observedAt: new Date().toISOString() });
      throw new ProviderError('APIShort injoignable ou délai dépassé', 'transient');
    }
    const raw: unknown = await res.json().catch(() => null);
    if (scope) await recordApishortHealth(scope, responseHealth(res.status, res.headers, raw));
    if (res.status === 429) throw new ProviderError('Quota APIShort épuisé (HTTP 429)', 'quota');
    if (res.status === 401 || res.status === 403) throw new ProviderError('Clé APIShort refusée', 'auth');
    if (res.status === 502 || res.status === 503 || res.status === 504) throw new ProviderError(`APIShort temporairement indisponible (HTTP ${res.status})`, 'transient');
    if (!res.ok) throw new ProviderError(`APIShort HTTP ${res.status}`, 'fatal');
    if (raw === null) throw new ProviderError('Réponse APIShort non valide', 'transient');
    return raw;
  } finally {
    clearTimeout(timer);
  }
}
