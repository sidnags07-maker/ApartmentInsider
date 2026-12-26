-- Step 6a: user-posted sublets with photos.

-- ---------------------------------------------------------------------
-- 1. Sublet fields.
-- ---------------------------------------------------------------------
alter table public.listings
  add column description text check (length(description) <= 4000);

-- ---------------------------------------------------------------------
-- 2. Photo storage: a public bucket (anyone can VIEW photos by URL),
--    with size and file-type limits enforced by Supabase itself.
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('listing-photos', 'listing-photos', true, 5242880,  -- 5 MB
        array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- Files live at  <user id>/<listing id>/<file>.  The first folder must be YOUR id,
-- so nobody can upload into, overwrite, or delete someone else's photos.
create policy "listing photos: upload into own folder"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'listing-photos'
              and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "listing photos: update own"
  on storage.objects for update to authenticated
  using (bucket_id = 'listing-photos'
         and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "listing photos: delete own"
  on storage.objects for delete to authenticated
  using (bucket_id = 'listing-photos'
         and (storage.foldername(name))[1] = (select auth.uid())::text);

-- listing_photos.url now stores the storage PATH (e.g. "<uid>/<listing>/0.jpg"),
-- not a full URL, so the project URL can change without breaking every row.
comment on column public.listing_photos.url is 'Storage path inside the listing-photos bucket';

-- ---------------------------------------------------------------------
-- 3. search_listings: also return sublet fields and the cover photo,
--    and optionally show only sublets. (Changing a function's return
--    columns requires dropping it first.)
-- ---------------------------------------------------------------------
drop function if exists public.search_listings(double precision, double precision, integer, integer, numeric, integer);

create function public.search_listings(
  p_lat          double precision,
  p_lng          double precision,
  p_radius_m     integer,
  p_max_price    integer default null,
  p_min_beds     numeric default null,
  p_limit        integer default 500,
  p_sublets_only boolean default false
)
returns table (
  id uuid, source text, address text, price_monthly integer,
  bedrooms numeric, bathrooms numeric, property_type text, square_feet integer,
  contact_name text, contact_phone text, contact_email text, contact_website text,
  price_history jsonb, furnished boolean, available_from date, available_to date,
  cover_photo text, lat double precision, lng double precision, distance_m double precision
)
language sql
stable
set search_path = ''
as $$
  with office as (
    select extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326)::extensions.geography as g
  )
  select
    l.id, l.source, l.address, l.price_monthly,
    l.bedrooms, l.bathrooms, l.property_type, l.square_feet,
    l.contact_name, l.contact_phone, l.contact_email, l.contact_website,
    l.price_history, l.furnished, l.available_from, l.available_to,
    (select p.url from public.listing_photos p
      where p.listing_id = l.id order by p.position limit 1) as cover_photo,
    l.lat, l.lng,
    extensions.st_distance(l.location, office.g) as distance_m
  from public.listings l, office
  where l.status = 'active'
    and extensions.st_dwithin(l.location, office.g, p_radius_m)
    and (p_max_price is null or l.price_monthly <= p_max_price)
    and (p_min_beds is null or l.bedrooms >= p_min_beds)
    and (not p_sublets_only or l.source = 'user')
  order by distance_m
  limit least(greatest(p_limit, 1), 1000);
$$;

grant execute on function public.search_listings to anon, authenticated, service_role;

notify pgrst, 'reload schema';
