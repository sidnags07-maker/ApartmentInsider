-- Step 7: reviews (shared by everything in the same building) and .edu verification.

-- ---------------------------------------------------------------------
-- 1. .edu verification
-- ---------------------------------------------------------------------
alter table public.profiles
  add column school_domain    text,         -- e.g. "iu.edu", shown with the badge
  add column edu_verified_at  timestamptz;

-- Pending codes. Server only (RLS on, no policies). The code itself is never
-- stored: only a keyed hash, so a database leak doesn't reveal working codes.
create table public.edu_verifications (
  user_id       uuid primary key references public.profiles (id) on delete cascade,
  email         text not null,
  code_hash     text not null,
  expires_at    timestamptz not null,
  attempts      integer not null default 0,
  sent_today    integer not null default 0,
  last_sent_at  timestamptz not null default now()
);
alter table public.edu_verifications enable row level security;
grant all on public.edu_verifications to service_role;

-- Which school emails are already used. One .edu address can verify ONE account,
-- so nobody can make 10 "verified students" with a single email.
-- Separate, server-only table: profiles are readable by every logged-in user,
-- and school emails must stay private.
create table public.edu_verified_emails (
  email        text primary key,
  user_id      uuid not null unique references public.profiles (id) on delete cascade,
  verified_at  timestamptz not null default now()
);
alter table public.edu_verified_emails enable row level security;
grant all on public.edu_verified_emails to service_role;

-- ---------------------------------------------------------------------
-- 2. Reviews: sanity checks + you can't review your own listing.
-- ---------------------------------------------------------------------
alter table public.reviews
  add constraint reviews_stay_order check (stayed_from is null or stayed_to is null or stayed_from <= stayed_to),
  add constraint reviews_body_length check (body is null or length(body) <= 2000),
  add column updated_at timestamptz;

alter policy "reviews: write own" on public.reviews
  with check (
    (select auth.uid()) = user_id
    and not exists (select 1 from public.listings l
                    where l.id = listing_id and l.owner_id = (select auth.uid()))
  );

-- ---------------------------------------------------------------------
-- 3. Building-level reviews.
-- Units in one building share the same map point, so "same building" =
-- listings within 15 m. Reviews then survive after a unit's listing is gone.
-- security definer: it reads listings that may be rented/hidden (only their
-- location) and reviewers' first names (profiles are otherwise login-only).
-- It returns ONLY review fields + first name + verified badge.
-- ---------------------------------------------------------------------
create function public.building_reviews(p_listing_id uuid)
returns table (
  id uuid, rating integer, body text, stayed_from date, stayed_to date,
  created_at timestamptz, reviewer_first_name text, reviewer_verified boolean,
  school_domain text, is_mine boolean, this_unit boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with target as (select location from public.listings where id = p_listing_id)
  select
    r.id, r.rating, r.body, r.stayed_from, r.stayed_to, r.created_at,
    nullif(split_part(coalesce(p.name, ''), ' ', 1), '') as reviewer_first_name,
    p.edu_verified as reviewer_verified,
    case when p.edu_verified then p.school_domain end as school_domain,
    r.user_id = (select auth.uid()) as is_mine,
    r.listing_id = p_listing_id as this_unit
  from public.reviews r
  join public.listings l on l.id = r.listing_id
  join public.profiles p on p.id = r.user_id
  cross join target
  where extensions.st_dwithin(l.location, target.location, 15)
  order by p.edu_verified desc, r.created_at desc
  limit 100;
$$;

-- Average rating per listing (building-level), for many listings at once (search results).
create function public.building_ratings(p_ids uuid[])
returns table (listing_id uuid, avg_rating numeric, review_count integer)
language sql
stable
security definer
set search_path = ''
as $$
  select t.id, round(avg(r.rating), 1), count(r.id)::integer
  from public.listings t
  join public.listings l on extensions.st_dwithin(l.location, t.location, 15)
  join public.reviews r on r.listing_id = l.id
  where t.id = any (p_ids[1:1000])  -- cap the work per call
  group by t.id;
$$;

revoke execute on function public.building_reviews, public.building_ratings from public;
grant execute on function public.building_reviews, public.building_ratings to anon, authenticated, service_role;

notify pgrst, 'reload schema';
