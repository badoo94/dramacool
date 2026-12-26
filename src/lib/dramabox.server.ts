import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { catalogItem, filterCatalog } from './catalog';
import { sourceVisible } from './catalogue-rules';
import type { DramaCatalogResponse, DramaDetailResponse, DramaEpisodesResponse, DramaItem, DramaSearchResponse } from './dramabox.types';
type Client = SupabaseClient<Database>;
const fields = 'id, title, category, synopsis, poster_url, episode_count, has_seasons, source, download_enabled, language' as const;
async function publishedItems(client:Client):Promise<DramaItem[]> {
 const {data:settings,error:se}=await client.from('app_settings').select('*').eq('id',1).single();
 if(se || !settings) throw new Error('Réglages indisponibles');
 const items:DramaItem[]=[];
 for(let offset=0;;offset+=500){
  const {data,error}=await client.from('series').select(fields).eq('is_published',true).order('created_at',{ascending:false}).order('id').range(offset,offset+499);
  if(error) throw new Error('Catalogue Cloud indisponible');
  items.push(...(data??[]).filter(s=>sourceVisible(s.source,settings)).map(catalogItem));
  if(!data || data.length<500) return items;
 }
}
export async function fetchDramaCatalogServer(client:Client):Promise<DramaCatalogResponse>{
 const items=await publishedItems(client);
 return {trending:items,recommend:items,newest:items,popular:items,dubbing:items.filter(d=>d.isDubbedFr),source:'cloud',...(!items.length?{notice:'Aucune série publiée pour le moment.'}:{})};
}
export async function searchDramasServer(query:string,client:Client):Promise<DramaSearchResponse>{return {items:query.trim()?filterCatalog(await publishedItems(client),query):[],source:'cloud'};}
function seriesId(bookId:string){const id=bookId.replace(/^db-/,'');return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)?id:null;}
export async function fetchDramaDetailServer(bookId:string,client:Client):Promise<DramaDetailResponse>{
 const id=seriesId(bookId); const drama=(await publishedItems(client)).find(s=>s.seriesId===id);
 if(!drama) throw new Error('Série introuvable dans le catalogue Cloud');
 return {drama,source:'cloud'};
}
export async function fetchDramaEpisodesServer(bookId:string,client:Client):Promise<DramaEpisodesResponse>{
 const id=seriesId(bookId); if(!id) return {bookId,episodes:[],source:'cloud'};
 await fetchDramaDetailServer(bookId,client);
 const {data,error}=await client.rpc('watch_episode_list',{_series_id:id});
 if(error) throw new Error('Épisodes Cloud indisponibles');
 return {bookId,source:'cloud',episodes:(data??[]).map((ep,i)=>({chapterId:ep.id,chapterIndex:i,chapterName:ep.title||`Épisode ${ep.number}`,isFree:ep.is_free,videoUrl:ep.video_url,canWatch:ep.can_watch,downloadEnabled:ep.download_enabled}))};
}
export async function fetchStructureServer(id:string,client:Client){
 await fetchDramaDetailServer(id,client);
 const [{data:seasons,error:se},{data:eps,error}]=await Promise.all([
  client.from('seasons').select('id,number,title').eq('series_id',id).order('number'),client.rpc('watch_episode_list',{_series_id:id})]);
 if(error || se) throw new Error('Épisodes indisponibles');
 const episodes=(eps??[]).map((e,i)=>({chapterId:e.id,chapterIndex:i,chapterName:e.title||`Épisode ${e.number}`,isFree:e.is_free,videoUrl:e.video_url,canWatch:e.can_watch,downloadEnabled:e.download_enabled,seasonId:e.season_id}));
 return seasons?.length ? seasons.map(s=>({id:s.id,number:s.number,title:s.title||`Saison ${s.number}`,episodes:episodes.filter(e=>e.seasonId===s.id)})) : [{id:null,number:1,title:'Épisodes',episodes}];
}
