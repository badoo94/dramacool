import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Activity, CheckCircle2, ChevronDown, Cloud, Eye, EyeOff, KeyRound, Play, RefreshCw, Send, X } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { PROVIDERS, APISHORT_BASE_URL, endpointFields, endpointUrlPath, listingEndpointKeys, trendingEndpointKey, type ApiSeriesCard } from '@/lib/apishort';
import { LANGUAGES, detectLanguage, languageName } from '@/lib/language-detect';
import { EpisodePreview } from './EpisodePreview';
import { apishortBrowse, apishortImport, apishortPreview, apishortKeyStatus, apishortCheckHealth } from '@/lib/apishort.functions';

export const ADMIN_KEY_STORAGE = 'afrodrama_admin_apishort_key';
const ENDPOINT_LABELS: Record<string, string> = {
  latest: 'Nouveautés', new: 'Nouveautés', newest: 'Nouveautés', trending: 'Tendances', popular: 'Populaires', hot: 'À la une',
  foryou: 'Pour vous', recommend: 'Recommandés', recommended: 'Recommandés', tabRecommend: 'Recommandés par onglet',
  browse: 'Catalogue', all: 'Tout le catalogue', list: 'Liste', dramas: 'Séries', programs: 'Programmes', home: 'Accueil',
  dubbed: 'Doublés', search: 'Recherche', category: 'Catégorie', categoryDetail: 'Catégorie', shelf: 'Étagère', module: 'Module',
  anime: 'Anime', rank: 'Classement', banner: 'Bannière',
};
type FieldValues = Record<string, Record<string, string>>;
export function ApiImportTab() {
  const [providerId, setProviderId] = useState('dramabox');
  const [keyInput, setKeyInput] = useState('');
  const [savedKey, setSavedKey] = useState('');
  const [ready, setReady] = useState(false);
  const [openKey, setOpenKey] = useState<string | null | undefined>(undefined);
  const [edited, setEdited] = useState<FieldValues>({});
  const [loadingKey, setLoadingKey] = useState<string | null>(null);
  const [resultLang, setResultLang] = useState('fr');
  const resultsRef = useRef<HTMLElement>(null);
  const [category, setCategory] = useState('Général');
  const [items, setItems] = useState<ApiSeriesCard[]>([]);
  const [endpoint, setEndpoint] = useState('');
  const [checking, setChecking] = useState(false);
  const [importing, setImporting] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const [openSeries, setOpenSeries] = useState<string | null>(null);
  const [toggling, setToggling] = useState<string | null>(null);
  const [langOverride, setLangOverride] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<{ id: string; url?: string; title?: string; loading: boolean } | null>(null);
  const getPreview = useServerFn(apishortPreview);
  const langOf = (s: ApiSeriesCard) => langOverride[s.externalId] ?? detectLanguage([s.title, s.synopsis, ...s.tags]) ?? languageName(resultLang) ?? '';
  async function playFirst(s: ApiSeriesCard) {
    setPreview({ id: s.externalId, loading: true });
    try {
      const res = await getPreview({ data: { provider: providerId, lang: resultLang, externalId: s.externalId, ...keyData } });
      if ('error' in res && res.error) { toast.error(res.error); setPreview(null); }
      else if ('url' in res && res.url) setPreview({ id: s.externalId, url: res.url, title: res.title ?? 'Épisode 1', loading: false });
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Lecture impossible'); setPreview(null); }
    finally { await status.refetch(); }
  }
  const existing = useQuery({ queryKey: ['admin-api-existing', providerId], queryFn: async () => {
    const { data, error } = await supabase.from('series').select('id,external_id,is_published').eq('source', 'apishort').eq('provider', providerId);
    if (error) throw error;
    return new Map(data.map(r => [String(r.external_id), r]));
  } });
  const browse = useServerFn(apishortBrowse);
  const doImport = useServerFn(apishortImport);
  const getStatus = useServerFn(apishortKeyStatus);
  const checkHealth = useServerFn(apishortCheckHealth);
  const keyData = savedKey ? { apiKey: savedKey } : {};
  const status = useQuery({ queryKey: ['apishort-key-status', savedKey ? 'local' : 'server'], enabled: ready,
    queryFn: () => getStatus({ data: keyData }), retry: false });
  useEffect(() => {
    const k = window.localStorage.getItem(ADMIN_KEY_STORAGE) ?? '';
    setKeyInput(k); setSavedKey(k); setReady(true);
  }, []);
  async function toggleHome(id: string, value: boolean) {
    setToggling(id);
    const { error } = await supabase.from('series').update({ is_published: value }).eq('id', id);
    setToggling(null);
    if (error) { toast.error(error.message); return; }
    await Promise.all(['admin-api-existing', 'admin-catalogue', 'cloud-catalog', 'cloud-search', 'db-series'].map(k => queryClient.invalidateQueries({ queryKey: [k] })));
    toast.success(value ? 'Série visible sur l’accueil' : 'Série masquée de l’accueil');
  }
  const provider = PROVIDERS.find(p => p.id === providerId);
  if (!provider) return null;
  const keyActive = !!savedKey || !!status.data?.serverKey;
  const loading = loadingKey !== null;
  const busy = loading || checking || importing !== null;
  const endpointKeys = listingEndpointKeys(provider);
  const shownKey = openKey === undefined ? trendingEndpointKey(provider) ?? endpointKeys[0] ?? null : openKey;
  const valuesFor = (key: string): Record<string, string> => {
    const ep = provider.endpoints[key];
    const own = edited[`${provider.id}/${key}`] ?? {};
    return Object.fromEntries((ep ? endpointFields(ep) : []).map(f => [f.name, own[f.name] ?? f.defaultValue]));
  };
  const health = status.data?.health;
  const labels: Record<string, string> = { ok: 'Connexion réussie', quota_exhausted: 'Quota épuisé', invalid_key: 'Clé refusée', error: 'Service indisponible' };
  const healthTone = health?.status === 'ok' ? 'text-neon' : health?.status === 'quota_exhausted' || health?.status === 'invalid_key' ? 'text-destructive' : 'text-vip';

  async function load(key: string) {
    const params = valuesFor(key);
    setLoadingKey(key);
    try {
      const res = await browse({ data: { provider: providerId, endpoint: key, params, ...keyData } });
      setItems(res.items); setEndpoint(res.endpoint); setResultLang(params['lang'] || params['locale'] || 'fr');
      if (res.error) toast.error(res.error);
      else if (!res.items.length) toast('Aucune série retournée par cet endpoint');
      else resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Erreur'); }
    finally { setLoadingKey(null); await status.refetch(); }
  }
  async function importOne(s: ApiSeriesCard) {
    setImporting(s.externalId);
    try {
      const res = await doImport({ data: { provider: providerId, lang: resultLang, category, ...keyData, ...(langOf(s) ? { language: langOf(s) } : {}),
        series: { externalId: s.externalId, title: s.title, poster: s.poster, synopsis: s.synopsis, episodeCount: s.episodeCount } } });
      await Promise.all(['admin-api-existing', 'admin-catalogue', 'cloud-catalog', 'cloud-search', 'db-series', 'series-structure', 'dramabox-detail', 'dramabox-episodes'].map(key => queryClient.invalidateQueries({ queryKey: [key] })));
      toast.success(`« ${s.title} » publiée dans Lovable Cloud (${res.episodes} épisodes${res.skipped ? `, ${res.skipped} ignorés sans vidéo` : ''})`);
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Import impossible'); }
    finally { setImporting(null); await status.refetch(); }
  }
  async function testHealth() {
    setChecking(true);
    try {
      const res = await checkHealth({ data: { provider: providerId, lang: 'fr', ...keyData } });
      if (!res.ok) toast.error(res.error ?? 'Vérification impossible');
      else toast.success('Connexion APIShort réussie');
    } catch { toast.error('Vérification impossible'); }
    finally { setChecking(false); await status.refetch(); }
  }
  return (
    <div className="space-y-5">
      <section>
        <h2 className="mb-2 text-xs font-bold uppercase tracking-wide text-muted-foreground">Fournisseurs APIShort ({PROVIDERS.length})</h2>
        <div className="flex flex-wrap gap-2">
          {PROVIDERS.map(p => <Button key={p.id} size="sm" variant={p.id === providerId ? 'default' : 'outline'} disabled={busy}
            onClick={() => { setProviderId(p.id); setOpenKey(undefined); setItems([]); setEndpoint(''); }} className={p.id === providerId ? 'bg-neon text-neon-foreground hover:bg-neon/90' : ''}>{p.name}</Button>)}
        </div>
      </section>
      <section className="space-y-3 border-y border-border py-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-neon"><KeyRound className="h-4 w-4" /> Clé APIShort</h3>
          <span className="text-xs text-muted-foreground">{status.isPending ? 'Vérification…' : status.isError ? 'Statut indisponible' : savedKey ? 'Clé locale utilisée' : status.data?.serverKey ? 'Clé backend enregistrée' : 'Clé manquante'}</span>
        </div>
        <div className="flex gap-2">
          <input type="password" value={keyInput} onChange={e => setKeyInput(e.target.value)} autoComplete="off" aria-label="Clé APIShort"
            placeholder={status.data?.serverKey ? 'Clé backend utilisée par défaut' : 'Clé APIShort'} className="h-10 min-w-0 flex-1 rounded-md border border-border bg-background px-3 text-xs" />
          <Button size="sm" disabled={busy} onClick={() => { const k = keyInput.trim(); window.localStorage.setItem(ADMIN_KEY_STORAGE, k); setSavedKey(k); void queryClient.invalidateQueries({ queryKey: ['apishort-key-status'] }); toast.success(k ? 'Clé sauvegardée sur cet appareil' : 'Clé backend utilisée'); }}>Sauvegarder</Button>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground"><span>Base : {APISHORT_BASE_URL}{provider.base}</span><span>{Object.keys(provider.endpoints).length} endpoints</span></div>
      </section>
      <section className="space-y-3" aria-label="Santé et quota APIShort">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-extrabold"><Activity className="h-4 w-4 text-neon" /> Santé et quota APIShort</h3>
          <span className={`text-xs font-bold ${healthTone}`}>{health ? labels[health.status] : 'Non testé'}</span>
        </div>
        <div className="grid grid-cols-3 gap-2 border-y border-border py-3 text-center">
          {[['Utilisés', health?.used_count], ['Limite', health?.limit_count], ['Restants', health?.remaining_count]].map(([label, value]) => <div key={String(label)}><p className="text-lg font-extrabold tabular-nums">{value ?? '—'}</p><p className="text-[11px] text-muted-foreground">{label}</p></div>)}
        </div>
        <div className="space-y-1 text-[11px] text-muted-foreground">
          {health && <p>Dernier état : {new Date(health.observed_at).toLocaleString('fr-FR', { timeZoneName: 'short' })}{health.http_status ? ` · HTTP ${health.http_status}` : ''}</p>}
          <p>{health?.reset_at ? `Réinitialisation : ${new Date(health.reset_at).toLocaleString('fr-FR', { timeZoneName: 'short' })}` : 'Réinitialisation non communiquée par APIShort.'}</p>
          {(health?.remaining_count === null || !health) && <p>Quota restant non communiqué par APIShort.</p>}
        </div>
        <Button variant="outline" disabled={!keyActive || busy} onClick={() => void testHealth()} className="w-full"><RefreshCw className={checking ? 'animate-spin' : ''} />{checking ? 'Vérification…' : 'Tester APIShort (1 appel)'}</Button>
      </section>
      <section className="space-y-3 border-t border-border pt-4">
        <div className="flex items-center gap-2 text-sm font-bold text-neon"><Cloud className="h-4 w-4" /> Destination : Lovable Cloud</div>
        <label className="flex items-center justify-between gap-2 text-xs text-muted-foreground">Catégorie d’import
          <select value={category} disabled={busy} onChange={e => setCategory(e.target.value)} aria-label="Catégorie d’import" className="rounded-md border border-border bg-surface px-2 py-2 text-xs text-foreground">
            {['Général', 'Afro Drama', 'Romance', 'Vengeance', 'Milliardaire'].map(c => <option key={c}>{c}</option>)}
          </select>
        </label>
        <h3 className="text-sm font-extrabold">Endpoints de {provider.name} ({endpointKeys.length})</h3>
        {!endpointKeys.length && <p className="text-xs text-muted-foreground">Aucun endpoint de liste pour ce fournisseur.</p>}
        <div className="space-y-2.5">
          {endpointKeys.map(key => {
            const ep = provider.endpoints[key];
            if (!ep) return null;
            const fields = endpointFields(ep);
            const values = valuesFor(key);
            const open = key === shownKey;
            const missing = fields.some(f => f.required && !values[f.name]?.trim());
            const formId = `endpoint-${provider.id}-${key}`;
            return <article key={key} data-testid={`endpoint-${key}`} className="overflow-hidden rounded-lg border border-border bg-surface">
              <button type="button" aria-expanded={open} aria-controls={formId} onClick={() => setOpenKey(open ? null : key)} className="grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 p-3 text-left">
                <span className="rounded bg-vip px-1.5 py-0.5 text-[10px] font-extrabold text-background">{ep.method}</span>
                <span className="min-w-0"><span className="block truncate font-mono text-xs font-bold">{ep.path}</span><span className="block text-[11px] text-muted-foreground">{ENDPOINT_LABELS[key] ?? key}</span></span>
                <ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`} />
              </button>
              {open && <form id={formId} onSubmit={e => { e.preventDefault(); if (!missing) void load(key); }} className="space-y-3 border-t border-border p-3">
                {fields.map(f => <label key={f.name} className="block text-xs font-bold">
                  <span className="font-mono">{f.name}</span>{f.required && <span className="font-normal text-muted-foreground"> · requis</span>}
                  <input value={values[f.name] ?? ''} disabled={busy} autoCapitalize="none" autoCorrect="off" spellCheck={false}
                    onChange={e => { const v = e.target.value; setEdited(prev => ({ ...prev, [`${provider.id}/${key}`]: { ...prev[`${provider.id}/${key}`], [f.name]: v } })); }}
                    className="mt-1 h-10 w-full rounded-md border border-border bg-background px-3 font-mono text-sm font-normal" />
                </label>)}
                {!fields.length && <p className="text-[11px] text-muted-foreground">Aucun champ à renseigner.</p>}
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-t border-border pt-3">
                  <p className="min-w-0 break-all font-mono text-[10px] text-muted-foreground"><span className="font-bold text-vip">{ep.method}</span> {endpointUrlPath(provider, key, values)}</p>
                  <Button type="submit" size="sm" disabled={busy || !keyActive || missing}><Send />{loadingKey === key ? 'Envoi…' : 'Envoyer'}</Button>
                </div>
              </form>}
            </article>;
          })}
        </div>
        {!keyActive && <p className="text-[11px] text-destructive">Enregistrez d’abord votre clé APIShort pour envoyer une requête.</p>}
      </section>
      <section ref={resultsRef} className="scroll-mt-4">
        <h3 className="mb-2 text-sm font-bold text-muted-foreground">Séries disponibles : {loading ? 'chargement…' : items.length} {endpoint && <span className="break-all text-[10px]">({endpoint})</span>}</h3>
        <div className="space-y-2.5">
          {items.map(s => { const saved = existing.data?.get(s.externalId); const open = openSeries === s.externalId; return <article key={s.externalId} className="overflow-hidden rounded-lg border border-border bg-surface">
            <div className="flex flex-wrap items-center gap-3 p-3">
            {s.poster ? <img src={s.poster} alt={s.title} loading="lazy" className="h-20 w-14 rounded-md object-cover" /> : <div className="flex h-20 w-14 items-center justify-center rounded-md bg-neon/10 font-bold text-neon">{s.title[0]}</div>}
            <div className="min-w-0 flex-1"><p className="text-sm font-extrabold break-words">{s.title}</p>
              {saved && <p className={`mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${saved.is_published ? 'bg-neon/15 text-neon' : 'bg-muted text-muted-foreground'}`}><CheckCircle2 className="h-3 w-3" />{saved.is_published ? 'Déjà sur l’accueil' : 'Déjà importée (masquée)'}</p>}
              <label className="mt-1 flex items-center gap-1.5 text-[11px] text-muted-foreground">Langue
                <select value={langOf(s)} onChange={e => { const v = e.target.value; setLangOverride(prev => ({ ...prev, [s.externalId]: v })); }} aria-label={`Langue — ${s.title}`} className="rounded border border-border bg-background px-1 py-0.5 text-[11px] font-bold text-foreground">
                  <option value="">Non détectée</option>
                  {LANGUAGES.map(l => <option key={l}>{l}</option>)}
                </select></label>
              <p className="text-[11px] text-muted-foreground">{s.episodeCount > 0 ? `${s.episodeCount} épisodes annoncés` : 'Nombre d’épisodes confirmé à l’import'}</p></div>
            <div className="flex flex-col gap-1.5">
              <Button size="sm" variant={saved ? 'outline' : 'default'} disabled={busy} onClick={() => void importOne(s)}><Cloud />{importing === s.externalId ? 'Import…' : saved ? 'Mettre à jour' : 'Importer'}</Button>
              <Button size="sm" variant="secondary" disabled={busy || preview?.loading} onClick={() => preview?.id === s.externalId && !preview.loading ? setPreview(null) : void playFirst(s)}>{preview?.id === s.externalId && !preview.loading ? <X /> : <Play />}{preview?.id === s.externalId ? (preview.loading ? 'Chargement…' : 'Fermer') : 'Écouter l’épisode 1'}</Button>
              {saved && <Button size="sm" variant="ghost" disabled={toggling === saved.id} onClick={() => void toggleHome(saved.id, !saved.is_published)}>{saved.is_published ? <EyeOff /> : <Eye />}{saved.is_published ? 'Masquer de l’accueil' : 'Afficher sur l’accueil'}</Button>}
            </div>
            </div>
            {preview?.id === s.externalId && preview.url && <div className="border-t border-border p-3"><EpisodePreview url={preview.url} title={preview.title ?? 'Épisode 1'} /></div>}
            <button type="button" aria-expanded={open} onClick={() => setOpenSeries(open ? null : s.externalId)} className="flex w-full items-center justify-between border-t border-border px-3 py-2 text-xs font-bold text-muted-foreground">Détails et synopsis<ChevronDown className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} /></button>
            {open && <div className="space-y-2 border-t border-border p-3 text-xs">
              {s.poster && <img src={s.poster} alt={s.title} loading="lazy" className="mx-auto max-h-72 rounded-md object-contain" />}
              <p className="font-bold">Synopsis</p>
              <p className="whitespace-pre-line leading-relaxed text-muted-foreground">{s.synopsis || 'Aucun synopsis fourni par le fournisseur.'}</p>
              <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 pt-1">
                <dt className="text-muted-foreground">Fournisseur</dt><dd>{provider.name}</dd>
                <dt className="text-muted-foreground">Identifiant</dt><dd className="break-all font-mono">{s.externalId}</dd>
                <dt className="text-muted-foreground">Épisodes</dt><dd>{s.episodeCount > 0 ? s.episodeCount : 'Non annoncé'}</dd>
                <dt className="text-muted-foreground">Langue</dt><dd>{langOf(s) || 'Non détectée'}</dd>
                <dt className="text-muted-foreground">Genres</dt><dd>{s.tags.length ? s.tags.join(', ') : '—'}</dd>
                <dt className="text-muted-foreground">Catalogue</dt><dd>{saved ? (saved.is_published ? 'Visible sur l’accueil' : 'Importée, masquée') : 'Pas encore importée'}</dd>
              </dl>
            </div>}
          </article>; })}
        </div>
      </section>
    </div>
  );
}
