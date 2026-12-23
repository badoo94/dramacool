ALTER TABLE public.series DROP CONSTRAINT IF EXISTS series_provider_external_id_key;
ALTER TABLE public.series ADD CONSTRAINT series_source_provider_external_id_key UNIQUE (source, provider, external_id);

CREATE OR REPLACE FUNCTION public.import_apishort_series(_series jsonb, _episodes jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE result_id uuid; refresh_delay integer; expiry timestamptz;
BEGIN
 IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Accès réservé aux administrateurs'; END IF;
 IF jsonb_typeof(_episodes) <> 'array' OR jsonb_array_length(_episodes) = 0 THEN RAISE EXCEPTION 'Aucun épisode disponible'; END IF;
 IF EXISTS (SELECT 1 FROM jsonb_array_elements(_episodes) ep WHERE coalesce(ep->>'videoUrl','') !~ '^https?://') THEN RAISE EXCEPTION 'Un épisode ne contient pas de vidéo valide'; END IF;
 INSERT INTO public.series (source, provider, external_id, title, category, synopsis, poster_url, has_seasons, episode_count, is_published)
 VALUES ('apishort', _series->>'provider', _series->>'externalId', _series->>'title', _series->>'category', _series->>'synopsis', _series->>'poster', false, jsonb_array_length(_episodes), true)
 ON CONFLICT (source, provider, external_id) DO UPDATE SET title=excluded.title, category=excluded.category, synopsis=excluded.synopsis, poster_url=excluded.poster_url, has_seasons=false, episode_count=excluded.episode_count, is_published=true
 RETURNING id INTO result_id;
 SELECT refresh_seconds INTO refresh_delay FROM public.provider_refresh_settings WHERE api_source='apishort' AND provider=_series->>'provider';
 refresh_delay := coalesce(refresh_delay, CASE WHEN _series->>'provider'='stardusttv' THEN 0 ELSE 3600 END);
 expiry := CASE WHEN refresh_delay > 0 THEN now() + make_interval(secs => refresh_delay) ELSE NULL END;
 CREATE TEMP TABLE _kept_downloads ON COMMIT DROP AS SELECT number FROM public.episodes WHERE series_id=result_id AND download_enabled;
 DELETE FROM public.episodes WHERE series_id = result_id;
 INSERT INTO public.episodes (series_id, number, title, video_url, is_free, download_enabled, video_refreshed_at, video_expires_at)
 SELECT result_id, ord::integer, coalesce(nullif(ep->>'title',''), 'Épisode ' || ord), ep->>'videoUrl', ord <= 5, EXISTS(SELECT 1 FROM _kept_downloads k WHERE k.number=ord::integer), now(), expiry
 FROM jsonb_array_elements(_episodes) WITH ORDINALITY AS x(ep, ord);
 DROP TABLE _kept_downloads;
 RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.import_apishort_series(jsonb,jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.import_apishort_series(jsonb,jsonb) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.import_dramaapi_series(_series jsonb, _episodes jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE result_id uuid; ep record; episode_number_value integer; refresh_delay integer; expiry timestamptz; total integer;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Accès réservé aux administrateurs'; END IF;
  IF jsonb_typeof(_episodes) <> 'array' OR jsonb_array_length(_episodes) = 0 THEN RAISE EXCEPTION 'Aucun épisode disponible'; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(_episodes) item WHERE coalesce(item->>'videoUrl', '') !~ '^https?://') THEN RAISE EXCEPTION 'Un épisode ne contient pas de vidéo valide'; END IF;
  INSERT INTO public.series (source, provider, external_id, title, category, synopsis, poster_url, has_seasons, episode_count, is_published)
  VALUES ('dramaapi', _series->>'provider', _series->>'externalId', _series->>'title', _series->>'category', _series->>'synopsis', _series->>'poster', false, jsonb_array_length(_episodes), true)
  ON CONFLICT (source, provider, external_id) DO UPDATE SET title=excluded.title, category=excluded.category, synopsis=excluded.synopsis, poster_url=excluded.poster_url, has_seasons=false
  RETURNING id INTO result_id;
  SELECT refresh_seconds INTO refresh_delay FROM public.provider_refresh_settings WHERE api_source='dramaapi' AND provider=_series->>'provider';
  refresh_delay := coalesce(refresh_delay, 3600);
  expiry := CASE WHEN refresh_delay > 0 THEN now() + make_interval(secs => refresh_delay) ELSE NULL END;
  FOR ep IN SELECT item, ord FROM jsonb_array_elements(_episodes) WITH ORDINALITY AS x(item, ord) LOOP
    episode_number_value := coalesce(nullif(ep.item->>'number', '')::integer, ep.ord::integer);
    UPDATE public.episodes SET title=coalesce(nullif(ep.item->>'title', ''), 'Épisode ' || episode_number_value), video_url=ep.item->>'videoUrl', video_refreshed_at=now(), video_expires_at=expiry
    WHERE series_id=result_id AND number=episode_number_value;
    IF NOT FOUND THEN
      INSERT INTO public.episodes (series_id, number, title, video_url, is_free, video_refreshed_at, video_expires_at)
      VALUES (result_id, episode_number_value, coalesce(nullif(ep.item->>'title', ''), 'Épisode ' || episode_number_value), ep.item->>'videoUrl', episode_number_value <= 5, now(), expiry);
    END IF;
  END LOOP;
  SELECT count(*) INTO total FROM public.episodes WHERE series_id=result_id;
  UPDATE public.series SET episode_count=total WHERE id=result_id;
  RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.import_dramaapi_series(jsonb, jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.import_dramaapi_series(jsonb, jsonb) TO authenticated, service_role;