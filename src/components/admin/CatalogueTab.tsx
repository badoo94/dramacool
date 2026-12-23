import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, Download, Eye, EyeOff, Heart, Lock, Search, Trash2, Unlock } from 'lucide-react';
import { UnlockLimitsAdmin } from './UnlockLimitsAdmin';
import { EpisodeSocialAdmin } from './EpisodeSocialAdmin';
import { UserUnlockAdmin } from './UserUnlockAdmin';
import { EpisodeDownloads } from './EpisodeDownloads';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import type { Database } from '@/integrations/supabase/types';
import { settingsQuery, sourceVisible } from '@/lib/settings';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
type Series=Database['public']['Tables']['series']['Row'];
export function CatalogueTab(){
 const qc=useQueryClient();const settings=useQuery(settingsQuery);
 const [query,setQuery]=useState('');const [source,setSource]=useState('all');
 const [deleting,setDeleting]=useState<Series|null>(null);const [busy,setBusy]=useState(false);const [expanded,setExpanded]=useState<string|null>(null);
 const toggle=(key:string)=>setExpanded(expanded===key?null:key);
 const series=useQuery({queryKey:['admin-catalogue'],queryFn:async()=>{
  const rows:Series[]=[];
  for(let offset=0;;offset+=500){const {data,error}=await supabase.from('series').select('*').order('created_at',{ascending:false}).range(offset,offset+499);if(error)throw error;rows.push(...data);if(data.length<500)return rows;}
 }});
 async function refresh(){await Promise.all(['admin-catalogue','cloud-catalog','cloud-search','db-series','dramabox-detail','series-structure'].map(key=>qc.invalidateQueries({queryKey:[key]})));}
 async function global(field:'api_visible'|'manual_visible',value:boolean){setBusy(true);const {error}=await supabase.from('app_settings').update(field==='api_visible'?{api_visible:value}:{manual_visible:value}).eq('id',1);setBusy(false);if(error){toast.error(error.message);return;}await qc.invalidateQueries({queryKey:['app-settings']});await refresh();toast.success('Visibilité globale enregistrée');}
 async function update(id:string,patch:{is_published?:boolean}){setBusy(true);const {error}=await supabase.from('series').update(patch).eq('id',id);setBusy(false);if(error){toast.error(error.message);return;}await refresh();toast.success('Série mise à jour');}
 async function remove(){if(!deleting)return;setBusy(true);const {error}=await supabase.rpc('delete_series',{_series_id:deleting.id});setBusy(false);if(error){toast.error(error.message);return;}setDeleting(null);await refresh();toast.success('Série et épisodes supprimés');}
 const rows=series.data?.filter(s=>(source==='all'||(source==='manual'?s.source==='manual':s.source!=='manual')) && `${s.title} ${s.category}`.toLocaleLowerCase('fr').includes(query.toLocaleLowerCase('fr')))??[];
 return <div className="space-y-6">
  <section className="space-y-4 border-b border-border pb-5"><h2 className="text-base font-extrabold">Visibilité du catalogue</h2>
   <label className="flex items-center justify-between gap-3 text-sm">Séries importées par API<Switch aria-label="Visibilité globale API" disabled={busy||!settings.data} checked={settings.data?.api_visible??false} onCheckedChange={v=>void global('api_visible',v)} /></label>
   <label className="flex items-center justify-between gap-3 text-sm">Séries ajoutées manuellement<Switch aria-label="Visibilité globale manuelle" disabled={busy||!settings.data} checked={settings.data?.manual_visible??false} onCheckedChange={v=>void global('manual_visible',v)} /></label>
  </section>
  <div className="flex flex-wrap gap-2"><div className="relative min-w-0 flex-1"><Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground"/><input value={query} onChange={e=>setQuery(e.target.value)} aria-label="Rechercher une série enregistrée" placeholder="Titre ou catégorie" className="h-10 w-full rounded-md border border-border bg-surface pl-9 pr-3 text-sm" /></div><select value={source} onChange={e=>setSource(e.target.value)} aria-label="Provenance" className="rounded-md border border-border bg-surface px-3 text-sm"><option value="all">Toutes</option><option value="api">API</option><option value="manual">Manuelles</option></select></div>
  {series.isLoading?<p className="text-sm text-muted-foreground">Chargement…</p>:series.isError?<p className="text-destructive">Catalogue indisponible</p>:!rows.length?<p className="py-8 text-center text-sm text-muted-foreground">Aucune série enregistrée.</p>:<div className="divide-y divide-border">{rows.map(s=><article key={s.id} className="flex gap-3 py-4">
   {s.poster_url && <img src={s.poster_url} alt={s.title} className="h-24 w-16 shrink-0 rounded-md object-cover"/>}
   <div className="min-w-0 flex-1"><h3 className="break-words font-bold">{s.title}</h3><p className="mt-1 text-xs text-muted-foreground">{s.source==='manual'?'Manuelle':'API'} · {s.category} · {s.episode_count} épisodes</p>
    <p className={`mt-1 text-xs ${s.is_published && settings.data && sourceVisible(s.source,settings.data)?'text-neon':'text-muted-foreground'}`}>{!s.is_published?'Désactivée':settings.data&&!sourceVisible(s.source,settings.data)?'Masquée par le réglage global':'Visible'}</p>
    <div className="mt-3 flex flex-wrap items-center gap-4"><label className="flex items-center gap-2 text-xs"><Switch aria-label={`Activer ${s.title}`} disabled={busy} checked={s.is_published} onCheckedChange={v=>void update(s.id,{is_published:v})}/>Activée</label><Button type="button" variant="outline" size="sm" disabled={busy} onClick={()=>void update(s.id,{is_published:!s.is_published})}>{s.is_published?<EyeOff className="h-3.5 w-3.5"/>:<Eye className="h-3.5 w-3.5"/>}{s.is_published?'Masquer de l’accueil':'Afficher sur l’accueil'}</Button><Button type="button" variant="outline" size="sm" aria-expanded={expanded===`dl:${s.id}`} aria-label={`Épisodes téléchargeables de ${s.title}`} onClick={()=>toggle(`dl:${s.id}`)}><Download className="h-3.5 w-3.5"/>Épisodes téléchargeables<ChevronDown className={`h-3.5 w-3.5 transition-transform ${expanded===`dl:${s.id}`?'rotate-180':''}`}/></Button>
     <Button type="button" variant="outline" size="sm" aria-expanded={expanded===`social:${s.id}`} aria-label={`J'aime et messages de ${s.title}`} onClick={()=>toggle(`social:${s.id}`)}><Heart className="h-3.5 w-3.5"/>J'aime et messages<ChevronDown className={`h-3.5 w-3.5 transition-transform ${expanded===`social:${s.id}`?'rotate-180':''}`}/></Button>
     <Button type="button" variant="outline" size="sm" aria-expanded={expanded===`unlock:${s.id}`} aria-label={`Débloquer ${s.title} pour un utilisateur`} onClick={()=>toggle(`unlock:${s.id}`)}><Unlock className="h-3.5 w-3.5"/>Débloquer pour un utilisateur<ChevronDown className={`h-3.5 w-3.5 transition-transform ${expanded===`unlock:${s.id}`?'rotate-180':''}`}/></Button>
     <Button type="button" variant="outline" size="sm" aria-expanded={expanded===`limits:${s.id}`} aria-label={`Limites de déblocage de ${s.title}`} onClick={()=>toggle(`limits:${s.id}`)}><Lock className="h-3.5 w-3.5"/>Limites de déblocage ({s.points_unlock_limit??5} points · {s.ad_unlock_limit??5} pub)<ChevronDown className={`h-3.5 w-3.5 transition-transform ${expanded===`limits:${s.id}`?'rotate-180':''}`}/></Button></div>
    {expanded===`limits:${s.id}` && <UnlockLimitsAdmin seriesId={s.id} seriesTitle={s.title} points={s.points_unlock_limit} ads={s.ad_unlock_limit} onSaved={refresh}/>}
    {expanded===`dl:${s.id}` && <EpisodeDownloads seriesId={s.id} seriesTitle={s.title}/>}
    {expanded===`social:${s.id}` && <EpisodeSocialAdmin seriesId={s.id}/>}
    {expanded===`unlock:${s.id}` && <UserUnlockAdmin seriesId={s.id} seriesTitle={s.title}/>}
   </div><Button variant="ghost" size="icon" disabled={busy} title="Supprimer définitivement" aria-label={`Supprimer ${s.title}`} onClick={()=>setDeleting(s)} className="shrink-0 text-destructive"><Trash2/></Button>
  </article>)}</div>}
  <Dialog open={!!deleting} onOpenChange={open=>{if(!open&&!busy)setDeleting(null);}}><DialogContent><DialogTitle>Supprimer cette série ?</DialogTitle><DialogDescription>« {deleting?.title} » et tous ses épisodes seront définitivement supprimés.</DialogDescription><div className="flex justify-end gap-2"><Button variant="outline" disabled={busy} onClick={()=>setDeleting(null)}>Annuler</Button><Button variant="destructive" disabled={busy} onClick={()=>void remove()}>{busy?'Suppression…':'Supprimer définitivement'}</Button></div></DialogContent></Dialog>
 </div>;
}
