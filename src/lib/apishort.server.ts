import { APISHORT_BASE_URL, endpointUrlPath, getProvider } from './apishort';
import { responseHealth, type ApiHealth } from './apishort-health';

export function resolveApishortKey(override?: string): string | undefined {
  return override?.trim() || process.env['APISHORT_KEY']?.trim() || process.env['APISHORT_API_KEY']?.trim() || undefined;
}
export async function recordApishortHealth(scope: string, health: ApiHealth) {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const { error } = await supabaseAdmin.from('apishort_health').upsert({
    scope_id: scope, status: health.status, http_status: health.httpStatus,
    limit_count: health.limit, used_count: health.used, remaining_count: health.remaining,
    reset_at: health.resetAt, observed_at: health.observedAt,
  });
  if (error) throw new Error('Impossible de sauvegarder le statut APIShort');
}
/** Only called after admin authorization. One HTTP request, no retries or alias fallbacks. */
export async function apishortRequest(providerId: string, endpointKey: string, values: Record<string, string>, apiKey: string | undefined, scope = 'server', timeoutMs = 12000): Promise<unknown> {
  const provider = getProvider(providerId);
  const ep = provider?.endpoints[endpointKey];
  if (!provider || !ep) throw new Error(`Endpoint inconnu ${providerId}/${endpointKey}`);
  if (!apiKey) throw new Error('Aucune clé APIShort configurée');
  const url = new URL(`${APISHORT_BASE_URL}${endpointUrlPath(provider, endpointKey, values)}`);
  url.searchParams.set('api_key', apiKey);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    let res: Response;
    try {
      res = await fetch(url, { headers: { 'X-API-Key': apiKey, Accept: 'application/json' }, signal: controller.signal });
    } catch {
      await recordApishortHealth(scope, { status: 'error', httpStatus: null, limit: null, used: null, remaining: null, resetAt: null, observedAt: new Date().toISOString() });
      throw new Error('APIShort injoignable ou délai dépassé');
    }
    const raw: unknown = await res.json().catch(() => null);
    await recordApishortHealth(scope, responseHealth(res.status, res.headers, raw));
    if (res.status === 429) throw new Error('Quota APIShort épuisé (HTTP 429)');
    if (res.status === 401 || res.status === 403) throw new Error('Clé APIShort refusée');
    if (!res.ok) throw new Error(`APIShort HTTP ${res.status}`);
    if (raw === null) throw new Error('Réponse APIShort non valide');
    return raw;
  } finally {
    clearTimeout(timer);
  }
}
