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