import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { inChunks } from './dramaapi.server';
import { providerSeconds, readRefreshTarget, refreshEpisodeWithAdmin, type AdminClient } from './video-refresh.server';
import { videoIsExpired } from './video-refresh';

async function assertAdmin(supabase: { rpc: (fn: 'has_role', args: { _user_id: string; _role: 'admin' }) => PromiseLike<{ data: boolean | null }> }, userId: string) {
  const { data } = await supabase.rpc('has_role', { _user_id: userId, _role: 'admin' });
  if (!data) throw new Error('Accès réservé aux administrateurs');
}
const keyFields = { apishortKey: z.string().max(256).optional(), dramaApiKey: z.string().max(256).optional() };
const settingsSchema = z.object({ apiSource: z.enum(['apishort', 'dramaapi']), provider: z.string().min(1).max(40), seconds: z.number().int().min(0).max(604800) });

async function expiredCandidates(admin: AdminClient, seriesId?: string, apiSource?: string) {
  const now = new Date().toISOString();
  let query = admin.from('episodes').select('id,series_id,number,title,video_url,video_refreshed_at,video_expires_at,created_at')
    .neq('video_url', '').or(`video_expires_at.lt.${now},video_expires_at.is.null`)
    .order('video_expires_at', { ascending: true, nullsFirst: true }).order('id').limit(500);
  if (seriesId) query = query.eq('series_id', seriesId);
  const { data: episodes, error } = await query;
  if (error) throw new Error('Liste des vidéos expirées indisponible');
  const seriesIds = [...new Set((episodes ?? []).map(episode => episode.series_id))];
  if (!seriesIds.length) return [];
  let seriesQuery = admin.from('series').select('id,title,source,provider,external_id').in('id', seriesIds);
  if (apiSource) seriesQuery = seriesQuery.eq('source', apiSource);
  const { data: seriesRows } = await seriesQuery;
  const seriesMap = new Map((seriesRows ?? []).map(series => [series.id, series]));
  const output = [];
  for (const episode of episodes ?? []) {
    const series = seriesMap.get(episode.series_id);
    if (!series || (series.source !== 'apishort' && series.source !== 'dramaapi')) continue;
    const seconds = await providerSeconds(admin, series.source, series.provider ?? '');
    if (videoIsExpired(episode, seconds)) output.push({ ...episode, series, refresh_seconds: seconds });
  }
  return output;
}

export const getVideoRefreshDashboard = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth]).inputValidator((d: unknown) => z.object({}).parse(d ?? {}))
  .handler(async ({ context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const [expired, settings, success, failure] = await Promise.all([
      expiredCandidates(supabaseAdmin),
      supabaseAdmin.from('provider_refresh_settings').select('*'),
      supabaseAdmin.from('video_refresh_attempts').select('*').eq('status', 'success').order('attempted_at', { ascending: false }).limit(30),
      supabaseAdmin.from('video_refresh_attempts').select('*').eq('status', 'error').order('attempted_at', { ascending: false }).limit(30),
    ]);
    return {
      expired: expired.slice(0, 150).map(item => ({ id: item.id, seriesId: item.series_id, number: item.number, title: item.title, expiresAt: item.video_expires_at, refreshedAt: item.video_refreshed_at, seriesTitle: item.series.title, apiSource: item.series.source, provider: item.series.provider ?? '', refreshSeconds: item.refresh_seconds })),
      expiredTotal: expired.length,
      settings: settings.data ?? [], successes: success.data ?? [], failures: failure.data ?? [],
    };
  });

export const saveProviderRefresh = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth]).inputValidator((d: unknown) => settingsSchema.parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { error } = await context.supabase.rpc('set_provider_refresh_seconds', { _api_source: data.apiSource, _provider: data.provider, _seconds: data.seconds });
    if (error) throw new Error('Le délai n’a pas pu être enregistré');
    return true;
  });

/** Manual general/series buttons call this repeatedly with earlier ids excluded, six videos per invocation. */
export const refreshVideos = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    scope: z.enum(['expired', 'failed']).default('expired'), seriesId: z.string().uuid().optional(),
    apiSource: z.enum(['apishort', 'dramaapi']).optional(), episodeId: z.string().uuid().optional(),
    excludeIds: z.array(z.string().uuid()).max(1000).default([]), ...keyFields,
  }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    let candidates: { id: string }[];
    if (data.episodeId) candidates = [{ id: data.episodeId }];
    else if (data.scope === 'failed') {
      let query = supabaseAdmin.from('video_refresh_attempts').select('episode_id,series_id,api_source').eq('status', 'error').not('episode_id', 'is', null).order('attempted_at', { ascending: false }).limit(500);
      if (data.seriesId) query = query.eq('series_id', data.seriesId);
      if (data.apiSource) query = query.eq('api_source', data.apiSource);
      const { data: attempts } = await query;
      candidates = [...new Map((attempts ?? []).filter(a => !!a.episode_id).map(a => [a.episode_id, { id: a.episode_id as string }])).values()];
    } else candidates = await expiredCandidates(supabaseAdmin, data.seriesId, data.apiSource);
    const excluded = new Set(data.excludeIds);
    const remainingCandidates = candidates.filter(candidate => !excluded.has(candidate.id));
    const todo = remainingCandidates.slice(0, 6);
    const results = await inChunks(todo, async candidate => {
      try {
        await refreshEpisodeWithAdmin(supabaseAdmin, candidate.id, { apishortKey: data.apishortKey, dramaApiKey: data.dramaApiKey, userId: context.userId });
        return { id: candidate.id, ok: true };
      } catch (error) { return { id: candidate.id, ok: false, error: error instanceof Error ? error.message : 'Échec' }; }
    });
    return { results, remaining: remainingCandidates.length - todo.length };
  });

/** Called when an accessible episode opens. An expired URL is renewed before the player receives it. */
export const getPlayableEpisode = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ episodeId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: allowed } = await context.supabase.rpc('episode_access', { _episode_id: data.episodeId });
    if (!allowed) throw new Error('Épisode verrouillé');
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const target = await readRefreshTarget(supabaseAdmin, data.episodeId);
    if (!target.episode.video_url) throw new Error('Aucune vidéo enregistrée pour cet épisode');
    if (target.series.source !== 'apishort' && target.series.source !== 'dramaapi') return { url: target.episode.video_url, refreshed: false };
    const seconds = await providerSeconds(supabaseAdmin, target.series.source, target.series.provider ?? '');
    if (!videoIsExpired(target.episode, seconds)) return { url: target.episode.video_url, refreshed: false };
    try {
      const result = await refreshEpisodeWithAdmin(supabaseAdmin, data.episodeId);
      return { url: result.url, refreshed: true };
    } catch (error) {
      return { url: target.episode.video_url, refreshed: false, warning: error instanceof Error ? `Renouvellement impossible : ${error.message}` : 'Renouvellement impossible' };
    }
  });
