CREATE OR REPLACE FUNCTION public.save_imported_api_series(_source text,_series jsonb,_episodes jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE result_id uuid; previous_count integer; ep record; num integer; delay integer; expiry timestamptz;
BEGIN
 IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Accès réservé aux administrateurs'; END IF;
 IF _source NOT IN ('apishort','dramaapi') THEN RAISE EXCEPTION 'Source invalide'; END IF;
 IF jsonb_typeof(_episodes)<>'array' OR jsonb_array_length(_episodes)=0 THEN RAISE EXCEPTION 'Aucun épisode disponible'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(_episodes) e WHERE coalesce(e->>'videoUrl','') !~ '^https?://') THEN RAISE EXCEPTION 'Vidéo invalide'; END IF;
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
  UPDATE public.episodes SET title=coalesce(nullif(ep.item->>'title',''),'Épisode '||num),video_url=ep.item->>'videoUrl',video_refreshed_at=now(),video_expires_at=expiry WHERE series_id=result_id AND number=num;
  IF NOT FOUND THEN
   INSERT INTO public.episodes(series_id,number,title,video_url,is_free,video_refreshed_at,video_expires_at) VALUES(result_id,num,coalesce(nullif(ep.item->>'title',''),'Épisode '||num),ep.item->>'videoUrl',num<=5,now(),expiry);
  END IF;
 END LOOP;
 UPDATE public.series SET episode_count=(SELECT count(*) FROM public.episodes WHERE series_id=result_id) WHERE id=result_id;
 RETURN result_id;
END $$;
REVOKE ALL ON FUNCTION public.save_imported_api_series(text,jsonb,jsonb) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.save_imported_api_series(text,jsonb,jsonb) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.import_apishort_series(_series jsonb,_episodes jsonb) RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path=public AS $$ SELECT public.save_imported_api_series('apishort',_series,_episodes) $$;
CREATE OR REPLACE FUNCTION public.import_dramaapi_series(_series jsonb,_episodes jsonb) RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path=public AS $$ SELECT public.save_imported_api_series('dramaapi',_series,_episodes) $$;