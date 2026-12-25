ALTER TABLE public.api_refresh_settings
  ADD COLUMN IF NOT EXISTS import_initial integer NOT NULL DEFAULT 2 CHECK (import_initial BETWEEN 1 AND 20),
  ADD COLUMN IF NOT EXISTS watch_percent integer NOT NULL DEFAULT 50 CHECK (watch_percent BETWEEN 1 AND 100),
  ADD COLUMN IF NOT EXISTS watch_ahead integer NOT NULL DEFAULT 3 CHECK (watch_ahead BETWEEN 0 AND 20);

INSERT INTO public.api_refresh_settings (api_source) VALUES ('apishort'), ('dramaapi') ON CONFLICT (api_source) DO NOTHING;

COMMENT ON COLUMN public.provider_refresh_settings.play_ahead IS 'DEPRECATED: replaced by api_refresh_settings.watch_ahead (episodes loaded once a viewer reaches watch_percent)';

CREATE OR REPLACE FUNCTION public.save_imported_api_series(_source text, _series jsonb, _episodes jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE result_id uuid; previous_count integer; ep record; num integer; delay integer; expiry timestamptz; url text;
BEGIN
 IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Accès réservé aux administrateurs'; END IF;
 IF _source NOT IN ('apishort','dramaapi') THEN RAISE EXCEPTION 'Source invalide'; END IF;
 IF jsonb_typeof(_episodes)<>'array' OR jsonb_array_length(_episodes)=0 THEN RAISE EXCEPTION 'Aucun épisode disponible'; END IF;
 -- An episode may arrive without a link (it is loaded when viewers reach it); a link that is present must be http(s).
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(_episodes) e WHERE coalesce(e->>'videoUrl','')<>'' AND e->>'videoUrl' !~* '^https?://') THEN RAISE EXCEPTION 'Vidéo invalide'; END IF;
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(_episodes) e WHERE e->>'videoUrl' ~* '^https?://') THEN RAISE EXCEPTION 'Aucun épisode lisible'; END IF;
 SELECT episode_count INTO previous_count FROM public.series WHERE source=_source AND provider=_series->>'provider' AND external_id=_series->>'externalId' FOR UPDATE;
 IF coalesce(previous_count,0)>jsonb_array_length(_episodes) THEN RAISE EXCEPTION 'Import incomplet : la série existante contient plus d’épisodes'; END IF;
 INSERT INTO public.series(source,provider,external_id,title,category,synopsis,poster_url,has_seasons,episode_count,is_published,language)
 VALUES(_source,_series->>'provider',_series->>'externalId',_series->>'title',_series->>'category',_series->>'synopsis',_series->>'poster',false,jsonb_array_length(_episodes),true,nullif(_series->>'language',''))
 ON CONFLICT(source,provider,external_id) DO UPDATE SET title=excluded.title,category=excluded.category,synopsis=excluded.synopsis,poster_url=excluded.poster_url,language=coalesce(excluded.language,public.series.language)
 RETURNING id INTO result_id;
 SELECT refresh_seconds INTO delay FROM public.provider_refresh_settings WHERE api_source=_source AND provider=_series->>'provider';
 delay:=coalesce(delay,CASE WHEN _source='apishort' AND _series->>'provider'='stardusttv' THEN 0 ELSE 3600 END);
 expiry:=CASE WHEN delay>0 THEN now()+make_interval(secs=>delay) ELSE NULL END;
 FOR ep IN SELECT item,ord FROM jsonb_array_elements(_episodes) WITH ORDINALITY AS x(item,ord) LOOP
  num:=CASE WHEN _source='dramaapi' THEN coalesce((ep.item->>'number')::integer,ep.ord::integer) ELSE ep.ord::integer END;
  url:=coalesce(ep.item->>'videoUrl','');
  UPDATE public.episodes SET title=coalesce(nullif(ep.item->>'title',''),'Épisode '||num),
    video_url=CASE WHEN url<>'' THEN url ELSE video_url END,
    video_refreshed_at=CASE WHEN url<>'' THEN now() ELSE video_refreshed_at END,
    video_expires_at=CASE WHEN url<>'' THEN expiry ELSE video_expires_at END
  WHERE series_id=result_id AND number=num;
  IF NOT FOUND THEN
   INSERT INTO public.episodes(series_id,number,title,video_url,is_free,video_refreshed_at,video_expires_at)
   VALUES(result_id,num,coalesce(nullif(ep.item->>'title',''),'Épisode '||num),url,num<=5,CASE WHEN url<>'' THEN now() END,CASE WHEN url<>'' THEN expiry END);
  END IF;
 END LOOP;
 UPDATE public.series SET episode_count=(SELECT count(*) FROM public.episodes WHERE series_id=result_id) WHERE id=result_id;
 RETURN result_id;
END $function$;