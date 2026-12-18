import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import type { ApiSeriesCard } from './apishort';
import { dramaApiCard, type DramaApiCard, type DramaApiSeries } from './dramaapi';
import { languageName } from './language-detect';
import { allDramaApiEpisodes, dramaApiClient, dramaApiError, inChunks, resolveDramaApiKey } from './dramaapi.server';

async function assertAdmin(supabase: { rpc: (fn: 'has_role', args: { _user_id: string; _role: 'admin' }) => PromiseLike<{ data: boolean | null }> }, userId: string) {
  const { data } = await supabase.rpc('has_role', { _user_id: userId, _role: 'admin' });
  if (!data) throw new Error('Accès réservé aux administrateurs');
}

const keySchema = z.object({ apiKey: z.string().max(256).optional() });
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

function episodeNumber(episode: { number?: number; episode?: number }, fallback: number): number {
  return episode.number ?? episode.episode ?? fallback;
}

export const dramaApiKeyStatus = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth]).inputValidator((d: unknown) => keySchema.parse(d ?? {}))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    return { serverKey: !!resolveDramaApiKey(), localKey: !!data.apiKey?.trim() };
  });

export const dramaApiBrowse = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth]).inputValidator((d: unknown) => browseSchema.parse(d))
  .handler(async ({ data, context }): Promise<{ items: DramaApiCard[]; hasMore: boolean; error?: string }> => {
    await assertAdmin(context.supabase, context.userId);
    try {
      const client = dramaApiClient(data.apiKey);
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
      const response = await dramaApiClient(data.apiKey).detail(data.provider, data.externalId);
      return { item: dramaApiCard(response.drama as DramaApiSeries), language: response.drama.language };
    } catch (error) { return { error: dramaApiError(error) }; }
  });

/** Requests only episode 1's current stream. No catalogue row is created. */
export const dramaApiPreview = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => keySchema.extend({ provider: z.string().max(40), externalId: z.string().min(1).max(300) }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    try {
      const play = await dramaApiClient(data.apiKey).play(data.provider, data.externalId, 1);
      return { url: play.streamUrl, title: 'Épisode 1', subtitles: play.subtitles ?? [] };
    } catch (error) { return { error: dramaApiError(error) }; }
  });

export const dramaApiImport = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => keySchema.extend({
    provider: z.string().max(40), category: z.string().max(60).default('Général'),
    language: z.string().max(40).optional(), series: seriesSchema,
  }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const client = dramaApiClient(data.apiKey);
    let detail: DramaApiSeries;
    try {
      detail = (await client.detail(data.provider, data.series.externalId)).drama as DramaApiSeries;
    } catch (error) { throw new Error(dramaApiError(error)); }
    const listed = await allDramaApiEpisodes(client, data.provider, data.series.externalId).catch(error => { throw new Error(dramaApiError(error)); });
    if (!listed.length) throw new Error('Import annulé : DramaAPI n’a retourné aucun épisode');
    const playable: { number: number; title: string; videoUrl: string }[] = [];
    await inChunks(listed, async (episode) => {
      const fallback = listed.indexOf(episode) + 1;
      const number = episodeNumber(episode, fallback);
      try {
        const play = await client.play(data.provider, data.series.externalId, number);
        if (/^https?:\/\//i.test(play.streamUrl)) playable.push({ number, title: episode.title || `Épisode ${number}`, videoUrl: play.streamUrl });
      } catch {
        // Locked/removed episodes are skipped, as with APIShort episodes without a video.
      }
    });
    playable.sort((a, b) => a.number - b.number);
    if (!playable.length) throw new Error(`Import annulé : aucun des ${listed.length} épisodes ne possède un flux lisible`);
    const { data: existing } = await context.supabase.from('series').select('episode_count')
      .eq('source', 'dramaapi').eq('provider', data.provider).eq('external_id', data.series.externalId).maybeSingle();
    if (existing && existing.episode_count > playable.length) throw new Error(`Import annulé : la série existante compte ${existing.episode_count} épisodes, DramaAPI n’en fournit que ${playable.length} lisibles`);
    const card = dramaApiCard(detail);
    const { data: id, error } = await context.supabase.rpc('import_dramaapi_series', {
      _series: { externalId: data.series.externalId, provider: data.provider, title: card.title || data.series.title, poster: card.poster || data.series.poster, synopsis: card.synopsis || data.series.synopsis, category: data.category },
      _episodes: playable,
    });
    if (error || !id) throw new Error('Import Cloud impossible ; aucune modification enregistrée');
    const language = data.language || languageName(detail.language) || detail.language;
    if (language) await context.supabase.from('series').update({ language }).eq('id', id);
    return { id, episodes: playable.length, skipped: listed.length - playable.length };
  });
