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