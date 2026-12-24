DROP FUNCTION IF EXISTS public.sync_auto_refresh_cron();
COMMENT ON TABLE public.cron_hook IS 'DEPRECATED: unused, the scheduled job is managed by the platform';