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