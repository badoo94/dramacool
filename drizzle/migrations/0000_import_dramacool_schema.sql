-- ===== 0000_dramaville_core_and_ads.sql
create type public.app_role as enum ('admin','user');
create table public.user_roles (id uuid primary key default gen_random_uuid(), user_id uuid references auth.users(id) on delete cascade not null, role app_role not null, unique(user_id, role));
grant select on public.user_roles to authenticated; grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;
create or replace function public.has_role(_user_id uuid, _role app_role) returns boolean language sql stable security definer set search_path = public as $$ select exists (select 1 from public.user_roles where user_id=_user_id and role=_role) $$;
create policy "own roles" on public.user_roles for select to authenticated using (user_id = (select auth.uid()));

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text, coins integer not null default 0,
  referral_code text not null unique, referred_by uuid,
  vip_afro_until timestamptz, vip_general_until timestamptz,
  created_at timestamptz not null default now());
grant select on public.profiles to authenticated; grant update (display_name) on public.profiles to authenticated; grant all on public.profiles to service_role;
alter table public.profiles enable row level security;
create policy "own profile read" on public.profiles for select to authenticated using (id=(select auth.uid()) or (select public.has_role((select auth.uid()),'admin')));
create policy "own profile update" on public.profiles for update to authenticated using (id=(select auth.uid())) with check (id=(select auth.uid()));

create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path=public as $$
begin
  insert into public.profiles(id, display_name, referral_code)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email,'@',1)), upper(substr(replace(gen_random_uuid()::text,'-',''),1,8)));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

create table public.plans (id text primary key, name text not null, scope text not null check (scope in ('afro','general')), days integer not null check (days>0), price_label text not null default '', is_active boolean not null default true, sort_order integer not null default 0,
  description text not null default '', benefits text not null default '', cta_label text not null default 'S’abonner', payment_url text not null default '' check (payment_url='' or payment_url ~ '^https://[^[:space:]]+$'));
grant select, update on public.plans to authenticated; grant all on public.plans to service_role;
alter table public.plans enable row level security;
create policy "plans read" on public.plans for select to authenticated using (true);
create policy "plans admin update" on public.plans for update to authenticated using ((select public.has_role((select auth.uid()),'admin'))) with check ((select public.has_role((select auth.uid()),'admin')));
insert into public.plans(id,name,scope,days,price_label,is_active,sort_order) values
('afrodrama-semaine','Plan Afro Drama — Semaine','afro',7,'1 500 FCFA',true,1),
('afrodrama-mois','Plan Afro Drama — Mois','afro',30,'5 000 FCFA',true,2),
('general-semaine','Plan Général — Semaine','general',7,'2 500 FCFA',true,3),
('general-mois','Plan Général — Mois','general',30,'8 000 FCFA',true,4);

create table public.referral_settings (id integer primary key default 1 check (id=1), coins_enabled boolean not null default true, coins_per_invite integer not null default 100 check (coins_per_invite>=0), vip_enabled boolean not null default true, vip_threshold integer not null default 5, vip_plan_id text not null default 'general-semaine' references public.plans(id));
create index referral_settings_plan_idx on public.referral_settings(vip_plan_id);
grant select, update on public.referral_settings to authenticated; grant all on public.referral_settings to service_role;
alter table public.referral_settings enable row level security;
create policy "ref settings read" on public.referral_settings for select to authenticated using (true);
create policy "ref settings admin" on public.referral_settings for update to authenticated using ((select public.has_role((select auth.uid()),'admin'))) with check ((select public.has_role((select auth.uid()),'admin')));
insert into public.referral_settings(id) values (1);

create table public.referrals (id uuid primary key default gen_random_uuid(), referrer_id uuid not null, referred_id uuid not null unique, created_at timestamptz not null default now());
create index referrals_referrer_idx on public.referrals(referrer_id);
grant select on public.referrals to authenticated; grant all on public.referrals to service_role;
alter table public.referrals enable row level security;
create policy "own referrals" on public.referrals for select to authenticated using (referrer_id=(select auth.uid()) or (select public.has_role((select auth.uid()),'admin')));

create table public.vip_subscriptions (id uuid primary key default gen_random_uuid(), user_id uuid not null, plan_id text not null references public.plans(id), source text not null default 'payment', starts_at timestamptz not null default now(), ends_at timestamptz not null, created_at timestamptz not null default now());
create index vip_subs_user_idx on public.vip_subscriptions(user_id, created_at desc);
create index vip_subs_plan_idx on public.vip_subscriptions(plan_id);
grant select on public.vip_subscriptions to authenticated; grant all on public.vip_subscriptions to service_role;
alter table public.vip_subscriptions enable row level security;
create policy "own subs" on public.vip_subscriptions for select to authenticated using (user_id=(select auth.uid()) or (select public.has_role((select auth.uid()),'admin')));

create table public.app_settings (id integer primary key default 1 check (id=1), api_visible boolean not null default true, manual_visible boolean not null default true, logo_url text not null default '', episode_cost integer not null default 50 check (episode_cost>0),
  app_name text not null default 'Afro Drama Hub' check (char_length(btrim(app_name)) between 1 and 40));
grant select on public.app_settings to anon, authenticated; grant update on public.app_settings to authenticated; grant all on public.app_settings to service_role;
alter table public.app_settings enable row level security;
create policy settings_read on public.app_settings for select to anon, authenticated using (true);
create policy settings_admin on public.app_settings for update to authenticated using (public.has_role(auth.uid(),'admin')) with check (public.has_role(auth.uid(),'admin'));
insert into public.app_settings(id) values(1);

create table public.series (id uuid primary key default gen_random_uuid(), source text not null check (source in ('apishort','manual')), provider text, external_id text, title text not null, category text not null default 'Afro Drama', synopsis text not null default '', poster_url text not null default '', has_seasons boolean not null default false, episode_count integer not null default 0, is_published boolean not null default true, download_enabled boolean not null default false, created_at timestamptz not null default now(), unique(provider, external_id));
create table public.seasons (id uuid primary key default gen_random_uuid(), series_id uuid not null references public.series(id) on delete cascade, number integer not null, title text not null default '', unique(series_id, number));
create table public.episodes (id uuid primary key default gen_random_uuid(), series_id uuid not null references public.series(id) on delete cascade, season_id uuid references public.seasons(id) on delete cascade, number integer not null, title text not null default '', is_free boolean not null default false, video_url text not null default '', download_enabled boolean not null default false, created_at timestamptz not null default now());
create index seasons_series_idx on public.seasons(series_id); create index episodes_series_idx on public.episodes(series_id, number); create index episodes_season_idx on public.episodes(season_id);
grant select, insert, update, delete on public.series, public.seasons, public.episodes to authenticated;
grant all on public.series, public.seasons, public.episodes to service_role;
alter table public.series enable row level security; alter table public.seasons enable row level security; alter table public.episodes enable row level security;

create table public.episode_unlocks (user_id uuid not null, episode_id uuid not null references public.episodes(id) on delete cascade, primary key(user_id,episode_id), unlocked_at timestamptz not null default now());
create index episode_unlocks_episode_idx on public.episode_unlocks(episode_id);
grant select on public.episode_unlocks to authenticated; grant all on public.episode_unlocks to service_role;
alter table public.episode_unlocks enable row level security;
create policy own_unlocks on public.episode_unlocks for select to authenticated using(user_id=auth.uid());

create or replace function public.series_visible(_series_id uuid) returns boolean language sql stable security definer set search_path=public as $$ select exists(select 1 from public.series s cross join public.app_settings a where s.id=_series_id and s.is_published and case when s.source='manual' then a.manual_visible else a.api_visible end) $$;
create or replace function public.episode_access(_episode_id uuid) returns boolean language sql stable security definer set search_path=public as $$ select auth.uid() is not null and exists(select 1 from public.episodes e join public.series s on s.id=e.series_id left join public.profiles p on p.id=auth.uid() where e.id=_episode_id and public.series_visible(s.id) and (e.is_free or case when s.category ilike '%afro%' then p.vip_afro_until else p.vip_general_until end > now() or exists(select 1 from public.episode_unlocks u where u.user_id=auth.uid() and u.episode_id=e.id))) $$;

create policy "series read" on public.series for select to authenticated using (public.series_visible(id) or public.has_role(auth.uid(),'admin'));
create policy "series ins" on public.series for insert to authenticated with check ((select public.has_role((select auth.uid()),'admin')));
create policy "series upd" on public.series for update to authenticated using ((select public.has_role((select auth.uid()),'admin')));
create policy "series del" on public.series for delete to authenticated using ((select public.has_role((select auth.uid()),'admin')));
create policy "seasons read" on public.seasons for select to authenticated using (public.series_visible(series_id) or public.has_role(auth.uid(),'admin'));
create policy "seasons ins" on public.seasons for insert to authenticated with check ((select public.has_role((select auth.uid()),'admin')));
create policy "seasons upd" on public.seasons for update to authenticated using ((select public.has_role((select auth.uid()),'admin')));
create policy "seasons del" on public.seasons for delete to authenticated using ((select public.has_role((select auth.uid()),'admin')));
create policy "episodes read" on public.episodes for select to authenticated using (public.episode_access(id) or public.has_role(auth.uid(),'admin'));
create policy "episodes ins" on public.episodes for insert to authenticated with check ((select public.has_role((select auth.uid()),'admin')));
create policy "episodes upd" on public.episodes for update to authenticated using ((select public.has_role((select auth.uid()),'admin')));
create policy "episodes del" on public.episodes for delete to authenticated using ((select public.has_role((select auth.uid()),'admin')));

create table public.apishort_health (scope_id text primary key, status text not null check (status in ('ok','quota_exhausted','invalid_key','error')), http_status integer, limit_count integer, used_count integer, remaining_count integer, reset_at timestamptz, observed_at timestamptz not null default now());
grant select on public.apishort_health to authenticated; grant all on public.apishort_health to service_role;
alter table public.apishort_health enable row level security;
create policy "Admins read APIShort health" on public.apishort_health for select to authenticated using (public.has_role(auth.uid(), 'admin') and (scope_id = 'server' or scope_id = 'local:' || auth.uid()::text));

create table public.ads (id uuid primary key default gen_random_uuid(), title text not null default '', media_type text not null check (media_type in ('image','video')), media_url text not null check (media_url ~ '^https://[^[:space:]]+$'), cta_label text not null default 'En savoir plus', cta_type text not null check (cta_type in ('url','whatsapp')), cta_target text not null, is_active boolean not null default true, created_at timestamptz not null default now(),
  check ((cta_type='url' and cta_target ~ '^https://[^[:space:]]+$') or (cta_type='whatsapp' and cta_target ~ '^[0-9]{6,15}$')));
grant select, insert, update, delete on public.ads to authenticated; grant all on public.ads to service_role;
alter table public.ads enable row level security;
create policy "ads read" on public.ads for select to authenticated using (is_active or public.has_role(auth.uid(),'admin'));
create policy "ads ins" on public.ads for insert to authenticated with check (public.has_role(auth.uid(),'admin'));
create policy "ads upd" on public.ads for update to authenticated using (public.has_role(auth.uid(),'admin')) with check (public.has_role(auth.uid(),'admin'));
create policy "ads del" on public.ads for delete to authenticated using (public.has_role(auth.uid(),'admin'));

create table public.ad_views (id uuid primary key default gen_random_uuid(), user_id uuid not null, ad_id uuid not null references public.ads(id) on delete cascade, episode_id uuid not null references public.episodes(id) on delete cascade, started_at timestamptz not null default now(), completed_at timestamptz);
create index ad_views_user_idx on public.ad_views(user_id, started_at desc); create index ad_views_ad_idx on public.ad_views(ad_id); create index ad_views_episode_idx on public.ad_views(episode_id);
grant select on public.ad_views to authenticated; grant all on public.ad_views to service_role;
alter table public.ad_views enable row level security;
create policy "own ad views" on public.ad_views for select to authenticated using (user_id=auth.uid() or public.has_role(auth.uid(),'admin'));

create or replace function public.grant_plan(_plan_id text) returns timestamptz language plpgsql security definer set search_path=public as $$
declare uid uuid := auth.uid(); p public.plans; cur timestamptz; new_end timestamptz;
begin
  if uid is null then raise exception 'not signed in'; end if;
  select * into p from public.plans where id=_plan_id; if not found then raise exception 'unknown plan'; end if;
  if exists (select 1 from public.vip_subscriptions where user_id=uid and plan_id=_plan_id and source='payment' and created_at > now() - interval '10 minutes') then
    select case when p.scope='afro' then vip_afro_until else vip_general_until end into cur from public.profiles where id=uid; return cur; end if;
  select case when p.scope='afro' then vip_afro_until else vip_general_until end into cur from public.profiles where id=uid;
  new_end := greatest(coalesce(cur, now()), now()) + make_interval(days => p.days);
  insert into public.vip_subscriptions(user_id, plan_id, source, ends_at) values (uid, _plan_id, 'payment', new_end);
  if p.scope='afro' then update public.profiles set vip_afro_until=new_end where id=uid; else update public.profiles set vip_general_until=new_end where id=uid; end if;
  return new_end;
end $$;
comment on function public.grant_plan(text) is 'Payment credit requires verified provider confirmation; not callable by visitors or return-page navigation.';

create or replace function public.apply_referral(_code text) returns boolean language plpgsql security definer set search_path=public as $$
declare uid uuid := auth.uid(); me public.profiles; ref public.profiles; s public.referral_settings; cnt int; p public.plans; cur timestamptz; new_end timestamptz;
begin
 if uid is null then return false; end if;
 select * into me from public.profiles where id=uid for update;
 if not found or me.referred_by is not null or me.created_at < now() - interval '1 day' then return false; end if;
 select * into ref from public.profiles where referral_code=upper(trim(_code));
 if not found or ref.id=uid then return false; end if;
 update public.profiles set referred_by=ref.id where id=uid;
 insert into public.referrals(referrer_id,referred_id) values(ref.id,uid) on conflict do nothing;
 select * into s from public.referral_settings where id=1;
 if s.coins_enabled then update public.profiles set coins=coins+s.coins_per_invite where id=ref.id; end if;
 select count(*) into cnt from public.referrals where referrer_id=ref.id;
 if s.vip_enabled and s.vip_threshold>0 and cnt % s.vip_threshold=0 then
  select * into p from public.plans where id=s.vip_plan_id;
  cur:=case when p.scope='afro' then ref.vip_afro_until else ref.vip_general_until end;
  new_end:=greatest(coalesce(cur,now()),now())+make_interval(days=>p.days);
  insert into public.vip_subscriptions(user_id,plan_id,source,ends_at) values(ref.id,p.id,'referral',new_end);
  if p.scope='afro' then update public.profiles set vip_afro_until=new_end where id=ref.id; else update public.profiles set vip_general_until=new_end where id=ref.id; end if;
 end if;
 return true;
end $$;

create or replace function public.claim_first_admin() returns boolean language plpgsql security definer set search_path=public as $$
begin
  if auth.uid() is null or exists (select 1 from public.user_roles where role='admin') then return false; end if;
  insert into public.user_roles(user_id, role) values (auth.uid(),'admin'); return true;
end $$;
create or replace function public.admin_exists() returns boolean language sql stable security definer set search_path=public as $$ select exists(select 1 from public.user_roles where role='admin') $$;

create or replace function public.import_apishort_series(_series jsonb, _episodes jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare result_id uuid;
begin
 if not public.has_role(auth.uid(), 'admin') then raise exception 'Accès réservé aux administrateurs'; end if;
 if jsonb_typeof(_episodes) <> 'array' or jsonb_array_length(_episodes) = 0 then raise exception 'Aucun épisode disponible'; end if;
 if exists (select 1 from jsonb_array_elements(_episodes) ep where coalesce(ep->>'videoUrl','') !~ '^https?://') then raise exception 'Un épisode ne contient pas de vidéo valide'; end if;
 insert into public.series (source, provider, external_id, title, category, synopsis, poster_url, has_seasons, episode_count, is_published)
 values ('apishort', _series->>'provider', _series->>'externalId', _series->>'title', _series->>'category', _series->>'synopsis', _series->>'poster', false, jsonb_array_length(_episodes), true)
 on conflict (provider, external_id) do update set title=excluded.title, category=excluded.category, synopsis=excluded.synopsis, poster_url=excluded.poster_url, has_seasons=false, episode_count=excluded.episode_count, is_published=true
 returning id into result_id;
 create temp table _kept_downloads on commit drop as select number from public.episodes where series_id=result_id and download_enabled;
 delete from public.episodes where series_id = result_id;
 insert into public.episodes (series_id, number, title, video_url, is_free, download_enabled)
 select result_id, ord::integer, coalesce(nullif(ep->>'title',''), 'Épisode ' || ord), ep->>'videoUrl', ord <= 5, exists(select 1 from _kept_downloads k where k.number=ord::integer)
 from jsonb_array_elements(_episodes) with ordinality as x(ep, ord);
 drop table _kept_downloads;
 return result_id;
end;
$$;

create or replace function public.watch_episodes(_series_id uuid) returns table(id uuid, season_id uuid, number integer, title text, is_free boolean, video_url text, download_enabled boolean) language plpgsql stable security definer set search_path=public as $$ begin if auth.uid() is null or not public.series_visible(_series_id) then raise exception 'Série indisponible'; end if; return query select e.id,e.season_id,e.number,e.title,e.is_free,case when public.episode_access(e.id) then e.video_url else '' end,e.download_enabled from public.episodes e left join public.seasons s on s.id=e.season_id where e.series_id=_series_id order by coalesce(s.number,0), e.number,e.id; end $$;

create or replace function public.unlock_episode(_episode_id uuid) returns integer language plpgsql security definer set search_path=public as $$ declare uid uuid:=auth.uid(); cost integer; balance integer; begin if uid is null then raise exception 'Connexion requise'; end if; select coins into balance from public.profiles where id=uid for update; if not exists(select 1 from public.episodes e where e.id=_episode_id and public.series_visible(e.series_id)) then raise exception 'Épisode indisponible'; end if; if public.episode_access(_episode_id) then return balance; end if; select episode_cost into cost from public.app_settings where id=1; update public.profiles set coins=coins-cost where id=uid and coins>=cost returning coins into balance; if balance is null then raise exception 'Points insuffisants'; end if; insert into public.episode_unlocks(user_id,episode_id) values(uid,_episode_id) on conflict do nothing; return balance; end $$;

-- Ad unlock: only for users without access and without enough points; never the same ad twice in a row when several are active.
create or replace function public.start_ad_unlock(_episode_id uuid) returns table(view_id uuid, ad_id uuid, title text, media_type text, media_url text, cta_label text, cta_type text, cta_target text) language plpgsql security definer set search_path=public as $$
declare uid uuid:=auth.uid(); cost integer; balance integer; last_ad uuid; chosen public.ads; vid uuid;
begin
 if uid is null then raise exception 'Connexion requise'; end if;
 if not exists(select 1 from public.episodes e where e.id=_episode_id and public.series_visible(e.series_id)) then raise exception 'Épisode indisponible'; end if;
 if public.episode_access(_episode_id) then return; end if;
 select coins into balance from public.profiles where id=uid; select episode_cost into cost from public.app_settings where id=1;
 if coalesce(balance,0) >= cost then return; end if;
 select v.ad_id into last_ad from public.ad_views v where v.user_id=uid order by v.started_at desc limit 1;
 select a.* into chosen from public.ads a where a.is_active and (last_ad is null or a.id<>last_ad) order by random() limit 1;
 if not found then select a.* into chosen from public.ads a where a.is_active order by random() limit 1; end if;
 if not found then return; end if;
 insert into public.ad_views(user_id,ad_id,episode_id) values(uid,chosen.id,_episode_id) returning id into vid;
 return query select vid, chosen.id, chosen.title, chosen.media_type, chosen.media_url, chosen.cta_label, chosen.cta_type, chosen.cta_target;
end $$;

create or replace function public.complete_ad_unlock(_view_id uuid) returns boolean language plpgsql security definer set search_path=public as $$
declare uid uuid:=auth.uid(); v public.ad_views;
begin
 if uid is null then raise exception 'Connexion requise'; end if;
 select * into v from public.ad_views where id=_view_id and user_id=uid for update;
 if not found then raise exception 'Publicité introuvable'; end if;
 if v.completed_at is null then
  if now() - v.started_at < interval '5 seconds' then raise exception 'Regardez la publicité jusqu’au bout'; end if;
  if now() - v.started_at > interval '30 minutes' then raise exception 'Publicité expirée'; end if;
  update public.ad_views set completed_at=now() where id=_view_id;
 end if;
 insert into public.episode_unlocks(user_id,episode_id) values(uid,v.episode_id) on conflict do nothing;
 return true;
end $$;

create or replace function public.delete_series(_series_id uuid) returns void language plpgsql security definer set search_path=public as $$ begin if not public.has_role(auth.uid(),'admin') then raise exception 'Accès refusé'; end if; delete from public.episodes where series_id=_series_id; delete from public.seasons where series_id=_series_id; delete from public.series where id=_series_id; end $$;

revoke all on function public.grant_plan(text), public.apply_referral(text), public.claim_first_admin(), public.import_apishort_series(jsonb,jsonb), public.watch_episodes(uuid), public.unlock_episode(uuid), public.episode_access(uuid), public.delete_series(uuid), public.start_ad_unlock(uuid), public.complete_ad_unlock(uuid), public.handle_new_user() from public, anon, authenticated;
grant execute on function public.grant_plan(text) to service_role;
grant execute on function public.apply_referral(text), public.claim_first_admin(), public.admin_exists(), public.import_apishort_series(jsonb,jsonb), public.delete_series(uuid), public.start_ad_unlock(uuid), public.complete_ad_unlock(uuid) to authenticated;
grant execute on function public.watch_episodes(uuid), public.unlock_episode(uuid), public.episode_access(uuid) to authenticated, service_role;
grant execute on function public.has_role(uuid, public.app_role), public.series_visible(uuid) to authenticated, anon;

create policy "media admin read" on storage.objects for select to authenticated using (bucket_id='media' and (select public.has_role((select auth.uid()),'admin')));
create policy "media admin insert" on storage.objects for insert to authenticated with check (bucket_id='media' and (select public.has_role((select auth.uid()),'admin')));
create policy "media admin delete" on storage.objects for delete to authenticated using (bucket_id='media' and (select public.has_role((select auth.uid()),'admin')));
-- ===== 0001_ad_display_seconds.sql
alter table public.ads add column display_seconds integer not null default 5 check (display_seconds between 1 and 120);

drop function public.start_ad_unlock(uuid);
create function public.start_ad_unlock(_episode_id uuid) returns table(view_id uuid, ad_id uuid, title text, media_type text, media_url text, cta_label text, cta_type text, cta_target text, display_seconds integer) language plpgsql security definer set search_path=public as $$
declare uid uuid:=auth.uid(); cost integer; balance integer; last_ad uuid; chosen public.ads; vid uuid;
begin
 if uid is null then raise exception 'Connexion requise'; end if;
 if not exists(select 1 from public.episodes e where e.id=_episode_id and public.series_visible(e.series_id)) then raise exception 'Épisode indisponible'; end if;
 if public.episode_access(_episode_id) then return; end if;
 select coins into balance from public.profiles where id=uid; select episode_cost into cost from public.app_settings where id=1;
 if coalesce(balance,0) >= cost then return; end if;
 select v.ad_id into last_ad from public.ad_views v where v.user_id=uid order by v.started_at desc limit 1;
 select a.* into chosen from public.ads a where a.is_active and (last_ad is null or a.id<>last_ad) order by random() limit 1;
 if not found then select a.* into chosen from public.ads a where a.is_active order by random() limit 1; end if;
 if not found then return; end if;
 insert into public.ad_views(user_id,ad_id,episode_id) values(uid,chosen.id,_episode_id) returning id into vid;
 return query select vid, chosen.id, chosen.title, chosen.media_type, chosen.media_url, chosen.cta_label, chosen.cta_type, chosen.cta_target, chosen.display_seconds;
end $$;

create or replace function public.complete_ad_unlock(_view_id uuid) returns boolean language plpgsql security definer set search_path=public as $$
declare uid uuid:=auth.uid(); v public.ad_views; wait integer;
begin
 if uid is null then raise exception 'Connexion requise'; end if;
 select * into v from public.ad_views where id=_view_id and user_id=uid for update;
 if not found then raise exception 'Publicité introuvable'; end if;
 if v.completed_at is null then
  select case when a.media_type='image' then a.display_seconds else 5 end into wait from public.ads a where a.id=v.ad_id;
  if now() - v.started_at < make_interval(secs => coalesce(wait,5)) then raise exception 'Regardez la publicité jusqu’au bout'; end if;
  if now() - v.started_at > interval '30 minutes' then raise exception 'Publicité expirée'; end if;
  update public.ad_views set completed_at=now() where id=_view_id;
 end if;
 insert into public.episode_unlocks(user_id,episode_id) values(uid,v.episode_id) on conflict do nothing;
 return true;
end $$;

revoke all on function public.start_ad_unlock(uuid), public.complete_ad_unlock(uuid) from public, anon, authenticated;
grant execute on function public.start_ad_unlock(uuid), public.complete_ad_unlock(uuid) to authenticated;
-- ===== 0002_player_auto_clean_seconds.sql
alter table public.app_settings add column auto_clean_seconds integer not null default 5 check (auto_clean_seconds between 0 and 120);
-- ===== 0003_episode_social_admin_unlock_plan_activation.sql
ALTER TABLE public.episodes ADD COLUMN base_likes integer NOT NULL DEFAULT 0;

CREATE TABLE public.episode_likes (
  user_id uuid NOT NULL,
  episode_id uuid NOT NULL REFERENCES public.episodes(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, episode_id)
);
CREATE INDEX episode_likes_episode_id_idx ON public.episode_likes (episode_id);
GRANT SELECT ON public.episode_likes TO authenticated;
GRANT ALL ON public.episode_likes TO service_role;
ALTER TABLE public.episode_likes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own likes" ON public.episode_likes FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));

CREATE TABLE public.episode_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  episode_id uuid NOT NULL REFERENCES public.episodes(id) ON DELETE CASCADE,
  user_id uuid,
  author text NOT NULL DEFAULT '',
  body text NOT NULL,
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX episode_comments_episode_idx ON public.episode_comments (episode_id, created_at);
CREATE INDEX episode_comments_user_idx ON public.episode_comments (user_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.episode_comments TO authenticated;
GRANT ALL ON public.episode_comments TO service_role;
ALTER TABLE public.episode_comments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "comments read own or admin" ON public.episode_comments FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR public.has_role((SELECT auth.uid()), 'admin'));
CREATE POLICY "default comments admin insert" ON public.episode_comments FOR INSERT TO authenticated
  WITH CHECK (public.has_role((SELECT auth.uid()), 'admin') AND is_default AND user_id IS NULL);
CREATE POLICY "default comments admin update" ON public.episode_comments FOR UPDATE TO authenticated
  USING (public.has_role((SELECT auth.uid()), 'admin')) WITH CHECK (public.has_role((SELECT auth.uid()), 'admin'));
CREATE POLICY "comments admin delete" ON public.episode_comments FOR DELETE TO authenticated
  USING (public.has_role((SELECT auth.uid()), 'admin'));

CREATE OR REPLACE FUNCTION public.episode_social(_episode_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  select case when auth.uid() is null or not exists(
      select 1 from public.episodes e where e.id=_episode_id and (public.series_visible(e.series_id) or public.has_role(auth.uid(),'admin')))
    then null
    else jsonb_build_object(
      'likes', (select e.base_likes from public.episodes e where e.id=_episode_id) + (select count(*) from public.episode_likes l where l.episode_id=_episode_id),
      'liked', exists(select 1 from public.episode_likes l where l.episode_id=_episode_id and l.user_id=auth.uid()),
      'comments', coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'author',c.author,'body',c.body,'mine',coalesce(c.user_id=auth.uid(),false)) order by c.is_default, c.created_at desc)
        from (select * from public.episode_comments x where x.episode_id=_episode_id order by x.is_default, x.created_at desc limit 200) c),'[]'::jsonb))
  end
$$;

CREATE OR REPLACE FUNCTION public.toggle_episode_like(_episode_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Connexion requise'; end if;
  if not exists(select 1 from public.episodes e where e.id=_episode_id and public.series_visible(e.series_id)) then raise exception 'Épisode indisponible'; end if;
  delete from public.episode_likes where user_id=uid and episode_id=_episode_id;
  if found then return false; end if;
  insert into public.episode_likes(user_id,episode_id) values(uid,_episode_id) on conflict do nothing;
  return true;
end $$;

CREATE OR REPLACE FUNCTION public.add_episode_comment(_episode_id uuid, _body text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
declare uid uuid := auth.uid(); txt text := trim(coalesce(_body,'')); name text; new_id uuid;
begin
  if uid is null then raise exception 'Connexion requise'; end if;
  if length(txt) < 1 or length(txt) > 500 then raise exception 'Le message doit contenir entre 1 et 500 caractères'; end if;
  if not exists(select 1 from public.episodes e where e.id=_episode_id and public.series_visible(e.series_id)) then raise exception 'Épisode indisponible'; end if;
  select coalesce(nullif(trim(display_name),''),'Utilisateur') into name from public.profiles where id=uid;
  insert into public.episode_comments(episode_id,user_id,author,body,is_default) values(_episode_id,uid,coalesce(name,'Utilisateur'),txt,false) returning id into new_id;
  return new_id;
end $$;

CREATE OR REPLACE FUNCTION public.admin_find_users(_q text)
RETURNS TABLE(id uuid, display_name text, email text, referral_code text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
declare q text := trim(coalesce(_q,''));
begin
  if not public.has_role(auth.uid(),'admin') then raise exception 'Accès refusé'; end if;
  if length(q) < 2 then return; end if;
  return query select p.id, p.display_name, u.email::text, p.referral_code
    from public.profiles p join auth.users u on u.id=p.id
    where u.email ilike '%'||q||'%' or p.display_name ilike '%'||q||'%' or p.referral_code ilike q||'%'
    order by u.email limit 20;
end $$;

CREATE OR REPLACE FUNCTION public.admin_unlock_episodes(_user_id uuid, _series_id uuid, _count integer)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
declare n integer;
begin
  if not public.has_role(auth.uid(),'admin') then raise exception 'Accès refusé'; end if;
  if _count is null or _count < 1 or _count > 5000 then raise exception 'Nombre d''épisodes invalide'; end if;
  if not exists(select 1 from public.profiles where id=_user_id) then raise exception 'Utilisateur introuvable'; end if;
  with picked as (
    select e.id from public.episodes e left join public.seasons s on s.id=e.season_id
    where e.series_id=_series_id and not e.is_free
      and not exists(select 1 from public.episode_unlocks u where u.user_id=_user_id and u.episode_id=e.id)
    order by coalesce(s.number,0), e.number, e.id limit _count
  ), ins as (
    insert into public.episode_unlocks(user_id,episode_id) select _user_id, id from picked on conflict do nothing returning 1
  ) select count(*) into n from ins;
  return n;
end $$;

REVOKE EXECUTE ON FUNCTION public.episode_social(uuid), public.toggle_episode_like(uuid), public.add_episode_comment(uuid, text), public.admin_find_users(text), public.admin_unlock_episodes(uuid, uuid, integer) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.episode_social(uuid), public.toggle_episode_like(uuid), public.add_episode_comment(uuid, text), public.admin_find_users(text), public.admin_unlock_episodes(uuid, uuid, integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.grant_plan(text) TO authenticated;
-- ===== 0004_admin_roles_vip_price_google_toggle_social_defaults.sql
ALTER TABLE public.app_settings
  ADD COLUMN vip_price_label text NOT NULL DEFAULT 'À partir de 1 000 CFA par mois',
  ADD COLUMN google_auth_enabled boolean NOT NULL DEFAULT true;

CREATE OR REPLACE FUNCTION public.episode_social(_episode_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  select case when auth.uid() is null or not exists(
      select 1 from public.episodes e where e.id=_episode_id and (public.series_visible(e.series_id) or public.has_role(auth.uid(),'admin')))
    then null
    else jsonb_build_object(
      'base_likes', (select e.base_likes from public.episodes e where e.id=_episode_id),
      'default_comments', (select count(*) from public.episode_comments d where d.episode_id=_episode_id and d.is_default),
      'likes', (select e.base_likes from public.episodes e where e.id=_episode_id) + (select count(*) from public.episode_likes l where l.episode_id=_episode_id),
      'liked', exists(select 1 from public.episode_likes l where l.episode_id=_episode_id and l.user_id=auth.uid()),
      'comments', coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'author',c.author,'body',c.body,'mine',coalesce(c.user_id=auth.uid(),false)) order by c.is_default, c.created_at desc)
        from (select * from public.episode_comments x where x.episode_id=_episode_id order by x.is_default, x.created_at desc limit 200) c),'[]'::jsonb))
  end
$$;

CREATE OR REPLACE FUNCTION public.admin_list_admins()
RETURNS TABLE(id uuid, display_name text, email text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
begin
  if not public.has_role(auth.uid(),'admin') then raise exception 'Accès refusé'; end if;
  return query select u.id, p.display_name, u.email::text
    from public.user_roles r join auth.users u on u.id=r.user_id left join public.profiles p on p.id=u.id
    where r.role='admin' order by u.email;
end $$;

CREATE OR REPLACE FUNCTION public.admin_set_admin(_user_id uuid, _is_admin boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
begin
  if auth.uid() is null or not public.has_role(auth.uid(),'admin') then raise exception 'Accès refusé'; end if;
  if not exists(select 1 from public.profiles p where p.id=_user_id) then raise exception 'Utilisateur introuvable'; end if;
  if _is_admin then
    insert into public.user_roles(user_id, role)
      select _user_id, 'admin'::public.app_role
      where not exists(select 1 from public.user_roles r where r.user_id=_user_id and r.role='admin');
  else
    if _user_id = auth.uid() then raise exception 'Vous ne pouvez pas retirer votre propre rôle administrateur'; end if;
    delete from public.user_roles r where r.user_id=_user_id and r.role='admin';
  end if;
  return _is_admin;
end $$;

REVOKE EXECUTE ON FUNCTION public.admin_list_admins(), public.admin_set_admin(uuid, boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_admins(), public.admin_set_admin(uuid, boolean) TO authenticated, service_role;
-- ===== 0005_series_unlock_limits.sql
alter table public.series add column points_unlock_limit integer check (points_unlock_limit is null or points_unlock_limit >= 0),
  add column ad_unlock_limit integer check (ad_unlock_limit is null or ad_unlock_limit >= 0);
alter table public.episode_unlocks add column method text not null default 'admin' check (method in ('points','ad','admin'));
create index episode_unlocks_user_method_idx on public.episode_unlocks(user_id, method);

create or replace function public.series_unlock_status(_series_id uuid) returns jsonb language sql stable security definer set search_path=public as $$
  select jsonb_build_object(
    'points_limit', coalesce(s.points_unlock_limit,5),
    'ad_limit', coalesce(s.ad_unlock_limit,5),
    'points_used', (select count(*) from public.episode_unlocks u join public.episodes e on e.id=u.episode_id where u.user_id=auth.uid() and e.series_id=s.id and u.method='points'),
    'ad_used', (select count(*) from public.episode_unlocks u join public.episodes e on e.id=u.episode_id where u.user_id=auth.uid() and e.series_id=s.id and u.method='ad'))
  from public.series s where s.id=_series_id and auth.uid() is not null
$$;

create or replace function public.unlock_method_available(_episode_id uuid, _method text) returns boolean language sql stable security definer set search_path=public as $$
  select coalesce((select case when _method='points' then (st->>'points_used')::int < (st->>'points_limit')::int else (st->>'ad_used')::int < (st->>'ad_limit')::int end
    from (select public.series_unlock_status(e.series_id) st from public.episodes e where e.id=_episode_id) x), false)
$$;

create or replace function public.unlock_episode(_episode_id uuid) returns integer language plpgsql security definer set search_path=public as $$ declare uid uuid:=auth.uid(); cost integer; balance integer; sid uuid; begin if uid is null then raise exception 'Connexion requise'; end if; select coins into balance from public.profiles where id=uid for update; select e.series_id into sid from public.episodes e where e.id=_episode_id and public.series_visible(e.series_id); if sid is null then raise exception 'Épisode indisponible'; end if; if public.episode_access(_episode_id) then return balance; end if; if not public.unlock_method_available(_episode_id,'points') then raise exception 'Limite de déblocage par points atteinte pour cette série'; end if; select episode_cost into cost from public.app_settings where id=1; update public.profiles set coins=coins-cost where id=uid and coins>=cost returning coins into balance; if balance is null then raise exception 'Points insuffisants'; end if; insert into public.episode_unlocks(user_id,episode_id,method) values(uid,_episode_id,'points') on conflict do nothing; return balance; end $$;

drop function public.start_ad_unlock(uuid);
create function public.start_ad_unlock(_episode_id uuid) returns table(view_id uuid, ad_id uuid, title text, media_type text, media_url text, cta_label text, cta_type text, cta_target text, display_seconds integer) language plpgsql security definer set search_path=public as $$
declare uid uuid:=auth.uid(); cost integer; balance integer; last_ad uuid; chosen public.ads; vid uuid;
begin
 if uid is null then raise exception 'Connexion requise'; end if;
 if not exists(select 1 from public.episodes e where e.id=_episode_id and public.series_visible(e.series_id)) then raise exception 'Épisode indisponible'; end if;
 if public.episode_access(_episode_id) then return; end if;
 if not public.unlock_method_available(_episode_id,'ad') then return; end if;
 select coins into balance from public.profiles where id=uid; select episode_cost into cost from public.app_settings where id=1;
 if coalesce(balance,0) >= cost and public.unlock_method_available(_episode_id,'points') then return; end if;
 select v.ad_id into last_ad from public.ad_views v where v.user_id=uid order by v.started_at desc limit 1;
 select a.* into chosen from public.ads a where a.is_active and (last_ad is null or a.id<>last_ad) order by random() limit 1;
 if not found then select a.* into chosen from public.ads a where a.is_active order by random() limit 1; end if;
 if not found then return; end if;
 insert into public.ad_views(user_id,ad_id,episode_id) values(uid,chosen.id,_episode_id) returning id into vid;
 return query select vid, chosen.id, chosen.title, chosen.media_type, chosen.media_url, chosen.cta_label, chosen.cta_type, chosen.cta_target, chosen.display_seconds;
end $$;

create or replace function public.complete_ad_unlock(_view_id uuid) returns boolean language plpgsql security definer set search_path=public as $$
declare uid uuid:=auth.uid(); v public.ad_views; wait integer;
begin
 if uid is null then raise exception 'Connexion requise'; end if;
 select * into v from public.ad_views where id=_view_id and user_id=uid for update;
 if not found then raise exception 'Publicité introuvable'; end if;
 if exists(select 1 from public.episode_unlocks where user_id=uid and episode_id=v.episode_id) then return true; end if;
 perform pg_advisory_xact_lock(hashtext(uid::text));
 if not public.unlock_method_available(v.episode_id,'ad') then raise exception 'Limite de déblocage par publicité atteinte pour cette série'; end if;
 if v.completed_at is null then
  select case when a.media_type='image' then a.display_seconds else 5 end into wait from public.ads a where a.id=v.ad_id;
  if now() - v.started_at < make_interval(secs => coalesce(wait,5)) then raise exception 'Regardez la publicité jusqu’au bout'; end if;
  if now() - v.started_at > interval '30 minutes' then raise exception 'Publicité expirée'; end if;
  update public.ad_views set completed_at=now() where id=_view_id;
 end if;
 insert into public.episode_unlocks(user_id,episode_id,method) values(uid,v.episode_id,'ad') on conflict do nothing;
 return true;
end $$;

revoke all on function public.series_unlock_status(uuid), public.unlock_method_available(uuid,text), public.start_ad_unlock(uuid), public.complete_ad_unlock(uuid), public.unlock_episode(uuid) from public, anon, authenticated;
grant execute on function public.series_unlock_status(uuid), public.start_ad_unlock(uuid), public.complete_ad_unlock(uuid) to authenticated;
grant execute on function public.unlock_episode(uuid) to authenticated, service_role;

-- ===== 0006_apply_imported_schema.sql
select 1;
-- ===== 0007_add_ad_clean_screen_seconds.sql
alter table public.ads add column clean_seconds integer not null default 0 check (clean_seconds between 0 and 120);

drop function public.start_ad_unlock(uuid);
create function public.start_ad_unlock(_episode_id uuid) returns table(view_id uuid, ad_id uuid, title text, media_type text, media_url text, cta_label text, cta_type text, cta_target text, display_seconds integer, clean_seconds integer) language plpgsql security definer set search_path=public as $$
declare uid uuid:=auth.uid(); cost integer; balance integer; last_ad uuid; chosen public.ads; vid uuid;
begin
 if uid is null then raise exception 'Connexion requise'; end if;
 if not exists(select 1 from public.episodes e where e.id=_episode_id and public.series_visible(e.series_id)) then raise exception 'Épisode indisponible'; end if;
 if public.episode_access(_episode_id) then return; end if;
 if not public.unlock_method_available(_episode_id,'ad') then return; end if;
 select coins into balance from public.profiles where id=uid; select episode_cost into cost from public.app_settings where id=1;
 if coalesce(balance,0) >= cost and public.unlock_method_available(_episode_id,'points') then return; end if;
 select v.ad_id into last_ad from public.ad_views v where v.user_id=uid order by v.started_at desc limit 1;
 select a.* into chosen from public.ads a where a.is_active and (last_ad is null or a.id<>last_ad) order by random() limit 1;
 if not found then select a.* into chosen from public.ads a where a.is_active order by random() limit 1; end if;
 if not found then return; end if;
 insert into public.ad_views(user_id,ad_id,episode_id) values(uid,chosen.id,_episode_id) returning id into vid;
 return query select vid, chosen.id, chosen.title, chosen.media_type, chosen.media_url, chosen.cta_label, chosen.cta_type, chosen.cta_target, chosen.display_seconds, chosen.clean_seconds;
end $$;

revoke all on function public.start_ad_unlock(uuid) from public, anon, authenticated;
grant execute on function public.start_ad_unlock(uuid) to authenticated;
-- ===== 0008_create_meta_settings.sql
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
-- ===== 0009_create_funnel_tracking.sql
create table public.funnel_visits (
  id uuid primary key default gen_random_uuid(),
  visitor_id text not null,
  path text not null default '/',
  source text not null default '',
  ref_code text,
  referrer_id uuid,
  user_id uuid,
  signed_up_at timestamptz,
  premium_at timestamptz,
  premium_plan_id text,
  created_at timestamptz not null default now()
);
create index funnel_visits_created_idx on public.funnel_visits(created_at desc);
create index funnel_visits_referrer_idx on public.funnel_visits(referrer_id, created_at desc);
create index funnel_visits_visitor_idx on public.funnel_visits(visitor_id);
create index funnel_visits_user_idx on public.funnel_visits(user_id);
grant select on public.funnel_visits to authenticated;
grant all on public.funnel_visits to service_role;
alter table public.funnel_visits enable row level security;
create policy "funnel admin read" on public.funnel_visits for select to authenticated using (public.has_role(auth.uid(),'admin'));

create table public.funnel_day_archives (
  scope text not null,
  day date not null,
  archived_at timestamptz not null default now(),
  primary key (scope, day)
);
grant select on public.funnel_day_archives to authenticated;
grant all on public.funnel_day_archives to service_role;
alter table public.funnel_day_archives enable row level security;
create policy "funnel archives admin read" on public.funnel_day_archives for select to authenticated using (public.has_role(auth.uid(),'admin'));

create or replace function public.record_visit(_visitor text, _path text, _source text, _ref text)
returns void language plpgsql security definer set search_path = public as $$
declare rid uuid;
begin
  if _visitor is null or length(_visitor) < 8 or length(_visitor) > 64 then return; end if;
  if _ref is not null and _ref ~ '^[A-Za-z0-9]{4,16}$' then
    select id into rid from public.profiles where referral_code = _ref;
  else _ref := null; end if;
  insert into public.funnel_visits(visitor_id, path, source, ref_code, referrer_id, user_id)
  values (_visitor, left(coalesce(_path,'/'),500), left(coalesce(_source,''),300), _ref, rid, auth.uid());
end $$;
revoke execute on function public.record_visit(text,text,text,text) from public;
grant execute on function public.record_visit(text,text,text,text) to anon, authenticated;

create or replace function public.link_visitor(_visitor text)
returns void language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); joined timestamptz;
begin
  if uid is null then return; end if;
  select created_at into joined from public.profiles where id = uid;
  update public.funnel_visits v set user_id = uid,
    signed_up_at = case when joined is not null and joined >= v.created_at - interval '5 minutes' then joined else null end
  where v.visitor_id = _visitor and v.user_id is null and v.created_at > now() - interval '30 days';
end $$;
revoke execute on function public.link_visitor(text) from public, anon;
grant execute on function public.link_visitor(text) to authenticated;

create or replace function public.funnel_mark_premium()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.source = 'payment' then
    update public.funnel_visits set premium_at = new.created_at, premium_plan_id = new.plan_id
    where user_id = new.user_id and premium_at is null and created_at > now() - interval '30 days';
  end if;
  return new;
end $$;
create trigger funnel_mark_premium after insert on public.vip_subscriptions for each row execute function public.funnel_mark_premium();

create or replace function public.funnel_scope_ok(_scope text) returns uuid
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_role(auth.uid(),'admin') then raise exception 'forbidden'; end if;
  if _scope = 'site' then return null; end if;
  if _scope = 'ref' then return auth.uid(); end if;
  raise exception 'bad scope';
end $$;

create or replace function public.funnel_summary(_scope text, _day date default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare rid uuid := public.funnel_scope_ok(_scope); r jsonb;
begin
  select jsonb_build_object(
    'visits', count(*),
    'signups', count(distinct user_id) filter (where signed_up_at is not null),
    'premium', count(distinct user_id) filter (where premium_at is not null))
  into r from public.funnel_visits
  where (_scope = 'site' or referrer_id = rid)
    and (_day is null or (created_at at time zone 'Africa/Porto-Novo')::date = _day);
  return r;
end $$;

create or replace function public.funnel_days(_scope text)
returns table(day date, visits bigint, signups bigint, premium bigint, archived boolean)
language plpgsql stable security definer set search_path = public as $$
declare rid uuid := public.funnel_scope_ok(_scope); sk text := case when _scope='site' then 'site' else 'ref:'||auth.uid() end;
begin
  return query select d.day, d.visits, d.signups, d.premium,
    exists(select 1 from public.funnel_day_archives a where a.scope = sk and a.day = d.day)
  from (select (v.created_at at time zone 'Africa/Porto-Novo')::date as day, count(*) as visits,
      count(distinct v.user_id) filter (where v.signed_up_at is not null) as signups,
      count(distinct v.user_id) filter (where v.premium_at is not null) as premium
    from public.funnel_visits v where (_scope = 'site' or v.referrer_id = rid)
    group by 1) d order by d.day desc limit 366;
end $$;

create or replace function public.funnel_list(_scope text, _day date default null, _offset int default 0)
returns table(id uuid, created_at timestamptz, path text, source text, ref_code text, visitor_id text,
  user_label text, signed_up_at timestamptz, premium_at timestamptz, plan_name text, price_label text)
language plpgsql stable security definer set search_path = public, auth as $$
declare rid uuid := public.funnel_scope_ok(_scope);
begin
  return query select v.id, v.created_at, v.path, v.source, v.ref_code, v.visitor_id,
    coalesce(nullif(p.display_name,''), u.email::text), v.signed_up_at, v.premium_at, pl.name, pl.price_label
  from public.funnel_visits v
  left join public.profiles p on p.id = v.user_id
  left join auth.users u on u.id = v.user_id
  left join public.plans pl on pl.id = v.premium_plan_id
  where (_scope = 'site' or v.referrer_id = rid)
    and (_day is null or (v.created_at at time zone 'Africa/Porto-Novo')::date = _day)
  order by v.created_at desc offset greatest(_offset,0) limit 50;
end $$;

create or replace function public.funnel_set_archived(_scope text, _day date, _archived boolean)
returns void language plpgsql security definer set search_path = public as $$
declare rid uuid := public.funnel_scope_ok(_scope); sk text := case when _scope='site' then 'site' else 'ref:'||auth.uid() end;
begin
  if _archived then insert into public.funnel_day_archives(scope, day) values (sk, _day) on conflict do nothing;
  else delete from public.funnel_day_archives where scope = sk and day = _day; end if;
end $$;

revoke execute on function public.funnel_scope_ok(text) from public, anon;
revoke execute on function public.funnel_summary(text,date) from public, anon;
revoke execute on function public.funnel_days(text) from public, anon;
revoke execute on function public.funnel_list(text,date,int) from public, anon;
revoke execute on function public.funnel_set_archived(text,date,boolean) from public, anon;
grant execute on function public.funnel_scope_ok(text) to authenticated;
grant execute on function public.funnel_summary(text,date) to authenticated;
grant execute on function public.funnel_days(text) to authenticated;
grant execute on function public.funnel_list(text,date,int) to authenticated;
grant execute on function public.funnel_set_archived(text,date,boolean) to authenticated;
-- ===== 0010_episode_comments_toggle.sql
ALTER TABLE public.episodes ADD COLUMN comments_enabled boolean NOT NULL DEFAULT true;

CREATE OR REPLACE FUNCTION public.episode_social(_episode_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  select case when auth.uid() is null or not exists(
      select 1 from public.episodes e where e.id=_episode_id and (public.series_visible(e.series_id) or public.has_role(auth.uid(),'admin')))
    then null
    else jsonb_build_object(
      'base_likes', (select e.base_likes from public.episodes e where e.id=_episode_id),
      'default_comments', (select count(*) from public.episode_comments d where d.episode_id=_episode_id and d.is_default),
      'comments_enabled', (select e.comments_enabled from public.episodes e where e.id=_episode_id),
      'likes', (select e.base_likes from public.episodes e where e.id=_episode_id) + (select count(*) from public.episode_likes l where l.episode_id=_episode_id),
      'liked', exists(select 1 from public.episode_likes l where l.episode_id=_episode_id and l.user_id=auth.uid()),
      'comments', case when (select e.comments_enabled from public.episodes e where e.id=_episode_id) then coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'author',c.author,'body',c.body,'mine',coalesce(c.user_id=auth.uid(),false)) order by c.is_default, c.created_at desc)
        from (select * from public.episode_comments x where x.episode_id=_episode_id order by x.is_default, x.created_at desc limit 200) c),'[]'::jsonb) else '[]'::jsonb end)
  end
$$;

CREATE OR REPLACE FUNCTION public.add_episode_comment(_episode_id uuid, _body text)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare uid uuid := auth.uid(); txt text := trim(coalesce(_body,'')); name text; new_id uuid;
begin
  if uid is null then raise exception 'Connexion requise'; end if;
  if length(txt) < 1 or length(txt) > 500 then raise exception 'Le message doit contenir entre 1 et 500 caractères'; end if;
  if not exists(select 1 from public.episodes e where e.id=_episode_id and public.series_visible(e.series_id)) then raise exception 'Épisode indisponible'; end if;
  if not exists(select 1 from public.episodes e where e.id=_episode_id and e.comments_enabled) then raise exception 'Commentaires désactivés pour cet épisode'; end if;
  select coalesce(nullif(trim(display_name),''),'Utilisateur') into name from public.profiles where id=uid;
  insert into public.episode_comments(episode_id,user_id,author,body,is_default) values(_episode_id,uid,coalesce(name,'Utilisateur'),txt,false) returning id into new_id;
  return new_id;
end $function$;
-- ===== 0011_migration.sql
alter table public.series add column if not exists language text check (language is null or char_length(language) <= 40);
-- ===== 0012_create_dramaapi_video_refresh.sql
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
-- ===== 0013_configure_video_refresh_delays.sql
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
-- ===== 0014_separate_api_series_sources.sql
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
-- ===== 0015_paginate_video_renewal_queue.sql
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
-- ===== 0016_preserve_episode_identity_on_api_import.sql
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
