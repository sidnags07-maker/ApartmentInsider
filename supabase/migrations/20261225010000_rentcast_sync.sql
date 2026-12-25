-- =====================================================================
-- RentCast sync support
-- =====================================================================

-- 1. Extra listing fields RentCast gives us.
alter table public.listings
  add column property_type    text,           -- Apartment, Condo, Single Family, Townhouse
  add column square_feet      integer check (square_feet > 0),
  add column listed_date      date,
  add column contact_website  text,
  add column price_history    jsonb;          -- [{ "date": "2026-01-08", "price": 8264 }, ...]


-- 2. Which areas we've fetched from RentCast, and when.
--    Lets the app decide "fresh enough, use the database" vs "stale, fetch again" (TTL).
create table public.rentcast_areas (
  center_lat       numeric(6,3) not null,
  center_lng       numeric(7,3) not null,
  radius_m         integer not null check (radius_m > 0),
  last_fetched_at  timestamptz not null default now(),
  listing_count    integer not null default 0,
  complete         boolean not null default false,  -- false = hit the page limit, more listings exist
  primary key (center_lat, center_lng, radius_m)
);

-- Internal bookkeeping: RLS on with no policies = only the server (secret key) can touch it.
alter table public.rentcast_areas enable row level security;


-- 3. After a sync, mark RentCast listings in that area that we did NOT see this time
--    as removed (they were probably rented or taken down).
create function public.mark_stale_rentcast_listings(
  p_lat double precision,
  p_lng double precision,
  p_radius_m integer,
  p_synced_before timestamptz
)
returns integer
language sql
set search_path = ''
as $$
  with updated as (
    update public.listings
    set status = 'removed'
    where source = 'rentcast'
      and status = 'active'
      and last_synced_at < p_synced_before
      and extensions.st_dwithin(
            location,
            extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326)::extensions.geography,
            p_radius_m
          )
    returning 1
  )
  select count(*)::integer from updated;
$$;

-- Only the server may run it.
revoke execute on function public.mark_stale_rentcast_listings from public, anon, authenticated;
grant execute on function public.mark_stale_rentcast_listings to service_role;
