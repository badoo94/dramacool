import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { AlertTriangle, CheckCircle2, RefreshCw, RotateCw, Timer } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { providerMode, type ApiSource } from '@/lib/refresh-strategy';
import { defaultRefreshSeconds } from '@/lib/video-refresh';
import { getRefreshConsole, retryRefresh, saveProviderRefresh, setAutoRefresh, type RefreshSeriesResult } from '@/lib/video-refresh.functions';
import { refreshConsoleKey } from './ApiKeyCard';

type Origin = 'play' | 'auto';
interface ProviderDraft { seconds: number; playAhead: number; autoAhead: number; wholeSeries: boolean }
const numberInput = 'mt-1 h-9 w-full min-w-0 rounded-md border border-border bg-background px-2 text-xs';

/** Renewal settings and result lists of one API. Each import tab shows its own. */
export function RefreshConsole({ apiSource, label, providers }: { apiSource: ApiSource; label: string; providers: readonly (readonly [string, string])[] }) {
  const queryClient = useQueryClient();
  const read = useServerFn(getRefreshConsole);
  const saveSettings = useServerFn(saveProviderRefresh);
  const toggleAuto = useServerFn(setAutoRefresh);
  const retry = useServerFn(retryRefresh);
  const [drafts, setDrafts] = useState<Record<string, ProviderDraft>>({});
  const [running, setRunning] = useState<string | null>(null);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const consoleQuery = useQuery({ queryKey: refreshConsoleKey(apiSource), queryFn: () => read({ data: { apiSource } }), retry: false, refetchInterval: 60_000 });
  const reload = () => queryClient.invalidateQueries({ queryKey: refreshConsoleKey(apiSource) });
  const settingsMutation = useMutation({ mutationFn: saveSettings, onSuccess: async () => { await reload(); toast.success('Réglages enregistrés'); }, onError: (error) => toast.error(error.message) });
  const autoMutation = useMutation({
    mutationFn: toggleAuto,
    onSuccess: async (result) => { await reload(); toast.success(result.enabled ? `Mise à jour automatique ${label} activée` : `Mise à jour automatique ${label} désactivée`); },
    onError: (error) => toast.error(error.message),
  });
  const retryMutation = useMutation({ mutationFn: retry });
  const data = consoleQuery.data;

  async function run(id: string, origin: Origin, target: { seriesId?: string; episodeNumber?: number }) {
    setRunning(id);
    let renewed = 0; let failed = 0; const tried: string[] = [];
    try {
      while (alive.current) {
        const result = await retryMutation.mutateAsync({ data: { apiSource, origin, ...target, excludeIds: tried } });
        renewed += result.renewed; failed += result.failed; tried.push(...result.tried);
        await reload();
        if (result.halted) { toast.error('Relance interrompue : quota épuisé ou clé refusée'); break; }
        if (target.seriesId || !result.remaining || !result.tried.length) break;
      }
      await Promise.all(['series-structure', 'dramabox-episodes', 'playable-episode'].map((key) => queryClient.invalidateQueries({ queryKey: [key] })));
      toast(renewed || failed ? `${renewed} lien${renewed > 1 ? 's' : ''} renouvelé${renewed > 1 ? 's' : ''}, ${failed} échec${failed > 1 ? 's' : ''}` : 'Rien à relancer');
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Relance impossible'); }
    finally { if (alive.current) setRunning(null); }
  }

  const draftOf = (provider: string): ProviderDraft => {
    const saved = data?.settings.find((row) => row.provider === provider);
    return drafts[provider] ?? { seconds: saved?.seconds ?? defaultRefreshSeconds(apiSource, provider), playAhead: saved?.playAhead ?? 5, autoAhead: saved?.autoAhead ?? 5, wholeSeries: saved?.wholeSeries ?? false };
  };
  const edit = (provider: string, patch: Partial<ProviderDraft>) => setDrafts((previous) => ({ ...previous, [provider]: { ...draftOf(provider), ...patch } }));
  const busy = running !== null;

  function failureList(origin: Origin, title: string, hint: string, items: RefreshSeriesResult[]) {
    const listId = `${apiSource}-${origin}-failures`;
    return (
      <details className="rounded-xl border border-border bg-surface p-3" data-testid={listId} open={items.length > 0}>
        <summary className="cursor-pointer text-sm font-bold"><AlertTriangle className="mr-1.5 inline h-4 w-4 text-destructive" />{title} ({items.length})</summary>
        <p className="my-2 text-xs text-muted-foreground">{hint}</p>
        {items.length > 0 && <Button size="sm" variant="outline" disabled={busy} onClick={() => void run(listId, origin, {})}><RotateCw className={running === listId ? 'animate-spin' : ''} />Relancer toute la liste</Button>}
        {!items.length && <p className="text-xs text-muted-foreground">Aucune série en échec.</p>}
        {items.map((series) => {
          const seriesRun = `${listId}-${series.seriesId}`;
          const whole = providerMode(apiSource, series.provider) === 'series';
          return (
            <details key={series.id} className="mt-2 rounded-lg border border-border p-2">
              <summary className="cursor-pointer text-xs font-bold">{series.title} · {series.provider} · {series.episodes.length} épisode{series.episodes.length > 1 ? 's' : ''} en échec</summary>
              <p className="mt-2 text-[11px] text-muted-foreground">Tentative du {new Date(series.attemptedAt).toLocaleString('fr-FR')}.{whole ? ' Ce fournisseur renouvelle toute la série en une seule requête, quel que soit le bouton utilisé.' : ''}</p>
              <Button size="sm" variant="outline" className="my-2" disabled={busy} onClick={() => void run(seriesRun, origin, { seriesId: series.seriesId })}>
                <RotateCw className={running === seriesRun ? 'animate-spin' : ''} />Relancer les épisodes en échec de cette série
              </Button>
              {series.episodes.map((episode) => {
                const episodeRun = `${seriesRun}-${episode.number}`;
                return (
                  <div key={episode.number} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-t border-border py-2">
                    <div className="min-w-0 text-xs"><p className="font-semibold">Épisode {episode.number}</p><p className="break-words text-[11px] text-destructive">{episode.reason || 'Raison non communiquée'}</p></div>
                    <Button size="sm" variant="outline" disabled={busy} aria-label={`Relancer l’épisode ${episode.number} de ${series.title}`} onClick={() => void run(episodeRun, origin, { seriesId: series.seriesId, episodeNumber: episode.number })}>
                      <RotateCw className={running === episodeRun ? 'animate-spin' : ''} />Relancer
                    </Button>
                  </div>
                );
              })}
            </details>
          );
        })}
      </details>
    );
  }

  return (
    <section className="space-y-3 border-t border-border pt-4" aria-label={`Renouvellement des vidéos ${label}`}>
      <h3 className="flex items-center gap-2 text-sm font-extrabold"><RefreshCw className="h-4 w-4 text-neon" /> Renouvellement des vidéos {label}</h3>
      {consoleQuery.isPending && <p role="status" className="text-xs text-muted-foreground">Chargement des réglages…</p>}
      {consoleQuery.isError && <p role="alert" className="text-xs text-destructive">{consoleQuery.error.message}</p>}
      {data && <>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-xl border border-border bg-surface p-3">
          <div className="min-w-0">
            <label htmlFor={`auto-${apiSource}`} className="text-sm font-bold">Mise à jour automatique {label}</label>
            <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">Activée, elle tourne sur le serveur toutes les 15 minutes, même application fermée, et ne touche que les séries {label}. {data.auto.lastRunAt ? `Dernier passage : ${new Date(data.auto.lastRunAt).toLocaleString('fr-FR')}${data.auto.note ? ` — ${data.auto.note}` : ''}.` : 'Aucun passage pour l’instant.'}</p>
            {data.auto.enabled && !data.key.saved && !data.key.fallback && <p className="mt-1 text-[11px] text-destructive">Enregistrez la clé {label} : sans elle, rien ne peut être renouvelé.</p>}
          </div>
          <Switch id={`auto-${apiSource}`} checked={data.auto.enabled} disabled={autoMutation.isPending} onCheckedChange={(enabled) => autoMutation.mutate({ data: { apiSource, enabled } })} />
        </div>

        <details className="rounded-xl border border-border bg-surface p-3" data-testid={`${apiSource}-provider-settings`}>
          <summary className="cursor-pointer text-sm font-bold"><Timer className="mr-1.5 inline h-4 w-4 text-neon" />Réglages par fournisseur ({providers.length})</summary>
          <p className="my-2 text-xs leading-relaxed text-muted-foreground">Délai d’expiration en secondes (0 : liens sans expiration, maximum 604 800). Pour les fournisseurs épisode par épisode : nombre d’épisodes suivants renouvelés au clic sur Play, nombre renouvelé par la mise à jour automatique derrière l’endroit où les gens se sont arrêtés, et « toute la série » pour renouveler tous les épisodes de la série concernée, une requête par épisode.</p>
          <div className="space-y-2">
            {providers.map(([id, name]) => {
              const draft = draftOf(id);
              const mode = providerMode(apiSource, id);
              return (
                <form key={id} data-testid={`settings-${apiSource}-${id}`} className="rounded-lg border border-border p-2.5"
                  onSubmit={(event) => { event.preventDefault(); settingsMutation.mutate({ data: { apiSource, provider: id, ...draft } }); }}>
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                    <p className="min-w-0 truncate text-xs font-extrabold">{name}</p>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${mode === 'series' ? 'bg-neon/15 text-neon' : 'bg-muted text-muted-foreground'}`}>{mode === 'series' ? 'Toute la série en 1 requête' : 'Épisode par épisode'}</span>
                  </div>
                  <div className={`mt-2 grid gap-2 ${mode === 'episode' ? 'grid-cols-3' : 'grid-cols-1'}`}>
                    <label className="text-[11px] font-bold">Délai (s)
                      <input type="number" min={0} max={604800} required value={draft.seconds} aria-label={`Délai d’expiration ${name} en secondes`} onChange={(event) => edit(id, { seconds: Number(event.target.value) })} className={numberInput} />
                    </label>
                    {mode === 'episode' && <>
                      <label className="text-[11px] font-bold">Au Play
                        <input type="number" min={0} max={50} required value={draft.playAhead} aria-label={`Épisodes renouvelés à l’avance au clic sur Play pour ${name}`} onChange={(event) => edit(id, { playAhead: Number(event.target.value) })} className={numberInput} />
                      </label>
                      <label className="text-[11px] font-bold">Automatique
                        <input type="number" min={0} max={50} required value={draft.autoAhead} aria-label={`Épisodes renouvelés à l’avance par la mise à jour automatique pour ${name}`} onChange={(event) => edit(id, { autoAhead: Number(event.target.value) })} className={numberInput} />
                      </label>
                    </>}
                  </div>
                  <div className="mt-2 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                    {mode === 'episode'
                      ? <label className="flex min-w-0 items-center gap-2 text-[11px] font-bold"><Switch checked={draft.wholeSeries} aria-label={`Toute la série pour ${name}`} onCheckedChange={(wholeSeries) => edit(id, { wholeSeries })} /><span className="min-w-0">Toute la série <span className="font-normal text-muted-foreground">(coûte une requête par épisode)</span></span></label>
                      : <span className="text-[11px] text-muted-foreground">Une seule requête renouvelle tous les épisodes.</span>}
                    <Button type="submit" size="sm" disabled={settingsMutation.isPending}>Enregistrer</Button>
                  </div>
                </form>
              );
            })}
          </div>
        </details>

        {failureList('play', 'Échecs au clic sur Play', 'Séries dont au moins un épisode visé n’a pas pu être renouvelé quand un spectateur a lancé la lecture. Elles restent ici jusqu’à une relance réussie.', data.playFailures)}
        {failureList('auto', 'Échecs de la dernière mise à jour automatique', 'Remplacés à chaque nouvelle tentative automatique.', data.autoFailures)}
        <details className="rounded-xl border border-border bg-surface p-3" data-testid={`${apiSource}-auto-successes`} open={data.autoSuccesses.length > 0}>
          <summary className="cursor-pointer text-sm font-bold"><CheckCircle2 className="mr-1.5 inline h-4 w-4 text-neon" />Réussites de la dernière mise à jour automatique ({data.autoSuccesses.length})</summary>
          <p className="my-2 text-xs text-muted-foreground">Remplacées à chaque nouvelle tentative automatique.</p>
          {!data.autoSuccesses.length && <p className="text-xs text-muted-foreground">Aucune série renouvelée automatiquement pour l’instant.</p>}
          {data.autoSuccesses.map((series) => (
            <div key={series.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-t border-border py-2 text-xs">
              <p className="min-w-0 truncate font-semibold">{series.title} <span className="font-normal text-muted-foreground">· {series.provider}</span></p>
              <p className="text-[11px] text-neon">{series.renewed} lien{series.renewed > 1 ? 's' : ''} · {new Date(series.attemptedAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</p>
            </div>
          ))}
        </details>
      </>}
    </section>
  );
}
