import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { apiKeyInfo, removeApiKey, writeApiKey } from './api-keys.server';
import { loadAhead, loadSeriesContext, playEpisode, readProgressiveSettings, refreshSeries } from './video-refresh.server';

async function assertAdmin(supabase: { rpc: (fn: 'has_role', args: { _user_id: string; _role: 'admin' }) => PromiseLike<{ data: boolean | null }> }, userId: string) {
  const { data } = await supabase.rpc('has_role', { _user_id: userId, _role: 'admin' });
  if (!data) throw new Error('Accès réservé aux administrateurs');
}
const apiSource = z.enum(['apishort', 'dramaapi']);
const origin = z.enum(['play', 'auto']);

export interface RefreshSeriesResult {
  id: string; seriesId: string; title: string; provider: string; attemptedAt: string; renewed: number;
  episodes: { number: number; reason: string }[];
}

/** Everything one import tab shows about keys, automatic updates, provider settings and result lists. The key itself is never returned. */
export const getRefreshConsole = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth]).inputValidator((d: unknown) => z.object({ apiSource }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const [key, auto, progressive, settings, results] = await Promise.all([
      apiKeyInfo(data.apiSource),
      supabaseAdmin.from('api_refresh_settings').select('auto_enabled,last_auto_run_at,last_auto_note').eq('api_source', data.apiSource).maybeSingle(),
      readProgressiveSettings(supabaseAdmin, data.apiSource),
      supabaseAdmin.from('provider_refresh_settings').select('provider,refresh_seconds,play_ahead,auto_ahead,whole_series').eq('api_source', data.apiSource),
      supabaseAdmin.from('refresh_series_results').select('id,origin,status,series_id,series_title,provider,renewed,attempted_at,refresh_episode_failures(episode_number,reason)')
        .eq('api_source', data.apiSource).order('attempted_at', { ascending: false }).order('id').limit(300),
    ]);
    if (results.error) throw new Error('Listes de renouvellement indisponibles');
    const list = (wantedOrigin: 'play' | 'auto', status: 'success' | 'error'): RefreshSeriesResult[] => (results.data ?? [])
      .filter((row) => row.origin === wantedOrigin && row.status === status)
      .map((row) => ({
        id: row.id, seriesId: row.series_id, title: row.series_title, provider: row.provider, attemptedAt: row.attempted_at, renewed: row.renewed,
        episodes: row.refresh_episode_failures.map((item) => ({ number: item.episode_number, reason: item.reason })).sort((a, b) => a.number - b.number),
      }));
    return {
      key,
      progressive,
      auto: { enabled: auto.data?.auto_enabled ?? false, lastRunAt: auto.data?.last_auto_run_at ?? null, note: auto.data?.last_auto_note ?? '' },
      settings: (settings.data ?? []).map((row) => ({ provider: row.provider, seconds: row.refresh_seconds, playAhead: row.play_ahead, autoAhead: row.auto_ahead, wholeSeries: row.whole_series })),
      playFailures: list('play', 'error'), autoFailures: list('auto', 'error'), autoSuccesses: list('auto', 'success'),
    };
  });

/** The key travels once, browser to server, and is stored encrypted. It is never sent back. */
export const saveApiKey = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth]).inputValidator((d: unknown) => z.object({ apiSource, key: z.string().trim().min(8).max(512) }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    await writeApiKey(data.apiSource, data.key, context.userId);
    return apiKeyInfo(data.apiSource);
  });

export const deleteApiKey = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth]).inputValidator((d: unknown) => z.object({ apiSource }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    await removeApiKey(data.apiSource);
    return apiKeyInfo(data.apiSource);
  });

export const setAutoRefresh = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth]).inputValidator((d: unknown) => z.object({ apiSource, enabled: z.boolean() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { error } = await supabaseAdmin.from('api_refresh_settings').update({ auto_enabled: data.enabled, auto_started_at: null }).eq('api_source', data.apiSource);
    if (error) throw new Error('Le réglage n’a pas pu être enregistré');
    return { enabled: data.enabled };
  });

/** The three settings of the progressive import, one set per API. They only concern episode-by-episode providers. */
export const saveProgressiveSettings = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    apiSource, importInitial: z.number().int().min(1).max(20), watchPercent: z.number().int().min(1).max(100), watchAhead: z.number().int().min(0).max(20),
  }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { error } = await supabaseAdmin.from('api_refresh_settings')
      .update({ import_initial: data.importInitial, watch_percent: data.watchPercent, watch_ahead: data.watchAhead }).eq('api_source', data.apiSource);
    if (error) throw new Error('Les réglages n’ont pas pu être enregistrés');
    return true;
  });

export const saveProviderRefresh = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    apiSource, provider: z.string().min(1).max(40), seconds: z.number().int().min(0).max(604800),
    playAhead: z.number().int().min(0).max(50), autoAhead: z.number().int().min(0).max(50), wholeSeries: z.boolean(),
  }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { error } = await context.supabase.rpc('save_provider_refresh_settings', {
      _api_source: data.apiSource, _provider: data.provider, _seconds: data.seconds,
      _play_ahead: data.playAhead, _auto_ahead: data.autoAhead, _whole_series: data.wholeSeries,
    });
    if (error) throw new Error('Les réglages n’ont pas pu être enregistrés');
    return true;
  });

/**
 * Retry from one result list. With a series: its failed episodes (or one of them). Without: the next two failed
 * series of the list, so the console calls it again with the ids already tried until nothing is left.
 * Whole-series providers always renew the full series in one request.
 */
export const retryRefresh = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    apiSource, origin, seriesId: z.string().uuid().optional(), episodeNumber: z.number().int().min(1).optional(),
    excludeIds: z.array(z.string().uuid()).max(2000).default([]),
  }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    let query = supabaseAdmin.from('refresh_series_results').select('series_id,refresh_episode_failures(episode_number)')
      .eq('api_source', data.apiSource).eq('origin', data.origin).eq('status', 'error').order('attempted_at').order('id');
    if (data.seriesId) query = query.eq('series_id', data.seriesId);
    const { data: rows, error } = await query.limit(500);
    if (error) throw new Error('Liste des échecs indisponible');
    const pending = (rows ?? []).filter((row) => !data.excludeIds.includes(row.series_id));
    const todo = pending.slice(0, data.seriesId ? 1 : 2);
    let renewed = 0;
    let failed = 0;
    let halted = false;
    for (const row of todo) {
      const numbers = data.episodeNumber ? [data.episodeNumber] : row.refresh_episode_failures.map((item) => item.episode_number);
      try {
        const series = await loadSeriesContext(supabaseAdmin, row.series_id);
        const outcome = await refreshSeries(supabaseAdmin, series, { targets: numbers, origin: data.origin });
        renewed += outcome.links.length; failed += outcome.failures.length; halted ||= outcome.halted;
      } catch { failed += numbers.length; }
      if (halted) break;
    }
    return { tried: todo.map((row) => row.series_id), remaining: halted ? 0 : pending.length - todo.length, renewed, failed, halted };
  });

/** Called when an accessible episode opens: an expired, unreadable or not yet loaded link is fetched before the player receives it. */
export const getPlayableEpisode = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ episodeId: z.string().uuid(), force: z.boolean().default(false) }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: allowed } = await context.supabase.rpc('episode_access', { _episode_id: data.episodeId });
    if (!allowed) throw new Error('Épisode verrouillé');
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    return playEpisode(supabaseAdmin, data.episodeId, context.userId, data.force);
  });

/** Sent by the player once the viewer reached the configured share of an episode: loads the next episodes that have no link yet. */
export const prefetchNextEpisodes = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ episodeId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: allowed } = await context.supabase.rpc('episode_access', { _episode_id: data.episodeId });
    if (!allowed) return { renewed: 0 };
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    return { renewed: await loadAhead(supabaseAdmin, data.episodeId) };
  });
