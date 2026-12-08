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