-- Oxford 3000 home-page visitor statistics. No learning or feedback tables are changed.
begin;
create schema oxford_analytics_private;
revoke all on schema oxford_analytics_private from public, anon, authenticated;
grant usage on schema oxford_analytics_private to anon, authenticated;

-- Irreversible hash of a random per-browser UUID, not an account or IP address.
-- Only the last counted time is retained; no per-page event history.
create table oxford_analytics_private.browsers (
  browser_hash bytea primary key,
  last_counted_at timestamptz not null,
  check (octet_length(browser_hash)=32)
);
create table oxford_analytics_private.daily (
  day date primary key,
  views bigint not null default 0 check (views >= 0),
  unique_browsers bigint not null default 0 check (unique_browsers >= 0 and unique_browsers <= views),
  new_browsers bigint not null default 0 check (new_browsers >= 0 and new_browsers <= unique_browsers)
);
create table oxford_analytics_private.config (
  singleton boolean primary key default true check (singleton),
  started_on date not null,
  minute_start timestamptz,
  minute_views integer not null default 0 check (minute_views between 0 and 300)
);
insert into oxford_analytics_private.config (started_on)
values ((pg_catalog.timezone('America/Los_Angeles',pg_catalog.now()))::date);
alter table oxford_analytics_private.browsers enable row level security;
alter table oxford_analytics_private.daily enable row level security;
alter table oxford_analytics_private.config enable row level security;
revoke all on all tables in schema oxford_analytics_private from public, anon, authenticated;

-- Only public summary numbers, never individual browser identifiers or visit logs.
create function oxford_analytics_private.summary() returns jsonb
language sql stable security definer set search_path = ''
as $summary$
  select pg_catalog.jsonb_build_object(
    'started_on',(select started_on from oxford_analytics_private.config where singleton),
    'total_views',coalesce(sum(views),0),
    'today_views',coalesce(sum(views) filter (where day=pg_catalog.timezone('America/Los_Angeles',pg_catalog.now())::date),0),
    'total_unique',coalesce(sum(new_browsers),0),
    'today_unique',coalesce(sum(unique_browsers) filter (where day=pg_catalog.timezone('America/Los_Angeles',pg_catalog.now())::date),0)
  )
  from oxford_analytics_private.daily;
$summary$;

-- Count at most once per browser in a rolling ten-minute window.
-- All writes serialized on the feature's own singleton row; rate caps prevent
-- unlimited new UUID insertions. Other application tables are untouched.
create function oxford_analytics_private.record_visit(p_browser_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $record$
declare
  v_hash bytea;
  v_now timestamptz;
  v_day date;
  v_minute timestamptz;
  v_last timestamptz;
  v_is_new boolean;
  v_new_today boolean;
  v_guard oxford_analytics_private.config%rowtype;
begin
  if p_browser_id is null or p_browser_id::text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
    return oxford_analytics_private.summary();
  end if;
  v_hash := pg_catalog.sha256(pg_catalog.convert_to(p_browser_id::text,'UTF8'));
  -- Fast read for ordinary repeat loads; then recheck within the lock before any write.
  select last_counted_at into v_last from oxford_analytics_private.browsers where browser_hash=v_hash;
  if v_last is not null and pg_catalog.clock_timestamp()-v_last < interval '10 minutes' then
    return oxford_analytics_private.summary();
  end if;
  select * into v_guard from oxford_analytics_private.config where singleton for update;
  v_now := pg_catalog.clock_timestamp();
  v_day := pg_catalog.timezone('America/Los_Angeles',v_now)::date;
  v_minute := pg_catalog.date_trunc('minute',v_now);
  select last_counted_at into v_last from oxford_analytics_private.browsers where browser_hash=v_hash;
  if v_last is not null and v_now-v_last < interval '10 minutes' then
    return oxford_analytics_private.summary();
  end if;
  if (v_guard.minute_start=v_minute and v_guard.minute_views>=300)
     or coalesce((select views from oxford_analytics_private.daily where day=v_day),0)>=20000 then
    return oxford_analytics_private.summary();
  end if;
  v_is_new := v_last is null;
  v_new_today := v_is_new or pg_catalog.timezone('America/Los_Angeles',v_last)::date <> v_day;
  insert into oxford_analytics_private.browsers(browser_hash,last_counted_at)
    values(v_hash,v_now)
    on conflict(browser_hash) do update set last_counted_at=excluded.last_counted_at;
  insert into oxford_analytics_private.daily(day,views,unique_browsers,new_browsers)
    values(v_day,1,case when v_new_today then 1 else 0 end,case when v_is_new then 1 else 0 end)
    on conflict(day) do update set
      views=oxford_analytics_private.daily.views+1,
      unique_browsers=oxford_analytics_private.daily.unique_browsers+excluded.unique_browsers,
      new_browsers=oxford_analytics_private.daily.new_browsers+excluded.new_browsers;
  update oxford_analytics_private.config
     set minute_start=v_minute,
         minute_views=case when minute_start=v_minute then minute_views+1 else 1 end
     where singleton;
  return oxford_analytics_private.summary();
end;
$record$;

-- Private schema functions are intentionally callable only through narrow public invoker wrappers.
revoke all on function oxford_analytics_private.summary() from public, anon, authenticated;
revoke all on function oxford_analytics_private.record_visit(uuid) from public, anon, authenticated;
grant execute on function oxford_analytics_private.summary() to anon, authenticated;
grant execute on function oxford_analytics_private.record_visit(uuid) to anon, authenticated;

create function public.oxford_visit_summary() returns jsonb
language sql stable security invoker set search_path = ''
as $wrapper$ select oxford_analytics_private.summary(); $wrapper$;
create function public.oxford_record_visit(p_browser_id uuid) returns jsonb
language sql volatile security invoker set search_path = ''
as $wrapper$ select oxford_analytics_private.record_visit(p_browser_id); $wrapper$;
revoke all on function public.oxford_visit_summary() from public, anon, authenticated;
revoke all on function public.oxford_record_visit(uuid) from public, anon, authenticated;
grant execute on function public.oxford_visit_summary() to anon, authenticated;
grant execute on function public.oxford_record_visit(uuid) to anon, authenticated;
notify pgrst, 'reload schema';
commit;
