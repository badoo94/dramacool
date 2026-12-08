import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks=vi.hoisted(()=>({detail:vi.fn(),episodes:vi.fn(),auth:{}}));
vi.mock('@tanstack/react-start',()=>({createServerFn:()=>{const builder={middleware:()=>builder,inputValidator:()=>builder,handler:(fn:unknown)=>fn};return builder;}}));
vi.mock('@/integrations/supabase/auth-middleware',()=>({requireSupabaseAuth:mocks.auth}));
vi.mock('@/lib/dramabox.server',()=>({fetchDramaCatalogServer:vi.fn(),fetchDramaDetailServer:mocks.detail,fetchDramaEpisodesServer:mocks.episodes,searchDramasServer:vi.fn(),fetchStructureServer:vi.fn()}));
import { getDownloadUrl, unlockEpisode } from '@/lib/dramabox.functions';
type Input={data:{seriesId:string;episodeIndex:number};context:{supabase:{rpc:ReturnType<typeof vi.fn>}}};
const input=(rpc:ReturnType<typeof vi.fn>):Input=>({data:{seriesId:'11111111-1111-4111-8111-111111111111',episodeIndex:0},context:{supabase:{rpc}}});
const invoke=(fn:unknown,data:Input)=>(fn as (data:Input)=>Promise<unknown>)(data);
beforeEach(()=>vi.clearAllMocks());
describe('account episode actions',()=>{
 it('uses the configured database debit, never a browser-supplied point amount',async()=>{
  const rpc=vi.fn().mockImplementation((name:string)=>Promise.resolve({data:name==='watch_episodes'?[{id:'episode-id'}]:93,error:null}));
  expect(await invoke(unlockEpisode,input(rpc))).toBe(93);
  expect(rpc).toHaveBeenCalledWith('unlock_episode',{_episode_id:'episode-id'});
 });
 it('does not report an unlock when the database rejects insufficient points',async()=>{
  const rpc=vi.fn().mockImplementation((name:string)=>Promise.resolve(name==='watch_episodes'?{data:[{id:'episode-id'}],error:null}:{data:null,error:{message:'Points insuffisants'}}));
  await expect(invoke(unlockEpisode,input(rpc))).rejects.toThrow('Points insuffisants');
 });
 it('refuses an episode the administrator has not marked downloadable',async()=>{
  mocks.detail.mockResolvedValue({drama:{bookName:'Série'}});mocks.episodes.mockResolvedValue({episodes:[{videoUrl:'https://example.test/episode.mp4',downloadEnabled:false}]});
  await expect(invoke(getDownloadUrl,input(vi.fn()))).rejects.toThrow('Téléchargement non autorisé');
 });
 it('refuses a locked episode even when it is marked downloadable',async()=>{
  mocks.detail.mockResolvedValue({drama:{downloadEnabled:true,bookName:'Série'}});mocks.episodes.mockResolvedValue({episodes:[{videoUrl:'',downloadEnabled:true}]});
  await expect(invoke(getDownloadUrl,input(vi.fn()))).rejects.toThrow('Débloquez');
 });
 it('returns the accessible file of a downloadable episode',async()=>{
  mocks.detail.mockResolvedValue({drama:{downloadEnabled:true,bookName:'Série'}});mocks.episodes.mockResolvedValue({episodes:[{videoUrl:'https://example.test/episode.mp4',downloadEnabled:true}]});
  expect(await invoke(getDownloadUrl,input(vi.fn()))).toEqual({url:'https://example.test/episode.mp4',filename:'Série-1.mp4'});
 });
});
