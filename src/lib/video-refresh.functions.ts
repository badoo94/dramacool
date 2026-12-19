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

interface QueueItem {
  id: string; series_id: string; number: number; title: string; series_title: string;
  api_source: string; provider: string; refresh_seconds: number;
  video_expires_at: string | null; video_refreshed_at: string | null;
}
async function renewalQueue(admin: AdminClient, scope: string, options: { seriesId?: string; apiSource?: string; excludeIds?: string[]; limit?: number; offset?: number } = {}) {
  const { data, error } = await admin.rpc('video_renewal_queue', {
    _scope: scope, ...(options.seriesId ? { _series_id: options.seriesId } : {}),
    ...(options.apiSource ? { _api_source: options.apiSource } : {}),
    _exclude: options.excludeIds ?? [], _limit: options.limit ?? 50, _offset: options.offset ?? 0,
  });
  if (error) throw new Error('Liste des renouvellements indisponible');
  return data as unknown as { total: number; items: QueueItem[] };
}

export const getVideoRefreshDashboard = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth]).inputValidator((d: unknown) => z.object({ offset: z.number().int().min(0).default(0), historyOffset: z.number().int().min(0).default(0) }).parse(d ?? {}))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const [expired, settings, success, failure] = await Promise.all([
      renewalQueue(supabaseAdmin, 'expired', { offset: data.offset }),
      supabaseAdmin.from('provider_refresh_settings').select('*'),
      supabaseAdmin.from('video_refresh_attempts').select('*').eq('status', 'success').order('attempted_at', { ascending: false }).order('id').range(data.historyOffset, data.historyOffset + 29),
      supabaseAdmin.from('video_refresh_attempts').select('*').eq('status', 'error').order('attempted_at', { ascending: false }).order('id').range(data.historyOffset, data.historyOffset + 29),
    ]);
    return {
      expired: expired.items.map(item => ({ id: item.id, seriesId: item.series_id, number: item.number, title: item.title, expiresAt: item.video_expires_at, refreshedAt: item.video_refreshed_at, seriesTitle: item.series_title, apiSource: item.api_source, provider: item.provider, refreshSeconds: item.refresh_seconds })),
      expiredTotal: expired.total,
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
    excludeIds: z.array(z.string().uuid()).max(20000).default([]), ...keyFields,
  }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const queue = data.episodeId ? { total: 1, items: [{ id: data.episodeId }] } : await renewalQueue(supabaseAdmin, data.seriesId ? 'all' : data.scope, {
      ...(data.seriesId ? { seriesId: data.seriesId } : {}), ...(data.apiSource ? { apiSource: data.apiSource } : {}), excludeIds: data.excludeIds, limit: 6,
    });
    const todo = queue.items;
    const results = await inChunks(todo, async candidate => {
      try {
        await refreshEpisodeWithAdmin(supabaseAdmin, candidate.id, { ...(data.apishortKey ? { apishortKey: data.apishortKey } : {}), ...(data.dramaApiKey ? { dramaApiKey: data.dramaApiKey } : {}), userId: context.userId });
        return { id: candidate.id, ok: true };
      } catch (error) { return { id: candidate.id, ok: false, error: error instanceof Error ? error.message : 'Échec' }; }
    });
    return { results, remaining: queue.total - todo.length };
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
