CREATE TABLE public.meta_settings (
  id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  ad_account_name text NOT NULL DEFAULT '',
  pixel_id text NOT NULL DEFAULT '',
  access_token text NOT NULL DEFAULT '',
  event_name text NOT NULL DEFAULT 'Purchase',
  test_mode boolean NOT NULL DEFAULT false,
  test_code text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.meta_settings TO service_role;
ALTER TABLE public.meta_settings ENABLE ROW LEVEL SECURITY;