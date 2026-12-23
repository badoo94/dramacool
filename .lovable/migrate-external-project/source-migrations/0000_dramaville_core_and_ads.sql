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