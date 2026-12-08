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
