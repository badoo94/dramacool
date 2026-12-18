ALTER TABLE public.series DROP CONSTRAINT IF EXISTS series_source_check;
ALTER TABLE public.series ADD CONSTRAINT series_source_check CHECK (source IN ('apishort', 'dramaapi', 'manual'));

ALTER TABLE public.episodes
  ADD COLUMN video_refreshed_at timestamptz,
  ADD COLUMN video_expires_at timestamptz;
CREATE INDEX episodes_video_expires_idx ON public.episodes(video_expires_at) WHERE video_expires_at IS NOT NULL;
COMMENT ON COLUMN public.episodes.video_refreshed_at IS 'Dernière obtention réussie du lien auprès du fournisseur.';
COMMENT ON COLUMN public.episodes.video_expires_at IS 'Échéance calculée avec le délai du fournisseur ; NULL signifie lien sans renouvellement programmé.';

CREATE TABLE public.provider_refresh_settings (
  api_source text NOT NULL CHECK (api_source IN ('apishort', 'dramaapi')),
  provider text NOT NULL,
  refresh_seconds integer NOT NULL DEFAULT 3600 CHECK (refresh_seconds BETWEEN 0 AND 604800),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (api_source, provider)
);
GRANT SELECT, INSERT, UPDATE ON public.provider_refresh_settings TO authenticated;
GRANT ALL ON public.provider_refresh_settings TO service_role;
ALTER TABLE public.provider_refresh_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "provider refresh read" ON public.provider_refresh_settings FOR SELECT TO authenticated USING (true);
CREATE POLICY "provider refresh admin insert" ON public.provider_refresh_settings FOR INSERT TO authenticated WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin')));
CREATE POLICY "provider refresh admin update" ON public.provider_refresh_settings FOR UPDATE TO authenticated USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'))) WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin')));

CREATE TABLE public.video_refresh_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  episode_id uuid REFERENCES public.episodes(id) ON DELETE SET NULL,
  series_id uuid REFERENCES public.series(id) ON DELETE SET NULL,
  api_source text NOT NULL,
  provider text NOT NULL DEFAULT '',
  series_title text NOT NULL DEFAULT '',
  episode_number integer NOT NULL,
  status text NOT NULL CHECK (status IN ('success', 'error')),
  error text NOT NULL DEFAULT '',
  attempted_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX video_refresh_attempts_status_date_idx ON public.video_refresh_attempts(status, attempted_at DESC);
CREATE INDEX video_refresh_attempts_episode_idx ON public.video_refresh_attempts(episode_id, attempted_at DESC);
GRANT SELECT ON public.video_refresh_attempts TO authenticated;
GRANT ALL ON public.video_refresh_attempts TO service_role;
ALTER TABLE public.video_refresh_attempts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "video refresh attempts admin read" ON public.video_refresh_attempts FOR SELECT TO authenticated USING ((SELECT public.has_role((SELECT auth.uid()), 'admin')));

CREATE OR REPLACE FUNCTION public.import_dramaapi_series(_series jsonb, _episodes jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  result_id uuid;
  ep record;
  episode_number_value integer;
  refresh_delay integer;
  expiry timestamptz;
  total integer;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Accès réservé aux administrateurs'; END IF;
  IF jsonb_typeof(_episodes) <> 'array' OR jsonb_array_length(_episodes) = 0 THEN RAISE EXCEPTION 'Aucun épisode disponible'; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(_episodes) item WHERE coalesce(item->>'videoUrl', '') !~ '^https?://') THEN RAISE EXCEPTION 'Un épisode ne contient pas de vidéo valide'; END IF;

  INSERT INTO public.series (source, provider, external_id, title, category, synopsis, poster_url, has_seasons, episode_count, is_published)
  VALUES ('dramaapi', _series->>'provider', _series->>'externalId', _series->>'title', _series->>'category', _series->>'synopsis', _series->>'poster', false, jsonb_array_length(_episodes), true)
  ON CONFLICT (provider, external_id) DO UPDATE SET
    title = excluded.title, category = excluded.category, synopsis = excluded.synopsis,
    poster_url = excluded.poster_url, has_seasons = false
  RETURNING id INTO result_id;

  SELECT refresh_seconds INTO refresh_delay FROM public.provider_refresh_settings WHERE api_source = 'dramaapi' AND provider = _series->>'provider';
  refresh_delay := coalesce(refresh_delay, 3600);
  expiry := CASE WHEN refresh_delay > 0 THEN now() + make_interval(secs => refresh_delay) ELSE NULL END;

  FOR ep IN SELECT item, ord FROM jsonb_array_elements(_episodes) WITH ORDINALITY AS x(item, ord) LOOP
    episode_number_value := coalesce(nullif(ep.item->>'number', '')::integer, ep.ord::integer);
    UPDATE public.episodes SET
      title = coalesce(nullif(ep.item->>'title', ''), 'Épisode ' || episode_number_value),
      video_url = ep.item->>'videoUrl', video_refreshed_at = now(), video_expires_at = expiry
    WHERE series_id = result_id AND number = episode_number_value;
    IF NOT FOUND THEN
      INSERT INTO public.episodes (series_id, number, title, video_url, is_free, video_refreshed_at, video_expires_at)
      VALUES (result_id, episode_number_value, coalesce(nullif(ep.item->>'title', ''), 'Épisode ' || episode_number_value), ep.item->>'videoUrl', episode_number_value <= 5, now(), expiry);
    END IF;
  END LOOP;
  SELECT count(*) INTO total FROM public.episodes WHERE series_id = result_id;
  UPDATE public.series SET episode_count = total WHERE id = result_id;
  RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.import_dramaapi_series(jsonb, jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.import_dramaapi_series(jsonb, jsonb) TO authenticated, service_role;