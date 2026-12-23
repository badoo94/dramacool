CREATE OR REPLACE FUNCTION public.video_renewal_queue(_scope text DEFAULT 'expired', _series_id uuid DEFAULT NULL, _api_source text DEFAULT NULL, _exclude uuid[] DEFAULT '{}', _limit integer DEFAULT 50, _offset integer DEFAULT 0)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
WITH eligible AS (
 SELECT e.id,e.series_id,e.number,e.title,e.video_refreshed_at,e.video_expires_at,e.created_at,s.title AS series_title,s.source AS api_source,s.provider,
 coalesce(p.refresh_seconds,CASE WHEN s.source='apishort' AND s.provider='stardusttv' THEN 0 ELSE 3600 END) AS refresh_seconds,
 (SELECT a.status FROM public.video_refresh_attempts a WHERE a.episode_id=e.id ORDER BY a.attempted_at DESC,a.id DESC LIMIT 1) AS latest_status
 FROM public.episodes e JOIN public.series s ON s.id=e.series_id
 LEFT JOIN public.provider_refresh_settings p ON p.api_source=s.source AND p.provider=s.provider
 WHERE s.source IN ('apishort','dramaapi') AND (_series_id IS NULL OR s.id=_series_id) AND (_api_source IS NULL OR s.source=_api_source) AND NOT(e.id=ANY(_exclude))
), filtered AS (
 SELECT * FROM eligible WHERE
 (_scope='all' OR (_scope='failed' AND latest_status='error') OR (_scope='expired' AND refresh_seconds>0 AND coalesce(video_expires_at,coalesce(video_refreshed_at,created_at)+make_interval(secs=>refresh_seconds))<=now()))
), page AS (
 SELECT * FROM filtered ORDER BY series_id,number,id LIMIT greatest(1,least(_limit,150)) OFFSET greatest(0,_offset)
)
SELECT jsonb_build_object('total',(SELECT count(*) FROM filtered),'items',coalesce((SELECT jsonb_agg(to_jsonb(page)) FROM page),'[]'::jsonb))
$$;
REVOKE ALL ON FUNCTION public.video_renewal_queue(text,uuid,text,uuid[],integer,integer) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.video_renewal_queue(text,uuid,text,uuid[],integer,integer) TO service_role;