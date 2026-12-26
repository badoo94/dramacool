CREATE OR REPLACE FUNCTION public.watch_episode_list(_series_id uuid)
 RETURNS TABLE(id uuid, season_id uuid, number integer, title text, is_free boolean, video_url text, download_enabled boolean, can_watch boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if auth.uid() is null or not public.series_visible(_series_id) then raise exception 'Série indisponible'; end if;
  return query
    select e.id, e.season_id, e.number, e.title, e.is_free, case when a.ok then e.video_url else '' end, e.download_enabled, a.ok
    from public.episodes e
    left join public.seasons s on s.id = e.season_id
    cross join lateral (select public.episode_access(e.id) as ok) a
    where e.series_id = _series_id
    order by coalesce(s.number, 0), e.number, e.id;
end $function$;

REVOKE ALL ON FUNCTION public.watch_episode_list(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.watch_episode_list(uuid) TO authenticated, service_role;

COMMENT ON FUNCTION public.watch_episodes(uuid) IS 'DEPRECATED: replaced by watch_episode_list, which also tells whether the viewer may watch each episode';