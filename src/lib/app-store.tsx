import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import type { DramaItem } from './dramabox.types';
import { useAuth } from '@/hooks/use-auth';
import { startAdUnlock, unlockEpisode } from './dramabox.functions';
import { unlockPath, unlockLimitsLeft, type AdCreative, type SeriesUnlockStatus } from './ad-rules';
import { settingsQuery } from './settings';
import type { SeasonBlock } from './series';
import { backDepth, backStep, pushTab } from './nav-rules';
import { supabase } from '@/integrations/supabase/client';
export type AppTab='home'|'foryou'|'playlist'|'ranking'|'profile';
export interface WatchHistoryEntry {drama:DramaItem;episodeIndex:number;currentTime:number;duration:number;updatedAt:number}
export interface PersistedState {coins:number;isVip:boolean;checkInStreak:number;lastCheckInDate:string|null;claimedMissions:string[];favorites:DramaItem[];likedIds:string[];downloads:DramaItem[];watchHistory:Record<string,WatchHistoryEntry>;unlockedEpisodes:Record<string,number[]>;customApiKey:string}
export const EPISODE_UNLOCK_COST=50;
export const FREE_EPISODE_COUNT=5;
export const DEFAULT_STATE:PersistedState={coins:0,isVip:false,checkInStreak:0,lastCheckInDate:null,claimedMissions:[],favorites:[],likedIds:[],downloads:[],watchHistory:{},unlockedEpisodes:{},customApiKey:''};
export function isEpisodeUnlocked(state:Pick<PersistedState,'isVip'|'unlockedEpisodes'>,bookId:string,episodeIndex:number,opts?:{isFree?:boolean}){
 if(opts?.isFree ?? episodeIndex<FREE_EPISODE_COUNT) return true;
 return state.isVip || (state.unlockedEpisodes[bookId]?.includes(episodeIndex)??false);
}
export function hasVipAccess(scope:'afro'|'general',access:{localVip:boolean;afroUntil:string|null;generalUntil:string|null},now=Date.now()){
 const until=scope==='afro'?access.afroUntil:access.generalUntil;
 return !!until && new Date(until).getTime()>now;
}
interface Target {drama:DramaItem;episodeIndex:number}
interface PaywallTarget extends Target {onUnlocked?:()=>void;ad?:AdCreative;/** First step: the viewer is asked to watch ads; the ad itself is picked on their click. */intro?:boolean;/** Points limit of this series reached: the points button is hidden. */pointsBlocked?:boolean;/** Points and ad limits both reached: only VIP is offered. */vipOnly?:boolean}
interface DrawerTarget {drama:DramaItem;currentIndex:number;onSelect:(idx:number)=>void}
interface AppStoreValue {
 state:PersistedState;activeTab:AppTab;setActiveTab:(tab:AppTab)=>void;
 detailDrama:DramaItem|null;openDetail:(drama:DramaItem)=>void;closeDetail:()=>void;
 playerTarget:Target|null;openPlayer:(drama:DramaItem,index?:number)=>void;closePlayer:()=>void;
 episodeDrawerDrama:DrawerTarget|null;openEpisodeDrawer:(drama:DramaItem,index:number,onSelect:(idx:number)=>void)=>void;closeEpisodeDrawer:()=>void;
 paywallTarget:PaywallTarget|null;openPaywall:(drama:DramaItem,index:number,onUnlocked?:()=>void)=>void;closePaywall:()=>void;revealAd:()=>Promise<void>;
 toggleFavorite:(drama:DramaItem)=>void;toggleLike:(id:string)=>void;
 recordProgress:(drama:DramaItem,index:number,time:number,duration:number)=>void;removeHistory:(id:string)=>void;
 unlockEpisodeWithCoins:(id:string,index:number)=>Promise<boolean>;totalCoins:number;episodeCost:number;
 vipFor:(drama:DramaItem)=>boolean;canWatch:(drama:DramaItem,index:number,isFree?:boolean)=>boolean;
 setCustomApiKey:(key:string)=>void;
 /** Device back button: closes the top window or returns to the previous tab; false when nothing is left. */
 handleBack:()=>boolean;
 /** Back presses the app can absorb before asking to leave. */
 backDepth:number;
}
const AppStoreContext=createContext<AppStoreValue|null>(null);
export function AppStoreProvider({children}:{children:ReactNode}){
 const {user,profile,refreshProfile}=useAuth();const qc=useQueryClient();
 const settings=useQuery(settingsQuery);
 const [state,setState]=useState(DEFAULT_STATE);const [hydrated,setHydrated]=useState(false);
 const [activeTab,setActiveTabRaw]=useState<AppTab>('home');const [tabHistory,setTabHistory]=useState<AppTab[]>([]);
 const setActiveTab=useCallback((tab:AppTab)=>{setTabHistory(h=>pushTab(h,activeTab,tab));setActiveTabRaw(tab);},[activeTab]);
 const [detailDrama,setDetailDrama]=useState<DramaItem|null>(null);
 const [playerTarget,setPlayerTarget]=useState<Target|null>(null);
 const [episodeDrawerDrama,setEpisodeDrawerDrama]=useState<DrawerTarget|null>(null);
 const [paywallTarget,setPaywallTarget]=useState<PaywallTarget|null>(null);
 const storageKey=user?`afrodrama_library_${user.id}`:null;
 useEffect(()=>{setHydrated(false);setState(DEFAULT_STATE);if(!storageKey)return;
  try{const raw=window.localStorage.getItem(storageKey);if(raw){const parsed=JSON.parse(raw) as Partial<PersistedState>;setState({...DEFAULT_STATE,favorites:Array.isArray(parsed.favorites)?parsed.favorites:[],likedIds:Array.isArray(parsed.likedIds)?parsed.likedIds:[],watchHistory:parsed.watchHistory??{}});}}catch{/* Ignore corrupt preferences. */}setHydrated(true);
 },[storageKey]);
 useEffect(()=>{if(!hydrated||!storageKey)return;try{window.localStorage.setItem(storageKey,JSON.stringify({favorites:state.favorites,likedIds:state.likedIds,watchHistory:state.watchHistory}));}catch{/* Ignore storage quota. */}},[state,hydrated,storageKey]);
 const vipFor=useCallback((drama:DramaItem)=>hasVipAccess(drama.scope??'general',{localVip:false,afroUntil:profile?.vip_afro_until??null,generalUntil:profile?.vip_general_until??null}),[profile]);
 const canWatch=useCallback((drama:DramaItem,index:number,isFree?:boolean)=>{
  const blocks=qc.getQueryData<SeasonBlock[]>(['series-structure',drama.seriesId]);
  const ep=blocks?.flatMap(b=>b.episodes)[index];
  // The server says who may watch: an accessible episode can still be waiting for its link.
  if(ep) return ep.canWatch ?? !!ep.videoUrl;
  return !!isFree || vipFor(drama);
 },[qc,vipFor]);
 const unlockEpisodeWithCoins=useCallback(async(bookId:string,episodeIndex:number)=>{
  const seriesId=bookId.replace(/^db-/,'');
  try{await unlockEpisode({data:{seriesId,episodeIndex}});refreshProfile();await qc.invalidateQueries({queryKey:['series-structure',seriesId]});await qc.invalidateQueries({queryKey:['dramabox-episodes']});toast.success('Épisode débloqué avec vos points',{duration:Infinity,action:{label:'OK',onClick:()=>{}}});return true;}catch(e){toast.error(e instanceof Error?e.message:'Déblocage impossible');return false;}
 },[qc,refreshProfile]);
 // Locked episode: free ad unlocks first (while the series' ad limit allows it), then points automatically, then the paywall.
 const coins=profile?.coins??0;const cost=settings.data?.episode_cost??EPISODE_UNLOCK_COST;const unlocking=useRef(false);
 const requestUnlock=useCallback(async(drama:DramaItem,episodeIndex:number,onUnlocked?:()=>void)=>{
  if(unlocking.current)return;unlocking.current=true;
  const base={drama,episodeIndex,...(onUnlocked?{onUnlocked}:{})};
  try{
   if(!drama.seriesId){setPaywallTarget(base);return;}
   const {data:st}=await supabase.rpc('series_unlock_status',{_series_id:drama.seriesId});
   const raw=st as {points_limit:number;ad_limit:number;points_used:number;ad_used:number}|null;
   const status:SeriesUnlockStatus|null=raw?{pointsLimit:raw.points_limit,adLimit:raw.ad_limit,pointsUsed:raw.points_used,adUsed:raw.ad_used}:null;
   const left=unlockLimitsLeft(status);
   const {count}=left.ad?await supabase.from('ads').select('id',{count:'exact',head:true}).eq('is_active',true):{count:0};
   const path=unlockPath({hasAccess:false,coins,cost,pointsLeft:left.points,adLeft:left.ad&&!!count});
   const limited={...base,...(left.points?{}:{pointsBlocked:true})};
   if(path==='vip'){setPaywallTarget({...limited,vipOnly:true});return;}
   if(path==='points'){if(await unlockEpisodeWithCoins(drama.bookId,episodeIndex))onUnlocked?.();else setPaywallTarget(limited);return;}
   if(path==='paywall'){setPaywallTarget(limited);return;}
   setPaywallTarget({...limited,intro:true});
  }finally{unlocking.current=false;}
 },[coins,cost,unlockEpisodeWithCoins]);
 const revealAd=useCallback(async()=>{
  const target=paywallTarget;if(!target?.intro||!target.drama.seriesId)return;
  const {intro:_intro,...base}=target;
  let ad:AdCreative|null=null;
  try{ad=await startAdUnlock({data:{seriesId:target.drama.seriesId,episodeIndex:target.episodeIndex}});}catch{ad=null;}
  if(!ad)toast('Aucune publicité disponible pour le moment.');
  setPaywallTarget(ad?{...base,ad}:base);
 },[paywallTarget]);
 const handleBack=useCallback(()=>{
  const step=backStep({paywall:!!paywallTarget,episodes:!!episodeDrawerDrama,player:!!playerTarget,detail:!!detailDrama,tabHistory:tabHistory.length});
  if(step==='paywall')setPaywallTarget(null);else if(step==='episodes')setEpisodeDrawerDrama(null);else if(step==='player')setPlayerTarget(null);else if(step==='detail')setDetailDrama(null);
  else if(step==='tab'){const prev=tabHistory[tabHistory.length-1];if(prev)setActiveTabRaw(prev);setTabHistory(h=>h.slice(0,-1));}
  else return false;
  return true;
 },[paywallTarget,episodeDrawerDrama,playerTarget,detailDrama,tabHistory]);
 const value=useMemo<AppStoreValue>(()=>({state,activeTab,setActiveTab,detailDrama,openDetail:setDetailDrama,closeDetail:()=>setDetailDrama(null),playerTarget,
  openPlayer:(drama,index)=>{setDetailDrama(null);setPlayerTarget({drama,episodeIndex:index??state.watchHistory[drama.bookId]?.episodeIndex??0});},closePlayer:()=>setPlayerTarget(null),
  episodeDrawerDrama,openEpisodeDrawer:(drama,currentIndex,onSelect)=>setEpisodeDrawerDrama({drama,currentIndex,onSelect}),closeEpisodeDrawer:()=>setEpisodeDrawerDrama(null),
  paywallTarget,openPaywall:(drama,episodeIndex,onUnlocked)=>void requestUnlock(drama,episodeIndex,onUnlocked),closePaywall:()=>setPaywallTarget(null),revealAd,
  toggleFavorite:drama=>setState(prev=>({...prev,favorites:prev.favorites.some(d=>d.bookId===drama.bookId)?prev.favorites.filter(d=>d.bookId!==drama.bookId):[drama,...prev.favorites]})),
  toggleLike:id=>setState(prev=>({...prev,likedIds:prev.likedIds.includes(id)?prev.likedIds.filter(x=>x!==id):[...prev.likedIds,id]})),
  recordProgress:(drama,episodeIndex,currentTime,duration)=>setState(prev=>({...prev,watchHistory:{...prev.watchHistory,[drama.bookId]:{drama,episodeIndex,currentTime,duration,updatedAt:Date.now()}}})),
  removeHistory:id=>setState(prev=>{const watchHistory={...prev.watchHistory};delete watchHistory[id];return {...prev,watchHistory};}),
  unlockEpisodeWithCoins,totalCoins:coins,episodeCost:cost,vipFor,canWatch,setCustomApiKey:()=>{},handleBack,
  backDepth:backDepth({paywall:!!paywallTarget,episodes:!!episodeDrawerDrama,player:!!playerTarget,detail:!!detailDrama,tabHistory:tabHistory.length}),
 }),[tabHistory.length,state,activeTab,setActiveTab,handleBack,revealAd,detailDrama,playerTarget,episodeDrawerDrama,paywallTarget,unlockEpisodeWithCoins,requestUnlock,coins,cost,vipFor,canWatch]);
 return <AppStoreContext.Provider value={value}>{children}</AppStoreContext.Provider>;
}
export function useAppStore(){const value=useContext(AppStoreContext);if(!value)throw new Error('AppStoreProvider missing');return value;}
