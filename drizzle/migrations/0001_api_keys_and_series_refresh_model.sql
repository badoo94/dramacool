CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

DROP FUNCTION IF EXISTS public.video_renewal_queue(text,uuid,text,uuid[],integer,integer);
COMMENT ON TABLE public.video_refresh_attempts IS 'DEPRECATED: replaced by refresh_series_results and refresh_episode_failures';

ALTER TABLE public.provider_refresh_settings
  ADD COLUMN play_ahead integer NOT NULL DEFAULT 5 CHECK (play_ahead BETWEEN 0 AND 50),
  ADD COLUMN auto_ahead integer NOT NULL DEFAULT 5 CHECK (auto_ahead BETWEEN 0 AND 50),
  ADD COLUMN whole_series boolean NOT NULL DEFAULT false;

CREATE TABLE public.api_keys (
  api_source text PRIMARY KEY CHECK (api_source IN ('apishort', 'dramaapi')),
  ciphertext text NOT NULL,
  last4 text NOT NULL DEFAULT '',
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.api_keys TO service_role;
ALTER TABLE public.api_keys ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.api_refresh_settings (
  api_source text PRIMARY KEY CHECK (api_source IN ('apishort', 'dramaapi')),
  auto_enabled boolean NOT NULL DEFAULT false,
  auto_started_at timestamptz,
  last_auto_run_at timestamptz,
  last_auto_note text NOT NULL DEFAULT ''
);
GRANT ALL ON public.api_refresh_settings TO service_role;
ALTER TABLE public.api_refresh_settings ENABLE ROW LEVEL SECURITY;
INSERT INTO public.api_refresh_settings (api_source) VALUES ('apishort'), ('dramaapi');

CREATE TABLE public.cron_hook (
  id integer PRIMARY KEY CHECK (id = 1),
  url text NOT NULL,
  token text NOT NULL
);
GRANT ALL ON public.cron_hook TO service_role;
ALTER TABLE public.cron_hook ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.watch_positions (
  user_id uuid NOT NULL,
  series_id uuid NOT NULL REFERENCES public.series(id) ON DELETE CASCADE,
  episode_number integer NOT NULL,
  watched_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, series_id)
);
CREATE INDEX watch_positions_series_idx ON public.watch_positions (series_id, watched_at DESC);
GRANT ALL ON public.watch_positions TO service_role;
ALTER TABLE public.watch_positions ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.refresh_series_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  origin text NOT NULL CHECK (origin IN ('play', 'auto')),
  series_id uuid NOT NULL REFERENCES public.series(id) ON DELETE CASCADE,
  api_source text NOT NULL,
  provider text NOT NULL DEFAULT '',
  series_title text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'success' CHECK (status IN ('success', 'error')),
  renewed integer NOT NULL DEFAULT 0,
  attempted_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (origin, series_id)
);
CREATE INDEX refresh_series_results_list_idx ON public.refresh_series_results (api_source, origin, status, attempted_at DESC);
CREATE INDEX refresh_series_results_series_idx ON public.refresh_series_results (series_id);
GRANT ALL ON public.refresh_series_results TO service_role;
ALTER TABLE public.refresh_series_results ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.refresh_episode_failures (
  result_id uuid NOT NULL REFERENCES public.refresh_series_results(id) ON DELETE CASCADE,
  episode_number integer NOT NULL,
  reason text NOT NULL DEFAULT '',
  PRIMARY KEY (result_id, episode_number)
);
GRANT ALL ON public.refresh_episode_failures TO service_role;
ALTER TABLE public.refresh_episode_failures ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.save_provider_refresh_settings(_api_source text, _provider text, _seconds integer, _play_ahead integer, _auto_ahead integer, _whole_series boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Accès réservé aux administrateurs'; END IF;
  IF _play_ahead NOT BETWEEN 0 AND 50 OR _auto_ahead NOT BETWEEN 0 AND 50 THEN RAISE EXCEPTION 'Réglage de renouvellement invalide'; END IF;
  PERFORM public.set_provider_refresh_seconds(_api_source, _provider, _seconds);
  UPDATE public.provider_refresh_settings SET play_ahead = _play_ahead, auto_ahead = _auto_ahead, whole_series = _whole_series, updated_at = now()
  WHERE api_source = _api_source AND provider = _provider;
END;
$$;
REVOKE ALL ON FUNCTION public.save_provider_refresh_settings(text, text, integer, integer, integer, boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.save_provider_refresh_settings(text, text, integer, integer, integer, boolean) TO authenticated, service_role;

-- Saves every link received for a series in one statement, then updates that series' entry in the result list it was launched from.
CREATE OR REPLACE FUNCTION public.apply_refresh(_series_id uuid, _origin text, _links jsonb, _failures jsonb, _expires_at timestamptz)
RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE rid uuid; s record; ok integer[]; remaining integer;
BEGIN
  SELECT id, title, source, provider INTO s FROM public.series WHERE id = _series_id;
  IF NOT FOUND THEN RETURN 0; END IF;
  UPDATE public.episodes e SET video_url = l.url, video_refreshed_at = now(), video_expires_at = _expires_at
  FROM jsonb_to_recordset(_links) AS l(number integer, url text)
  WHERE e.series_id = _series_id AND e.number = l.number AND l.url ~* '^https?://';
  SELECT coalesce(array_agg(l.number), '{}') INTO ok FROM jsonb_to_recordset(_links) AS l(number integer, url text) WHERE l.url ~* '^https?://';
  IF _origin NOT IN ('play', 'auto') THEN RETURN 0; END IF;
  INSERT INTO public.refresh_series_results (origin, series_id, api_source, provider, series_title, renewed, attempted_at)
  VALUES (_origin, _series_id, s.source, coalesce(s.provider, ''), s.title, cardinality(ok), now())
  ON CONFLICT (origin, series_id) DO UPDATE SET attempted_at = now(), renewed = excluded.renewed, series_title = excluded.series_title, provider = excluded.provider
  RETURNING id INTO rid;
  DELETE FROM public.refresh_episode_failures WHERE result_id = rid AND episode_number = ANY(ok);
  INSERT INTO public.refresh_episode_failures (result_id, episode_number, reason)
  SELECT rid, f.number, left(coalesce(f.reason, ''), 500) FROM jsonb_to_recordset(_failures) AS f(number integer, reason text)
  ON CONFLICT (result_id, episode_number) DO UPDATE SET reason = excluded.reason;
  SELECT count(*) INTO remaining FROM public.refresh_episode_failures WHERE result_id = rid;
  IF remaining = 0 AND _origin = 'play' THEN
    DELETE FROM public.refresh_series_results WHERE id = rid;
  ELSE
    UPDATE public.refresh_series_results SET status = CASE WHEN remaining = 0 THEN 'success' ELSE 'error' END WHERE id = rid;
  END IF;
  RETURN remaining;
END;
$$;
REVOKE ALL ON FUNCTION public.apply_refresh(uuid, text, jsonb, jsonb, timestamptz) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_refresh(uuid, text, jsonb, jsonb, timestamptz) TO service_role;

-- Series the automatic update must renew now. Whole-series providers: any series with a link due.
-- Episode-by-episode providers: only series watched recently, limited to the episodes after each viewer's position.
CREATE OR REPLACE FUNCTION public.auto_refresh_targets(_api_source text, _series_providers text[], _recent_hours integer, _margin_seconds integer)
RETURNS TABLE (series_id uuid, numbers integer[]) LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH cfg AS (
    SELECT s.id,
      coalesce(p.refresh_seconds, CASE WHEN s.source = 'apishort' AND s.provider = 'stardusttv' THEN 0 ELSE 3600 END) AS secs,
      coalesce(p.auto_ahead, 5) AS ahead,
      (s.provider = ANY(_series_providers)) AS series_mode,
      coalesce(p.whole_series, false) AS whole,
      (SELECT max(w.watched_at) FROM public.watch_positions w WHERE w.series_id = s.id AND w.watched_at > now() - make_interval(hours => _recent_hours)) AS last_watch
    FROM public.series s
    LEFT JOIN public.provider_refresh_settings p ON p.api_source = s.source AND p.provider = s.provider
    WHERE s.source = _api_source AND coalesce(s.provider, '') <> '' AND coalesce(s.external_id, '') <> ''
  ), due AS (
    SELECT c.id, c.last_watch, e.number,
      coalesce(e.video_expires_at, coalesce(e.video_refreshed_at, e.created_at) + make_interval(secs => c.secs)) AS expires
    FROM cfg c JOIN public.episodes e ON e.series_id = c.id
    WHERE c.secs > 0 AND (c.series_mode OR c.last_watch IS NOT NULL)
      AND (c.series_mode OR c.whole OR EXISTS (
        SELECT 1 FROM public.watch_positions w
        WHERE w.series_id = c.id AND w.watched_at > now() - make_interval(hours => _recent_hours)
          AND e.number > w.episode_number AND e.number <= w.episode_number + c.ahead))
  )
  SELECT d.id, array_agg(d.number ORDER BY d.number)
  FROM due d
  WHERE d.expires <= now() + make_interval(secs => _margin_seconds)
  GROUP BY d.id, d.last_watch
  ORDER BY d.last_watch DESC NULLS LAST, min(d.expires)
  LIMIT 200
$$;
REVOKE ALL ON FUNCTION public.auto_refresh_targets(text, text[], integer, integer) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.auto_refresh_targets(text, text[], integer, integer) TO service_role;

-- Takes the run lock of one API: false when its switch is off or a run started less than _min_seconds ago.
CREATE OR REPLACE FUNCTION public.begin_auto_refresh(_api_source text, _min_seconds integer)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE taken boolean;
BEGIN
  UPDATE public.api_refresh_settings SET auto_started_at = now()
  WHERE api_source = _api_source AND auto_enabled
    AND (auto_started_at IS NULL OR auto_started_at < now() - make_interval(secs => _min_seconds))
  RETURNING true INTO taken;
  RETURN coalesce(taken, false);
END;
$$;
REVOKE ALL ON FUNCTION public.begin_auto_refresh(text, integer) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.begin_auto_refresh(text, integer) TO service_role;

-- One scheduled job per API, present only while that API's switch is on.
CREATE OR REPLACE FUNCTION public.sync_auto_refresh_cron()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE hook record; r record; job text;
BEGIN
  SELECT url, token INTO hook FROM public.cron_hook WHERE id = 1;
  FOR r IN SELECT api_source, auto_enabled FROM public.api_refresh_settings LOOP
    job := 'video-auto-refresh-' || r.api_source;
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = job) THEN PERFORM cron.unschedule(job); END IF;
    IF r.auto_enabled AND hook.url IS NOT NULL THEN
      PERFORM cron.schedule(job,
        CASE r.api_source WHEN 'apishort' THEN '2-59/15 * * * *' ELSE '4-59/15 * * * *' END,
        format('select net.http_post(url:=%L, headers:=%L::jsonb, body:=%L::jsonb) as request_id from pg_catalog.pg_sleep(%s);',
          hook.url,
          jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || hook.token)::text,
          jsonb_build_object('source', r.api_source)::text,
          CASE r.api_source WHEN 'apishort' THEN 4 ELSE 7 END));
    END IF;
  END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION public.sync_auto_refresh_cron() FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_auto_refresh_cron() TO service_role;