CREATE INDEX video_refresh_attempts_series_idx ON public.video_refresh_attempts(series_id, attempted_at DESC);

CREATE OR REPLACE FUNCTION public.set_provider_refresh_seconds(_api_source text, _provider text, _seconds integer)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Accès réservé aux administrateurs'; END IF;
  IF _api_source NOT IN ('apishort', 'dramaapi') OR _seconds < 0 OR _seconds > 604800 THEN RAISE EXCEPTION 'Réglage de renouvellement invalide'; END IF;
  INSERT INTO public.provider_refresh_settings(api_source, provider, refresh_seconds, updated_at)
  VALUES (_api_source, _provider, _seconds, now())
  ON CONFLICT (api_source, provider) DO UPDATE SET refresh_seconds = excluded.refresh_seconds, updated_at = now();
  UPDATE public.episodes e SET video_expires_at = CASE
    WHEN _seconds = 0 THEN NULL
    ELSE coalesce(e.video_refreshed_at, e.created_at) + make_interval(secs => _seconds)
  END
  FROM public.series s
  WHERE s.id = e.series_id AND s.source = _api_source AND s.provider = _provider;
END;
$$;
REVOKE ALL ON FUNCTION public.set_provider_refresh_seconds(text, text, integer) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.set_provider_refresh_seconds(text, text, integer) TO authenticated, service_role;