import { queryOptions } from '@tanstack/react-query';
import { getDramaCatalog, getSeriesStructure } from './dramabox.functions';
import type { DramaEpisode } from './dramabox.types';
export interface SeasonBlock {id:string|null;number:number;title:string;episodes:DramaEpisode[]}
export function scopeForCategory(category:string):'afro'|'general'{return /afro/i.test(category)?'afro':'general';}
export const dbSeriesQuery=queryOptions({queryKey:['db-series'],staleTime:60_000,queryFn:async()=> (await getDramaCatalog({data:{}})).recommend});
export function seriesStructureQuery(seriesId:string){return queryOptions({queryKey:['series-structure',seriesId],staleTime:60_000,queryFn:():Promise<SeasonBlock[]>=>getSeriesStructure({data:{id:seriesId}})});}
export function flattenSeasons(blocks:SeasonBlock[]):DramaEpisode[]{return blocks.flatMap(b=>b.episodes);}
