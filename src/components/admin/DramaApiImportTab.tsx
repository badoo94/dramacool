import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { CheckCircle2, ChevronDown, Cloud, Eye, EyeOff, KeyRound, Play, RefreshCw, Search, Send, X } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { DRAMAAPI_BASE_URL, DRAMAAPI_PROVIDERS, type DramaApiCard } from '@/lib/dramaapi';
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
  const keyData = {};
  const prepareImport = useServerFn(prepareDramaApiImport);
  const resolveStreams = useServerFn(resolveDramaApiStreams);
  const prepareMutation = useMutation({ mutationFn: prepareImport });
  const streamsMutation = useMutation({ mutationFn: resolveStreams });
  const [importProgress, setImportProgress] = useState(0);
  const providerName = DRAMAAPI_PROVIDERS.find(([id]) => id === providerId)?.[1] ?? providerId;

  useEffect(() => { setReady(true); }, []);
  const status = useQuery({ queryKey: ['dramaapi-key-status', 'server'], enabled: ready, queryFn: () => getStatus({ data: {} }), retry: false });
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

  async function load(nextPage = page) {
    if (mode === 'search' && !query.trim()) { toast.error('Saisissez un mot-clé'); return; }
    try {
      const response = await browseMutation.mutateAsync({ data: { provider: providerId, mode, query: query.trim(), lang: resultLang, page: nextPage, limit: 20, ...keyData } });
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
      const response = await detailMutation.mutateAsync({ data: { provider: providerId, externalId: series.externalId, ...keyData } });
      if (response.error) toast.error(response.error);
      else if (response.item) setDetails(previous => ({ ...previous, [series.externalId]: response.item as DramaApiCard }));
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Détails indisponibles'); }
  }
  async function playFirst(series: DramaApiCard) {
    if (preview?.id === series.externalId && !preview.loading) { setPreview(null); return; }
    setPreview({ id: series.externalId, loading: true });
    try {
      const response = await previewMutation.mutateAsync({ data: { provider: providerId, externalId: series.externalId, ...keyData } });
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
    <section className="space-y-3 border-y border-border py-4">
      <h3 className="flex items-center gap-2 text-sm font-extrabold text-neon"><KeyRound className="h-4 w-4" /> Clé serveur DramaAPI</h3>
      <p className="text-xs text-muted-foreground">{status.data?.serverKey ? 'Clé serveur enregistrée' : 'Clé manquante : ajoutez DRAMAAPI_KEY dans les paramètres du projet → Secrets.'}</p>
      <p className="break-all text-[11px] text-muted-foreground">Base : {DRAMAAPI_BASE_URL} · clé jamais affichée dans le navigateur.</p>
    </section>
    <section className="space-y-3 rounded-lg border border-border bg-surface p-3">
      <div className="flex gap-2"><Button size="sm" variant={mode === 'home' ? 'default' : 'outline'} onClick={() => setMode('home')}>Catalogue</Button><Button size="sm" variant={mode === 'search' ? 'default' : 'outline'} onClick={() => setMode('search')}><Search /> Recherche</Button></div>
      <form onSubmit={event => { event.preventDefault(); void load(1); }} className="space-y-3">
        {mode === 'search' && <input value={query} onChange={event => setQuery(event.target.value)} aria-label="Recherche DramaAPI" placeholder="Titre ou mot-clé" className="h-10 w-full rounded-md border border-border bg-background px-3 text-sm" />}
        <div className="grid grid-cols-2 gap-2"><label className="text-xs font-bold">Langue des résultats<select value={resultLang} onChange={event => setResultLang(event.target.value)} className="mt-1 h-10 w-full rounded-md border border-border bg-background px-2 font-mono"><option value="">Toutes</option>{['fr','en','es','pt','de','it','id','tr','vi','th','zh','ja','ko','ar','ru'].map(code => <option key={code}>{code}</option>)}</select></label>
          <label className="text-xs font-bold">Catégorie d’import<select value={category} onChange={event => setCategory(event.target.value)} className="mt-1 h-10 w-full rounded-md border border-border bg-background px-2">{['Général','Afro Drama','Romance','Vengeance','Milliardaire'].map(value => <option key={value}>{value}</option>)}</select></label></div>
        <Button type="submit" disabled={!keyActive || busy} className="w-full"><Send />{browseMutation.isPending ? 'Chargement…' : mode === 'search' ? 'Rechercher' : `Charger le catalogue ${providerName}`}</Button>
      </form>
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
    <Button variant="outline" disabled={!keyActive || busy} onClick={() => void load(1)} className="w-full"><RefreshCw /> Tester DramaAPI avec cette requête</Button>
  </div>;
}
