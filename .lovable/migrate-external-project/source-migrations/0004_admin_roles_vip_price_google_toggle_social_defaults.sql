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