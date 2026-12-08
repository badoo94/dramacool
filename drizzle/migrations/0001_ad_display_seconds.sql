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