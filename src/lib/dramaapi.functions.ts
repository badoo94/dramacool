import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { dramaApiCard, normalizeDramaApiDetail, dramaApiEpisodeNumber, type DramaApiCard, type DramaApiSeries } from './dramaapi';
import { languageName } from './language-detect';
import { allDramaApiEpisodes, dramaApiClient, dramaApiError, inChunks } from './dramaapi.server';
import { apiKeyInfo, readApiKey } from './api-keys.server';

async function assertAdmin(supabase: { rpc: (fn: 'has_role', args: { _user_id: string; _role: 'admin' }) => PromiseLike<{ data: boolean | null }> }, userId: string) {
  const { data } = await supabase.rpc('has_role', { _user_id: userId, _role: 'admin' });
  if (!data) throw new Error('Accès réservé aux administrateurs');
}

// The key is read on the server from its encrypted record; the browser never sends or receives it.
const keySchema = z.object({});
const browseSchema = keySchema.extend({
  provider: z.string().min(1).max(40),
  mode: z.enum(['home', 'search']).default('home'),
  query: z.string().max(120).default(''),
  lang: z.string().max(10).default(''),
  page: z.number().int().min(1).max(1000).default(1),
  limit: z.number().int().min(1).max(100).default(20),
});
const seriesSchema = z.object({
  externalId: z.string().min(1).max(300), title: z.string().min(1).max(300),
  poster: z.string().max(2000), synopsis: z.string().max(10000),
  episodeCount: z.number().int().min(0).max(5000),
});

export const dramaApiKeyStatus = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.supabase, context.userId);
    const key = await apiKeyInfo('dramaapi');
    return { serverKey: key.saved || key.fallback };
  });

export const dramaApiBrowse = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth]).inputValidator((d: unknown) => browseSchema.parse(d))
  .handler(async ({ data, context }): Promise<{ items: DramaApiCard[]; hasMore: boolean; error?: string }> => {
    await assertAdmin(context.supabase, context.userId);
    try {
      const client = dramaApiClient(await readApiKey('dramaapi'));
      const options = { page: data.page, limit: data.limit, ...(data.lang ? { lang: data.lang } : {}) };
      const response = data.mode === 'search'
        ? await client.search(data.query.trim(), { provider: data.provider, ...options })
        : await client.home(data.provider, options);
      return { items: response.results.map(item => dramaApiCard(item)), hasMore: response.hasMore };
    } catch (error) {
      return { items: [], hasMore: false, error: dramaApiError(error) };
    }
  });

export const dramaApiDetails = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => keySchema.extend({ provider: z.string().max(40), externalId: z.string().min(1).max(300) }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    try {
      const response = await dramaApiClient(await readApiKey('dramaapi')).detail(data.provider, data.externalId);
      const detail = normalizeDramaApiDetail(response, data.provider);
      return { item: dramaApiCard(detail), language: detail.language };
    } catch (error) { return { error: dramaApiError(error) }; }
  });

/** Requests only episode 1's current stream. No catalogue row is created. */
export const dramaApiPreview = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => keySchema.extend({ provider: z.string().max(40), externalId: z.string().min(1).max(300) }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    try {
      const play = await dramaApiClient(await readApiKey('dramaapi')).play(data.provider, data.externalId, 1);
      return { url: play.streamUrl, title: 'Épisode 1', subtitles: play.subtitles ?? [] };
    } catch (error) { return { error: dramaApiError(error) }; }
  });

const importRef = keySchema.extend({ provider: z.string().max(40), externalId: z.string().min(1).max(300) });
const streamEpisode = z.object({ number: z.number().int().min(1), title: z.string().max(300) });
export const prepareDramaApiImport = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth]).inputValidator((d: unknown) => importRef.parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    try {
      const client = dramaApiClient(await readApiKey('dramaapi'));
      const detail = normalizeDramaApiDetail(await client.detail(data.provider, data.externalId), data.provider);
      const listed = await allDramaApiEpisodes(client, data.provider, data.externalId);
      if (!listed.length) throw new Error('Aucun épisode retourné par DramaAPI');
      const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
      const { readProgressiveSettings } = await import('./video-refresh.server');
      const { importInitial } = await readProgressiveSettings(supabaseAdmin, 'dramaapi');
      // `initial`: how many first episodes get their link now; viewers load the others as they watch.
      return { series: dramaApiCard(detail), initial: importInitial, episodes: listed.map((episode, index) => ({ number: dramaApiEpisodeNumber(episode, index + 1), title: episode.title || `Épisode ${index + 1}` })) };
    } catch (error) { throw new Error(dramaApiError(error)); }
  });

/** One small browser request per six streams keeps long imports within the hosting limits. */
export const resolveDramaApiStreams = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => importRef.extend({ episodes: z.array(streamEpisode).min(1).max(6) }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const client = dramaApiClient(await readApiKey('dramaapi'));
    return inChunks(data.episodes, async episode => {
      try {
        const response = await client.play(data.provider, data.externalId, episode.number);
        if (!/^https?:\/\//i.test(response.streamUrl)) throw new Error('Lien vidéo DramaAPI non valide');
        return { ...episode, videoUrl: response.streamUrl, error: '' };
      } catch (error) {
        const code = error && typeof error === 'object' && 'code' in error ? error.code : null;
        if (code !== 503 && code !== 404) throw new Error(dramaApiError(error));
        return { ...episode, videoUrl: '', error: dramaApiError(error) };
      }
    });
  });

/** Saves the import in one transaction, never replacing episode identities. Episodes without a link are saved too and loaded when viewers reach them. */
export const dramaApiImport = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => keySchema.extend({
    provider: z.string().max(40), category: z.string().max(60).default('Général'),
    language: z.string().max(40).optional(), series: seriesSchema,
    episodes: z.array(streamEpisode.extend({ videoUrl: z.string().max(10000).refine(value => value === '' || /^https?:\/\//i.test(value), 'Lien vidéo non valide') })).min(1).max(5000),
    skipped: z.number().int().min(0).default(0),
  }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const loaded = data.episodes.filter(episode => episode.videoUrl).length;
    if (!loaded) throw new Error('Aucun épisode lisible ; import annulé');
    const { data: existing } = await context.supabase.from('series').select('episode_count')
      .eq('source', 'dramaapi').eq('provider', data.provider).eq('external_id', data.series.externalId).maybeSingle();
    if (existing && existing.episode_count > data.episodes.length) throw new Error(`Import annulé : la série existante compte ${existing.episode_count} épisodes, le fournisseur n’en liste que ${data.episodes.length}`);
    const { data: id, error } = await context.supabase.rpc('import_dramaapi_series', {
      _series: { ...data.series, provider: data.provider, category: data.category, language: data.language ?? '' }, _episodes: data.episodes,
    });
    if (error || !id) throw new Error('Import Cloud impossible ; aucune modification enregistrée');
    return { id, episodes: data.episodes.length, loaded, skipped: data.skipped };
  });
