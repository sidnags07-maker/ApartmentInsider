-- =====================================================================
-- search_listings: listings near a point, with filters, closest first.
-- Called from the app as supabase.rpc("search_listings", {...}).
--
-- SECURITY INVOKER (the default): runs with the CALLER's permissions,
-- so Row Level Security still applies (the public only sees active listings).
-- =====================================================================
create function public.search_listings(
  p_lat        double precision,
  p_lng        double precision,
  p_radius_m   integer,
  p_max_price  integer default null,   -- null = no budget limit
  p_min_beds   numeric default null,   -- null = any; 0 = studio or bigger
  p_limit      integer default 500
)
returns table (
  id               uuid,
  source           text,
  address          text,
  price_monthly    integer,
  bedrooms         numeric,
  bathrooms        numeric,
  property_type    text,
  square_feet      integer,
  contact_name     text,
  contact_phone    text,
  contact_email    text,
  contact_website  text,
  price_history    jsonb,
  lat              double precision,
  lng              double precision,
  distance_m       double precision
)
language sql
stable
set search_path = ''
as $$
  with office as (
    select extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326)::extensions.geography as g
  )
  select
    l.id, l.source, l.address, l.price_monthly, l.bedrooms, l.bathrooms,
    l.property_type, l.square_feet, l.contact_name, l.contact_phone,
    l.contact_email, l.contact_website, l.price_history, l.lat, l.lng,
    extensions.st_distance(l.location, office.g) as distance_m
  from public.listings l, office
  where l.status = 'active'
    and extensions.st_dwithin(l.location, office.g, p_radius_m)   -- uses the GIST index
    and (p_max_price is null or l.price_monthly <= p_max_price)
    and (p_min_beds  is null or l.bedrooms >= p_min_beds)
  order by distance_m
  limit least(greatest(p_limit, 1), 1000);   -- clamp so nobody can request a million rows
$$;

grant execute on function public.search_listings to anon, authenticated;

notify pgrst, 'reload schema';
