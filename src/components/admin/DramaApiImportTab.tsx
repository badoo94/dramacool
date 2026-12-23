import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { CheckCircle2, ChevronDown, Cloud, Eye, EyeOff, Play, Send, X } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { DRAMAAPI_BASE_URL, DRAMAAPI_ENDPOINTS, DRAMAAPI_PROVIDERS, dramaApiEndpointUrl, type DramaApiCard } from '@/lib/dramaapi';
import { ApiKeyCard } from './ApiKeyCard';
import { RefreshConsole } from './RefreshConsole';
import { dramaApiBrowse, dramaApiDetails, dramaApiImport, dramaApiKeyStatus, dramaApiPreview, prepareDramaApiImport, resolveDramaApiStreams } from '@/lib/dramaapi.functions';
import { LANGUAGES, detectLanguage, languageName } from '@/lib/language-detect';
import { EpisodePreview } from './EpisodePreview';



export function DramaApiImportTab() {
  const queryClient = useQueryClient();
  const [providerId, setProviderId] = useState('dramabox');
  const [ready, setReady] = useState(false);
  const [mode, setMode] = useState<'home' | 'search'>('home');
  const [query, setQuery] = useState('');
  const [resultLang, setResultLang] = useState('fr');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [openKey, setOpenKey] = useState<string | null>('home');
  const [hasMore, setHasMore] = useState(false);
  const [items, setItems] = useState<DramaApiCard[]>([]);
  const [category, setCategory] = useState('Général');
  const [openSeries, setOpenSeries] = useState<string | null>(null);
  const [details, setDetails] = useState<Record<string, DramaApiCard>>({});
  const [langOverride, setLangOverride] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<{ id: string; url?: string; loading: boolean } | null>(null);
  const [importing, setImporting] = useState<string | null>(null);
  const [toggling, setToggling] = useState<string | null>(null);
  const browse = useServerFn(dramaApiBrowse);
  const detail = useServerFn(dramaApiDetails);
  const play = useServerFn(dramaApiPreview);
  const importSeries = useServerFn(dramaApiImport);
  const getStatus = useServerFn(dramaApiKeyStatus);
  const prepareImport = useServerFn(prepareDramaApiImport);
  const resolveStreams = useServerFn(resolveDramaApiStreams);
  const prepareMutation = useMutation({ mutationFn: prepareImport });
  const streamsMutation = useMutation({ mutationFn: resolveStreams });
  const [importProgress, setImportProgress] = useState(0);
  const providerName = DRAMAAPI_PROVIDERS.find(([id]) => id === providerId)?.[1] ?? providerId;

  useEffect(() => { setReady(true); }, []);
  const status = useQuery({ queryKey: ['dramaapi-key-status', 'server'], enabled: ready, queryFn: () => getStatus(), retry: false });
  const existing = useQuery({ queryKey: ['admin-dramaapi-existing', providerId], queryFn: async () => {
    const { data, error } = await supabase.from('series').select('id,external_id,is_published').eq('source', 'dramaapi').eq('provider', providerId);
    if (error) throw error;
    return new Map(data.map(row => [String(row.external_id), row]));
  } });
  const browseMutation = useMutation({ mutationFn: browse });
  const detailMutation = useMutation({ mutationFn: detail });
  const previewMutation = useMutation({ mutationFn: play });
  const importMutation = useMutation({ mutationFn: importSeries });
  const busy = browseMutation.isPending || importing !== null;
  const keyActive = !!status.data?.serverKey;
  const langOf = (series: DramaApiCard) => langOverride[series.externalId] ?? languageName(series.languageCode ?? '') ?? detectLanguage([series.title, series.synopsis, ...series.tags]) ?? languageName(resultLang) ?? '';

  async function load(nextPage = page, nextMode = mode) {
    if (nextMode === 'search' && !query.trim()) { toast.error('Saisissez un mot-clé'); return; }
    setMode(nextMode);
    try {
      const response = await browseMutation.mutateAsync({ data: { provider: providerId, mode: nextMode, query: query.trim(), lang: resultLang, page: nextPage, limit: Math.min(100, Math.max(1, limit || 20)) } });
      setItems(response.items); setHasMore(response.hasMore); setPage(nextPage); setOpenSeries(null); setPreview(null);
      if (response.error) toast.error(response.error);
      else if (!response.items.length) toast('Aucune série retournée');
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Requête impossible'); }
  }
  async function toggleDetails(series: DramaApiCard) {
    const open = openSeries === series.externalId;
    setOpenSeries(open ? null : series.externalId);
    if (open || details[series.externalId]) return;
    try {
      const response = await detailMutation.mutateAsync({ data: { provider: providerId, externalId: series.externalId} });
      if (response.error) toast.error(response.error);
      else if (response.item) setDetails(previous => ({ ...previous, [series.externalId]: response.item as DramaApiCard }));
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Détails indisponibles'); }
  }
  async function playFirst(series: DramaApiCard) {
    if (preview?.id === series.externalId && !preview.loading) { setPreview(null); return; }
    setPreview({ id: series.externalId, loading: true });
    try {
      const response = await previewMutation.mutateAsync({ data: { provider: providerId, externalId: series.externalId} });
      if (response.error) { toast.error(response.error); setPreview(null); }
      else if (response.url) setPreview({ id: series.externalId, url: response.url, loading: false });
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Lecture impossible'); setPreview(null); }
  }
  async function importOne(series: DramaApiCard) {
    setImporting(series.externalId);
    try {
      setImportProgress(0);
      const prepared = await prepareMutation.mutateAsync({ data: { provider: providerId, externalId: series.externalId } });
      const full = prepared.series;
      const playable: { number: number; title: string; videoUrl: string }[] = [];
      let skipped = 0;
      for (let index = 0; index < prepared.episodes.length; index += 6) {
        const streams = await streamsMutation.mutateAsync({ data: { provider: providerId, externalId: series.externalId, episodes: prepared.episodes.slice(index, index + 6) } });
        playable.push(...streams.filter(item => !!item.videoUrl).map(({ number, title, videoUrl }) => ({ number, title, videoUrl })));
        skipped += streams.filter(item => !item.videoUrl).length;
        setImportProgress(Math.min(index + 6, prepared.episodes.length));
      }
      if (!playable.length) throw new Error('Aucun épisode lisible ; import annulé');
      const response = await importMutation.mutateAsync({ data: { provider: providerId, category, ...(langOf(full) ? { language: langOf(full) } : {}),
        series: { externalId: full.externalId, title: full.title, poster: full.poster, synopsis: full.synopsis, episodeCount: full.episodeCount }, episodes: playable, skipped } });
      await Promise.all(['admin-dramaapi-existing', 'admin-catalogue', 'cloud-catalog', 'cloud-search', 'db-series', 'series-structure', 'dramabox-detail', 'dramabox-episodes', 'video-refresh-dashboard'].map(key => queryClient.invalidateQueries({ queryKey: [key] })));
      toast.success(`« ${series.title} » importée (${response.episodes} épisodes${response.skipped ? `, ${response.skipped} ignorés` : ''})`);
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Import impossible'); }
    finally { setImporting(null); }
  }
  async function toggleHome(id: string, value: boolean) {
    setToggling(id);
    const { error } = await supabase.from('series').update({ is_published: value }).eq('id', id);
    setToggling(null);
    if (error) { toast.error(error.message); return; }
    await Promise.all(['admin-dramaapi-existing', 'admin-catalogue', 'cloud-catalog', 'cloud-search', 'db-series'].map(key => queryClient.invalidateQueries({ queryKey: [key] })));
    toast.success(value ? 'Série visible sur l’accueil' : 'Série masquée de l’accueil');
  }

  return <div className="space-y-5">
    <section>
      <h2 className="mb-2 text-xs font-bold uppercase tracking-wide text-muted-foreground">Fournisseurs DramaAPI ({DRAMAAPI_PROVIDERS.length})</h2>
      <div className="flex flex-wrap gap-2">{DRAMAAPI_PROVIDERS.map(([id, name]) => <Button key={id} size="sm" variant={id === providerId ? 'default' : 'outline'} disabled={busy}
        onClick={() => { setProviderId(id); setItems([]); setPage(1); setPreview(null); }} className={id === providerId ? 'bg-neon text-neon-foreground hover:bg-neon/90' : ''}>{name}</Button>)}</div>
    </section>
    <ApiKeyCard apiSource="dramaapi" label="DramaAPI" statusKeys={['dramaapi-key-status']} />
    <p className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground"><span className="break-all">Base : {DRAMAAPI_BASE_URL}/{providerId}/api/v1</span><span>{DRAMAAPI_ENDPOINTS.length} endpoints</span></p>
    <section className="space-y-3 border-t border-border pt-4">
      <div className="flex items-center gap-2 text-sm font-bold text-neon"><Cloud className="h-4 w-4" /> Destination : Lovable Cloud</div>
      <label className="flex items-center justify-between gap-2 text-xs text-muted-foreground">Catégorie d’import
        <select value={category} disabled={busy} onChange={event => setCategory(event.target.value)} aria-label="Catégorie d’import" className="rounded-md border border-border bg-surface px-2 py-2 text-xs text-foreground">{['Général','Afro Drama','Romance','Vengeance','Milliardaire'].map(value => <option key={value}>{value}</option>)}</select>
      </label>
      <h3 className="text-sm font-extrabold">Endpoints de {providerName} ({DRAMAAPI_ENDPOINTS.length})</h3>
      <div className="space-y-2.5">{DRAMAAPI_ENDPOINTS.map(endpoint => {
        const open = endpoint.listing && openKey === endpoint.key;
        const values: Record<string, string> = { keyword: query, lang: resultLang, page: String(endpoint.key === mode ? page : 1), limit: String(limit) };
        const missing = endpoint.key === 'search' && !query.trim();
        const formId = `dramaapi-endpoint-${endpoint.key}`;
        const setField = (field: string, value: string) => {
          if (field === 'keyword') setQuery(value);
          else if (field === 'lang') setResultLang(value);
          else if (field === 'limit') setLimit(Number(value) || 0);
          else if (field === 'page') { setMode(endpoint.key === 'search' ? 'search' : 'home'); setPage(Math.max(1, Number(value) || 1)); }
        };
        const head = <><span className="rounded bg-vip px-1.5 py-0.5 text-[10px] font-extrabold text-background">{endpoint.method}</span>
          <span className="min-w-0"><span className="block truncate font-mono text-xs font-bold">{endpoint.path}</span><span className="block text-[11px] text-muted-foreground">{endpoint.label}</span></span></>;
        return <article key={endpoint.key} data-testid={`dramaapi-endpoint-${endpoint.key}`} className="overflow-hidden rounded-lg border border-border bg-surface">
          {endpoint.listing
            ? <button type="button" aria-expanded={open} aria-controls={formId} onClick={() => setOpenKey(open ? null : endpoint.key)} className="grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 p-3 text-left">{head}<ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`} /></button>
            : <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2 p-3">{head}</div>}
          {endpoint.note && <p className="border-t border-border px-3 py-2 text-[11px] text-muted-foreground">{endpoint.note}</p>}
          {open && <form id={formId} onSubmit={event => { event.preventDefault(); if (!missing) void load(Number(values['page']) || 1, endpoint.key === 'search' ? 'search' : 'home'); }} className="space-y-3 border-t border-border p-3">
            {endpoint.fields.map(field => <label key={field} className="block text-xs font-bold"><span className="font-mono">{field}</span>{field === 'keyword' && <span className="font-normal text-muted-foreground"> · requis</span>}
              <input value={values[field] ?? ''} disabled={busy} autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-label={`${endpoint.label} — ${field}`} onChange={event => setField(field, event.target.value)} className="mt-1 h-10 w-full rounded-md border border-border bg-background px-3 font-mono text-sm font-normal" /></label>)}
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-t border-border pt-3">
              <p className="min-w-0 break-all font-mono text-[10px] text-muted-foreground"><span className="font-bold text-vip">{endpoint.method}</span> {dramaApiEndpointUrl(endpoint, providerId, values)}</p>
              <Button type="submit" size="sm" disabled={busy || !keyActive || missing}><Send />{browseMutation.isPending && mode === endpoint.key ? 'Envoi…' : 'Envoyer'}</Button>
            </div>
          </form>}
        </article>;
      })}</div>
      {!keyActive && <p className="text-[11px] text-destructive">Enregistrez d’abord votre clé DramaAPI pour envoyer une requête.</p>}
    </section>
    <section>
      <div className="mb-2 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2"><h3 className="text-sm font-bold text-muted-foreground">Séries disponibles : {items.length}</h3>{items.length > 0 && <span className="text-xs text-muted-foreground">Page {page}</span>}</div>
      <div className="space-y-2.5">{items.map(series => {
        const full = details[series.externalId] ?? series;
        const saved = existing.data?.get(series.externalId);
        const open = openSeries === series.externalId;
        return <article key={series.externalId} className="overflow-hidden rounded-lg border border-border bg-surface">
          <div className="flex flex-wrap items-center gap-3 p-3">
            {full.poster ? <img src={full.poster} alt={full.title} loading="lazy" className="h-20 w-14 rounded-md object-cover" /> : <div className="flex h-20 w-14 items-center justify-center rounded-md bg-neon/10 font-bold text-neon">{full.title[0]}</div>}
            <div className="min-w-0 flex-1"><p className="break-words text-sm font-extrabold">{full.title}</p>{saved && <p className={`mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${saved.is_published ? 'bg-neon/15 text-neon' : 'bg-muted text-muted-foreground'}`}><CheckCircle2 className="h-3 w-3" />{saved.is_published ? 'Déjà sur l’accueil' : 'Déjà importée (masquée)'}</p>}
              <label className="mt-1 flex items-center gap-1.5 text-[11px] text-muted-foreground">Langue<select value={langOf(full)} onChange={event => setLangOverride(previous => ({ ...previous, [series.externalId]: event.target.value }))} aria-label={`Langue — ${full.title}`} className="rounded border border-border bg-background px-1 py-0.5 text-[11px] font-bold text-foreground"><option value="">Non détectée</option>{LANGUAGES.map(language => <option key={language}>{language}</option>)}</select></label>
              <p className="text-[11px] text-muted-foreground">{full.episodeCount} épisodes annoncés</p></div>
            <div className="flex flex-col gap-1.5"><Button size="sm" variant={saved ? 'outline' : 'default'} disabled={busy} onClick={() => void importOne(full)}><Cloud />{importing === series.externalId ? `Import… ${importProgress}` : saved ? 'Mettre à jour' : 'Importer'}</Button>
              <Button size="sm" variant="secondary" disabled={busy || preview?.loading} onClick={() => void playFirst(full)}>{preview?.id === series.externalId && !preview.loading ? <X /> : <Play />}{preview?.id === series.externalId ? (preview.loading ? 'Chargement…' : 'Fermer') : 'Écouter l’épisode 1'}</Button>
              {saved && <Button size="sm" variant="ghost" disabled={toggling === saved.id} onClick={() => void toggleHome(saved.id, !saved.is_published)}>{saved.is_published ? <EyeOff /> : <Eye />}{saved.is_published ? 'Masquer de l’accueil' : 'Afficher sur l’accueil'}</Button>}</div>
          </div>
          {preview?.id === series.externalId && preview.url && <div className="border-t border-border p-3"><EpisodePreview url={preview.url} title="Épisode 1" /></div>}
          <button type="button" aria-expanded={open} onClick={() => void toggleDetails(full)} className="flex w-full items-center justify-between border-t border-border px-3 py-2 text-xs font-bold text-muted-foreground">Détails et synopsis<ChevronDown className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} /></button>
          {open && <div className="space-y-2 border-t border-border p-3 text-xs">{detailMutation.isPending && !details[series.externalId] ? <p className="text-muted-foreground">Chargement des détails…</p> : <>{full.poster && <img src={full.poster} alt={full.title} loading="lazy" className="mx-auto max-h-72 rounded-md object-contain" />}<p className="font-bold">Synopsis</p><p className="whitespace-pre-line leading-relaxed text-muted-foreground">{full.synopsis || 'Aucun synopsis fourni.'}</p><dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1"><dt className="text-muted-foreground">Fournisseur</dt><dd>{providerName}</dd><dt className="text-muted-foreground">Identifiant</dt><dd className="break-all font-mono">{full.externalId}</dd><dt className="text-muted-foreground">Langue</dt><dd>{langOf(full) || 'Non détectée'}</dd><dt className="text-muted-foreground">Genres</dt><dd>{full.tags.join(', ') || '—'}</dd></dl></>}</div>}
        </article>;
      })}</div>
      {items.length > 0 && <div className="mt-3 flex justify-between"><Button variant="outline" size="sm" disabled={page <= 1 || busy} onClick={() => void load(page - 1)}>Page précédente</Button><Button variant="outline" size="sm" disabled={!hasMore || busy} onClick={() => void load(page + 1)}>Page suivante</Button></div>}
    </section>
    <RefreshConsole apiSource="dramaapi" label="DramaAPI" providers={DRAMAAPI_PROVIDERS} />
  </div>;
}
