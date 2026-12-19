import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { PROVIDERS } from '@/lib/apishort';
import { DRAMAAPI_PROVIDERS } from '@/lib/dramaapi';
import { defaultRefreshSeconds } from '@/lib/video-refresh';
import { getVideoRefreshDashboard, refreshVideos, saveProviderRefresh } from '@/lib/video-refresh.functions';
import { ADMIN_KEY_STORAGE } from './ApiImportTab';
import { DRAMAAPI_ADMIN_KEY_STORAGE } from './DramaApiImportTab';

type Action = { scope?: 'expired' | 'failed'; seriesId?: string; episodeId?: string };
export function VideoRefreshTab() {
  const qc = useQueryClient();
  const read = useServerFn(getVideoRefreshDashboard);
  const refresh = useServerFn(refreshVideos);
  const save = useServerFn(saveProviderRefresh);
  const [offset, setOffset] = useState(0);
  const [historyOffset, setHistoryOffset] = useState(0);
  const [source, setSource] = useState<'apishort' | 'dramaapi'>('apishort');
  const [values, setValues] = useState<Record<string, number>>({});
  const [keys, setKeys] = useState<{ apishortKey?: string; dramaApiKey?: string }>({});
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState('');
  const cancel = useState(() => ({ current: false }))[0];
  useEffect(() => {
    const apishortKey = window.localStorage.getItem(ADMIN_KEY_STORAGE);
    const dramaApiKey = window.localStorage.getItem(DRAMAAPI_ADMIN_KEY_STORAGE);
    setKeys({ ...(apishortKey ? { apishortKey } : {}), ...(dramaApiKey ? { dramaApiKey } : {}) });
    return () => { cancel.current = true; };
  }, [cancel]);
  const dashboard = useQuery({ queryKey: ['video-refresh-dashboard', offset, historyOffset], queryFn: () => read({ data: { offset, historyOffset } }), retry: false });
  const saveMutation = useMutation({ mutationFn: save, onSuccess: async () => { await qc.invalidateQueries({ queryKey: ['video-refresh-dashboard'] }); toast.success('Délai enregistré et échéances recalculées'); }, onError: error => toast.error(error.message) });
  const refreshMutation = useMutation({ mutationFn: refresh });
  async function run(action: Action) {
    cancel.current = false; setRunning(true); let count = 0; let failures = 0; const excluded: string[] = [];
    try {
      while (!cancel.current) {
        const result = await refreshMutation.mutateAsync({ data: { scope: action.scope ?? 'expired', ...action, excludeIds: excluded, ...keys } });
        count += result.results.length; failures += result.results.filter(item => !item.ok).length;
        excluded.push(...result.results.map(item => item.id));
        setProgress(`${count} tentatives · ${count - failures} réussies · ${failures} en échec`);
        await qc.invalidateQueries({ queryKey: ['video-refresh-dashboard'] });
        if (!result.remaining || !result.results.length || action.episodeId) break;
      }
      await Promise.all(['series-structure', 'dramabox-episodes', 'playable-episode'].map(key => qc.invalidateQueries({ queryKey: [key] })));
      toast(count ? `${count - failures} renouvellements réussis, ${failures} échecs` : 'Aucune vidéo à renouveler');
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Renouvellement impossible'); }
    finally { setRunning(false); }
  }
  const providers = source === 'apishort' ? PROVIDERS.map(p => [p.id, p.name] as const) : DRAMAAPI_PROVIDERS;
  const data = dashboard.data;
  const groups = new Map<string, NonNullable<typeof data>['expired']>();
  for (const item of data?.expired ?? []) groups.set(item.seriesId, [...(groups.get(item.seriesId) ?? []), item]);
  return <div className="space-y-4">
    <h2 className="text-lg font-extrabold">Renouvellement des vidéos</h2>
    <p className="text-xs leading-relaxed text-muted-foreground">Les liens d’invitation restent inchangés. À la lecture, une vidéo arrivée à échéance est renouvelée automatiquement avec la clé serveur. Le délai choisi est une échéance estimée, pas une garantie de validité du fournisseur.</p>
    <details className="rounded-xl border border-border bg-surface p-3">
      <summary className="cursor-pointer text-sm font-bold">Délais par fournisseur</summary>
      <div className="mt-3 flex gap-2">{(['apishort', 'dramaapi'] as const).map(api => <Button key={api} size="sm" variant={api === source ? 'default' : 'outline'} onClick={() => setSource(api)}>{api === 'apishort' ? 'APIShort' : 'DramaAPI'}</Button>)}</div>
      <p className="my-3 text-xs text-muted-foreground">0 : aucun renouvellement programmé. Maximum : 604 800 secondes (7 jours).</p>
      <div className="space-y-2">{providers.map(([id, name]) => {
        const key = `${source}/${id}`;
        const saved = data?.settings.find(setting => setting.api_source === source && setting.provider === id)?.refresh_seconds;
        const value = values[key] ?? saved ?? defaultRefreshSeconds(source, id);
        return <form key={key} onSubmit={event => { event.preventDefault(); saveMutation.mutate({ data: { apiSource: source, provider: id, seconds: value } }); }} className="grid grid-cols-[minmax(0,1fr)_90px_auto] items-center gap-2">
          <label htmlFor={`delay-${id}`} className="text-xs font-semibold">{name}</label><input id={`delay-${id}`} aria-label={`Délai ${name} en secondes`} type="number" min={0} max={604800} required value={value} onChange={event => setValues(previous => ({ ...previous, [key]: Number(event.target.value) }))} className="h-9 min-w-0 rounded-md border border-border bg-background px-2 text-xs" /><Button type="submit" size="sm" disabled={saveMutation.isPending || running}>Enregistrer</Button>
        </form>;
      })}</div>
    </details>
    <div className="flex flex-wrap gap-2"><Button disabled={running || !data} onClick={() => void run({ scope: 'expired' })}><RefreshCw />Tout renouveler</Button><Button variant="outline" disabled={running || !data?.failures.length} onClick={() => void run({ scope: 'failed' })}>Relancer les échecs</Button><Button variant="ghost" disabled={running} onClick={() => void dashboard.refetch()}>Actualiser</Button>{running && <Button variant="outline" onClick={() => { cancel.current = true; }}>Arrêter après ce lot</Button>}</div>
    {progress && <p role="status" className="text-xs text-neon">{progress}</p>}
    {dashboard.isPending && <p role="status">Chargement des renouvellements…</p>}
    {dashboard.isError && <p role="alert" className="text-destructive">{dashboard.error.message}</p>}
    <details className="rounded-xl border border-border bg-surface p-3" open>
      <summary className="cursor-pointer text-sm font-bold">1 — Séries et épisodes expirés ({data?.expiredTotal ?? 0})</summary>
      <p className="my-2 text-xs text-muted-foreground">À renouveler selon le délai configuré.</p>
      {!data?.expired.length && <p className="text-xs text-muted-foreground">Aucune vidéo expirée sur cette page.</p>}
      {[...groups].map(([seriesId, episodes]) => <details key={seriesId} className="my-2 rounded-lg border border-border p-2"><summary className="cursor-pointer text-xs font-bold">{episodes[0]?.seriesTitle} · {episodes[0]?.apiSource === 'dramaapi' ? 'DramaAPI' : 'APIShort'} / {episodes[0]?.provider}</summary><Button size="sm" variant="outline" className="my-2" disabled={running} onClick={() => void run({ seriesId })}>Renouveler cette série</Button>{episodes.map(episode => <div key={episode.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-t border-border py-2"><div className="min-w-0 text-xs"><p>Épisode {episode.number} — {episode.title}</p><p className="text-[10px] text-muted-foreground">{episode.expiresAt ? `Échéance : ${new Date(episode.expiresAt).toLocaleString('fr-FR')}` : 'Délai dépassé depuis l’import'}</p></div><Button size="sm" variant="outline" disabled={running} onClick={() => void run({ episodeId: episode.id })}>Renouveler</Button></div>)}</details>)}
      <div className="mt-3 flex justify-between"><Button size="sm" variant="outline" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - 50))}>Précédents</Button><Button size="sm" variant="outline" disabled={offset + 50 >= (data?.expiredTotal ?? 0)} onClick={() => setOffset(offset + 50)}>Suivants</Button></div>
    </details>
    {(['successes', 'failures'] as const).map((section, index) => <details key={section} className="rounded-xl border border-border bg-surface p-3"><summary className="cursor-pointer text-sm font-bold">{index + 2} — Récentes tentatives {section === 'successes' ? 'réussies' : 'en échec'} ({data?.[section].length ?? 0})</summary><p className="my-2 text-xs text-muted-foreground">Résultats des dernières tentatives, sans remplacer l’historique par l’état actuel.</p>{!data?.[section].length && <p className="text-xs text-muted-foreground">Aucune tentative enregistrée.</p>}{data?.[section].map(attempt => <details key={attempt.id} className="my-2 border-t border-border pt-2"><summary className="cursor-pointer text-xs font-semibold">{attempt.series_title} · Épisode {attempt.episode_number} · {new Date(attempt.attempted_at).toLocaleString('fr-FR')}</summary><div className="mt-2 space-y-1 text-xs"><p>{attempt.api_source === 'dramaapi' ? 'DramaAPI' : 'APIShort'} / {attempt.provider}</p><p className={section === 'failures' ? 'text-destructive' : 'text-neon'}>{attempt.error || 'Nouvelle URL obtenue et enregistrée'}</p>{attempt.episode_id && <Button size="sm" variant="outline" disabled={running} onClick={() => void run({ episodeId: attempt.episode_id! })}>Renouveler cet épisode</Button>}</div></details>)}<div className="mt-3 flex justify-between"><Button size="sm" variant="outline" disabled={!historyOffset} onClick={() => setHistoryOffset(Math.max(0, historyOffset - 30))}>Plus récentes</Button><Button size="sm" variant="outline" disabled={(data?.[section].length ?? 0) < 30} onClick={() => setHistoryOffset(historyOffset + 30)}>Plus anciennes</Button></div></details>)}
  </div>;
}
