import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { endpointFields, endpointUrlPath, episodesEndpointKey, findItemArray, getProvider, hasVideo, listingEndpointKeys, normalizeEpisodes, normalizeSeries, trendingEndpointKey, type ApiSeriesCard } from './apishort';
import { apishortRequest, resolveApishortKey } from './apishort.server';

async function assertAdmin(supabase: { rpc: (fn: 'has_role', args: { _user_id: string; _role: 'admin' }) => PromiseLike<{ data: boolean | null }> }, userId: string) {
  const { data } = await supabase.rpc('has_role', { _user_id: userId, _role: 'admin' });
  if (!data) throw new Error('Accès réservé aux administrateurs');
}
const inputSchema = z.object({ provider: z.string().max(40), query: z.string().max(120).optional(), lang: z.string().max(10).default('fr'), apiKey: z.string().max(256).optional() });
const healthScope = (key: string | undefined, userId: string) => key?.trim() ? `local:${userId}` : 'server';

export const apishortKeyStatus = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ apiKey: z.string().max(256).optional() }).parse(d ?? {}))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { data: health, error } = await context.supabase.from('apishort_health').select('*').eq('scope_id', healthScope(data.apiKey, context.userId)).maybeSingle();
    if (error) throw new Error('Statut APIShort indisponible');
    return { serverKey: !!resolveApishortKey(), health };
  });

export const apishortCheckHealth = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth]).inputValidator((d: unknown) => inputSchema.parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const provider = getProvider(data.provider);
    const endpoint = provider && trendingEndpointKey(provider);
    if (!provider || !endpoint) throw new Error('Aucun endpoint disponible');
    try {
      await apishortRequest(provider.id, endpoint, { lang: data.lang, locale: data.lang, page: '1', id: '1', limit: '1', size: '1', count: '1', tab: '1' }, resolveApishortKey(data.apiKey), healthScope(data.apiKey, context.userId));
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : 'Vérification impossible' };
    }
  });

const browseSchema = z.object({
  provider: z.string().max(40), endpoint: z.string().max(40),
  params: z.record(z.string().max(40), z.string().max(200)).default({}), apiKey: z.string().max(256).optional(),
});

/** One request to one listing endpoint of a provider, with the fields the admin filled in. */
export const apishortBrowse = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth]).inputValidator((d: unknown) => browseSchema.parse(d))
  .handler(async ({ data, context }): Promise<{ items: ApiSeriesCard[]; endpoint: string; error?: string }> => {
    await assertAdmin(context.supabase, context.userId);
    const provider = getProvider(data.provider);
    const ep = provider && listingEndpointKeys(provider).includes(data.endpoint) ? provider.endpoints[data.endpoint] : undefined;
    if (!provider || !ep) return { items: [], endpoint: '', error: 'Endpoint non disponible pour ce fournisseur' };
    const values: Record<string, string> = {};
    for (const f of endpointFields(ep)) {
      const v = (data.params[f.name] ?? '').trim();
      if (!v && f.required) return { items: [], endpoint: '', error: `Champ requis : ${f.name}` };
      if (v) values[f.name] = v;
    }
    const endpoint = endpointUrlPath(provider, data.endpoint, values);
    try {
      const raw = await apishortRequest(provider.id, data.endpoint, values, resolveApishortKey(data.apiKey), healthScope(data.apiKey, context.userId));
      return { items: findItemArray(raw).map(normalizeSeries).filter((x): x is ApiSeriesCard => !!x).slice(0, 60), endpoint };
    } catch (e) {
      return { items: [], endpoint, error: e instanceof Error ? e.message : 'Erreur' };
    }
  });

export const apishortImport = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => inputSchema.omit({ query: true }).extend({
    category: z.string().max(60).default('Général'),
    language: z.string().max(40).optional(),
    series: z.object({ externalId: z.string().min(1).max(120), title: z.string().min(1).max(300), poster: z.string().max(2000), synopsis: z.string().max(5000), episodeCount: z.number().int().min(0).max(5000) }),
  }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const provider = getProvider(data.provider);
    const epKey = provider && episodesEndpointKey(provider);
    if (!provider || !epKey) throw new Error('Ce fournisseur ne propose pas d’épisodes importables');
    const values: Record<string, string> = { lang: data.lang, locale: data.lang, id: data.series.externalId };
    for (const p of ['bookId', 'id', 'series_id', 'vid', 'seriesId']) values[p] = data.series.externalId;
    // A full episode list is a large response: allow more time than a listing.
    const raw = await apishortRequest(provider.id, epKey, values, resolveApishortKey(data.apiKey), healthScope(data.apiKey, context.userId), 30000);
    const all = normalizeEpisodes(raw);
    if (!all.length) throw new Error('Import annulé : APIShort n’a retourné aucun épisode pour cette série');
    // Keep every episode that has a playable link; the count announced by the listing is not trusted.
    const episodes = all.filter(hasVideo);
    if (!episodes.length) throw new Error(`Import annulé : aucun des ${all.length} épisodes retournés ne contient de vidéo`);
    const { data: existing } = await context.supabase.from('series').select('episode_count').eq('source', 'apishort').eq('provider', provider.id).eq('external_id', data.series.externalId).maybeSingle();
    if (existing && existing.episode_count > episodes.length) throw new Error(`Import annulé : la série déjà importée compte ${existing.episode_count} épisodes, APIShort n’en fournit que ${episodes.length} avec vidéo`);
    const { data: id, error } = await context.supabase.rpc('import_apishort_series', { _series: { ...data.series, provider: provider.id, category: data.category }, _episodes: episodes.map(e => ({ title: e.title, videoUrl: e.videoUrl })) });
    if (error || !id) throw new Error('Import Cloud impossible ; aucune modification enregistrée');
    if (data.language) await context.supabase.from('series').update({ language: data.language }).eq('id', id);
    return { id, episodes: episodes.length, skipped: all.length - episodes.length };
  });

/** First playable episode of a series, for listening in the console before import. Saves nothing. */
export const apishortPreview = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => inputSchema.omit({ query: true }).extend({ externalId: z.string().min(1).max(120) }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const provider = getProvider(data.provider);
    const epKey = provider && episodesEndpointKey(provider);
    if (!provider || !epKey) return { error: 'Ce fournisseur ne propose pas d’épisodes' };
    const values: Record<string, string> = { lang: data.lang, locale: data.lang };
    for (const p of ['bookId', 'id', 'series_id', 'vid', 'seriesId']) values[p] = data.externalId;
    try {
      const raw = await apishortRequest(provider.id, epKey, values, resolveApishortKey(data.apiKey), healthScope(data.apiKey, context.userId), 30000);
      const all = normalizeEpisodes(raw);
      const first = all.find(hasVideo);
      if (!first) return { error: all.length ? `Aucun des ${all.length} épisodes ne contient de vidéo` : 'Aucun épisode retourné' };
      return { url: first.videoUrl, title: first.title, total: all.filter(hasVideo).length };
    } catch (e) { return { error: e instanceof Error ? e.message : 'Lecture impossible' }; }
  });
