-- Live refresh: refresh a RentCast area when someone searches it and our copy is old,
-- without going over the monthly request limit, and without two people refreshing
-- the same area at the same moment.

-- ---------------------------------------------------------------------
-- 1. Monthly API request counter.
-- ---------------------------------------------------------------------
create table public.api_usage (
  provider  text    not null,              -- 'rentcast'
  month     date    not null,              -- first day of the month (UTC)
  requests  integer not null default 0 check (requests >= 0),
  primary key (provider, month)
);
alter table public.api_usage enable row level security; -- no policies: server only
grant all on public.api_usage to service_role;

-- We already used 1 RentCast request this month (the NYC download).
insert into public.api_usage (provider, month, requests)
values ('rentcast', date_trunc('month', now() at time zone 'utc')::date, 1)
on conflict do nothing;

-- Atomically take one request from the budget. Returns false when the limit is reached.
-- "Check then add" as two separate steps would let two refreshes both see 49 and both
-- spend, ending at 51. Doing it in ONE statement makes it impossible to overshoot.
create function public.claim_api_request(p_provider text, p_monthly_limit integer)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  v_month date := date_trunc('month', now() at time zone 'utc')::date;
  v_count integer;
begin
  insert into public.api_usage as u (provider, month, requests)
  values (p_provider, v_month, 1)
  on conflict (provider, month) do update
    set requests = u.requests + 1
    where u.requests < p_monthly_limit   -- at the limit: update nothing, return nothing
  returning u.requests into v_count;
  return v_count is not null;
end;
$$;

-- ---------------------------------------------------------------------
-- 2. Area freshness.
-- ---------------------------------------------------------------------
alter table public.rentcast_areas add column refresh_started_at timestamptz;

-- 'fresh' = an area fetched in the last p_ttl_hours covers this whole search circle
-- 'busy'  = someone started refreshing a covering area less than 2 minutes ago
-- 'stale' = needs a refresh
-- 250 m of slack: the same search, rounded slightly differently, should still count.
create function public.area_status(p_lat double precision, p_lng double precision,
                                   p_radius_m integer, p_ttl_hours integer)
returns text
language sql
stable
set search_path = ''
as $$
  with s as (
    select extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326)::extensions.geography as g
  ),
  covering as (
    select a.*
    from public.rentcast_areas a, s
    where extensions.st_distance(
            extensions.st_setsrid(extensions.st_makepoint(a.center_lng::float8, a.center_lat::float8), 4326)::extensions.geography,
            s.g
          ) + p_radius_m <= a.radius_m + 250
  )
  select case
    when exists (select 1 from covering where last_fetched_at > now() - make_interval(hours => p_ttl_hours)) then 'fresh'
    when exists (select 1 from covering where refresh_started_at > now() - interval '2 minutes') then 'busy'
    else 'stale'
  end;
$$;

-- Check AND claim in one step, so two searches at the same moment can't both refresh.
-- pg_advisory_xact_lock = a lock with a name: the second caller waits until the first
-- one's transaction ends, then sees 'busy'.
create function public.begin_area_refresh(p_lat double precision, p_lng double precision,
                                          p_radius_m integer, p_ttl_hours integer)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_status text;
begin
  perform pg_advisory_xact_lock(hashtext('rentcast_area_refresh'));
  v_status := public.area_status(p_lat, p_lng, p_radius_m, p_ttl_hours);
  if v_status <> 'stale' then
    return v_status;
  end if;

  insert into public.rentcast_areas (center_lat, center_lng, radius_m, last_fetched_at, refresh_started_at)
  values (round(p_lat::numeric, 3), round(p_lng::numeric, 3), p_radius_m, 'epoch', now())
  on conflict (center_lat, center_lng, radius_m) do update set refresh_started_at = now();
  return 'claimed';
end;
$$;

-- ---------------------------------------------------------------------
-- 3. Safety net for dense areas.
-- When an area has more listings than we download, we can't tell "rented" from
-- "on a page we didn't fetch". Anything RentCast hasn't reconfirmed in p_days is hidden.
-- If it shows up in a later refresh, the upsert sets it back to active.
-- ---------------------------------------------------------------------
create function public.expire_unconfirmed_listings(p_days integer)
returns integer
language sql
set search_path = ''
as $$
  with expired as (
    update public.listings
    set status = 'removed'
    where source = 'rentcast'
      and status = 'active'
      and last_synced_at < now() - make_interval(days => p_days)
    returning 1
  )
  select count(*)::integer from expired;
$$;

-- Functions are executable by everyone by default. These are server-only.
revoke execute on function public.claim_api_request, public.area_status,
  public.begin_area_refresh, public.expire_unconfirmed_listings
  from public, anon, authenticated;
grant execute on function public.claim_api_request, public.area_status,
  public.begin_area_refresh, public.expire_unconfirmed_listings
  to service_role;

notify pgrst, 'reload schema';
