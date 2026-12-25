-- =====================================================================
-- ApartmentInsider: initial database schema
-- Run once in Supabase: Dashboard -> SQL Editor -> paste -> Run
-- =====================================================================

-- PostGIS adds location types and "within X meters" queries.
create extension if not exists postgis with schema extensions;


-- ---------------------------------------------------------------------
-- 1. PROFILES: one row per user. Login info (email, password, Google)
--    lives in Supabase's own auth.users table; this holds app info.
-- ---------------------------------------------------------------------
create table public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  name          text,
  school        text,
  edu_verified  boolean not null default false,
  has_car       boolean not null default false,
  is_admin      boolean not null default false,
  created_at    timestamptz not null default now()
);

-- Automatically create a profile whenever someone signs up.
create function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, name)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name')
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- Give profiles to users who signed up before this table existed (you!).
insert into public.profiles (id, name)
select id, coalesce(raw_user_meta_data ->> 'full_name', raw_user_meta_data ->> 'name')
from auth.users
on conflict (id) do nothing;


-- ---------------------------------------------------------------------
-- 2. WORKPLACES: a user's internship office, dates, and preferences.
-- ---------------------------------------------------------------------
create table public.workplaces (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid not null references public.profiles (id) on delete cascade,
  company_name         text,
  address              text not null,
  location             extensions.geography(Point, 4326) not null,
  start_date           date not null,
  end_date             date not null,
  max_budget           integer check (max_budget > 0),
  max_commute_minutes  integer check (max_commute_minutes > 0),
  created_at           timestamptz not null default now(),
  check (end_date > start_date)
);


-- ---------------------------------------------------------------------
-- 3. LISTINGS: RentCast apartments AND user-posted sublets.
-- ---------------------------------------------------------------------
create table public.listings (
  id                        uuid primary key default gen_random_uuid(),
  source                    text not null check (source in ('rentcast', 'user')),
  external_id               text unique,          -- RentCast's id; lets the daily sync upsert
  owner_id                  uuid references public.profiles (id) on delete cascade,

  address                   text not null,
  city                      text not null,
  state                     text not null,
  zip                       text,
  location                  extensions.geography(Point, 4326) not null,

  price_monthly             integer not null check (price_monthly >= 0),
  bedrooms                  numeric(3,1),          -- 0 = studio
  bathrooms                 numeric(3,1),
  furnished                 boolean,

  available_from            date,
  available_to              date,
  min_stay_months           integer check (min_stay_months > 0),

  contact_name              text,
  contact_phone             text,
  contact_email             text,
  landlord_approved_sublet  boolean,

  walk_score                integer check (walk_score between 0 and 100),
  transit_score             integer check (transit_score between 0 and 100),
  nearest_stop_meters       integer,

  status                    text not null default 'active'
                              check (status in ('active', 'rented', 'removed')),
  last_synced_at            timestamptz,
  created_at                timestamptz not null default now(),

  check (available_to is null or available_from is null or available_to >= available_from),
  -- Sublets must have an owner; RentCast listings must have an external id.
  check (
    (source = 'user' and owner_id is not null)
    or (source = 'rentcast' and external_id is not null)
  )
);


-- ---------------------------------------------------------------------
-- 4. LISTING PHOTOS
-- ---------------------------------------------------------------------
create table public.listing_photos (
  id          uuid primary key default gen_random_uuid(),
  listing_id  uuid not null references public.listings (id) on delete cascade,
  url         text not null,
  position    integer not null default 0
);


-- ---------------------------------------------------------------------
-- 5. COMMUTE CACHE: saved Google Routes results so we never pay twice.
--    Destination is rounded to 3 decimals (~100 m), so interns at the
--    same office share results.
-- ---------------------------------------------------------------------
create table public.commute_cache (
  listing_id   uuid not null references public.listings (id) on delete cascade,
  dest_lat     numeric(6,3) not null,
  dest_lng     numeric(7,3) not null,
  mode         text not null check (mode in ('drive', 'transit', 'walk', 'bike')),
  minutes      integer not null,
  meters       integer not null,
  computed_at  timestamptz not null default now(),
  primary key (listing_id, dest_lat, dest_lng, mode)
);


-- ---------------------------------------------------------------------
-- 6. REVIEWS: one per user per listing.
-- ---------------------------------------------------------------------
create table public.reviews (
  id           uuid primary key default gen_random_uuid(),
  listing_id   uuid not null references public.listings (id) on delete cascade,
  user_id      uuid not null references public.profiles (id) on delete cascade,
  rating       integer not null check (rating between 1 and 5),
  body         text,
  stayed_from  date,
  stayed_to    date,
  created_at   timestamptz not null default now(),
  unique (listing_id, user_id)
);


-- ---------------------------------------------------------------------
-- 7. SAVED LISTINGS (favorites)
-- ---------------------------------------------------------------------
create table public.saved_listings (
  user_id     uuid not null references public.profiles (id) on delete cascade,
  listing_id  uuid not null references public.listings (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (user_id, listing_id)
);


-- ---------------------------------------------------------------------
-- 8. MESSAGING: one conversation per renter per sublet.
-- ---------------------------------------------------------------------
create table public.conversations (
  id          uuid primary key default gen_random_uuid(),
  listing_id  uuid not null references public.listings (id) on delete cascade,
  renter_id   uuid not null references public.profiles (id) on delete cascade,
  owner_id    uuid not null references public.profiles (id) on delete cascade,
  created_at  timestamptz not null default now(),
  unique (listing_id, renter_id),
  check (renter_id <> owner_id)
);

create table public.messages (
  id               uuid primary key default gen_random_uuid(),
  conversation_id  uuid not null references public.conversations (id) on delete cascade,
  sender_id        uuid not null references public.profiles (id) on delete cascade,
  body             text not null check (length(body) between 1 and 5000),
  sent_at          timestamptz not null default now()
);


-- =====================================================================
-- INDEXES: make common lookups fast.
-- =====================================================================
create index listings_location_idx   on public.listings using gist (location);   -- "within X miles"
create index workplaces_location_idx on public.workplaces using gist (location);
create index listings_status_price_idx on public.listings (status, price_monthly);
create index listings_owner_idx      on public.listings (owner_id);
create index workplaces_user_idx     on public.workplaces (user_id);
create index reviews_listing_idx     on public.reviews (listing_id);
create index listing_photos_listing_idx on public.listing_photos (listing_id, position);
create index conversations_owner_idx on public.conversations (owner_id);
create index messages_conversation_idx on public.messages (conversation_id, sent_at);


-- =====================================================================
-- PERMISSIONS
-- Two layers:
--   GRANTS = which actions a role may do on a table at all
--   RLS    = which ROWS they may do it to
-- Roles: anon = not logged in, authenticated = logged in.
-- The server's secret key bypasses both (used for the RentCast sync).
-- =====================================================================

alter table public.profiles        enable row level security;
alter table public.workplaces      enable row level security;
alter table public.listings        enable row level security;
alter table public.listing_photos  enable row level security;
alter table public.commute_cache   enable row level security;
alter table public.reviews         enable row level security;
alter table public.saved_listings  enable row level security;
alter table public.conversations   enable row level security;
alter table public.messages        enable row level security;

-- Browsing is public (no login needed to look at listings).
grant select on public.listings, public.listing_photos, public.reviews, public.commute_cache
  to anon, authenticated;

grant select on public.profiles to authenticated;
-- Users may edit only these profile columns: NOT edu_verified or is_admin.
revoke update on public.profiles from anon, authenticated;
grant update (name, school, has_car) on public.profiles to authenticated;

grant select, insert, update, delete on public.workplaces, public.saved_listings to authenticated;
grant insert, update, delete on public.listings, public.listing_photos, public.reviews to authenticated;
grant select, insert on public.conversations, public.messages to authenticated;


-- ---- profiles -------------------------------------------------------
-- Logged-in users can see names (for chat and reviews); edit only their own.
create policy "profiles: logged-in users can read"
  on public.profiles for select to authenticated using (true);

create policy "profiles: edit own"
  on public.profiles for update to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

-- ---- workplaces (private) -------------------------------------------
create policy "workplaces: own only"
  on public.workplaces for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- ---- listings -------------------------------------------------------
create policy "listings: anyone can read active"
  on public.listings for select to anon, authenticated
  using (status = 'active');

create policy "listings: owners can read their own (any status)"
  on public.listings for select to authenticated
  using ((select auth.uid()) = owner_id);

-- Users can only create SUBLETS, owned by themselves. RentCast rows come from the server.
create policy "listings: post own sublet"
  on public.listings for insert to authenticated
  with check (source = 'user' and (select auth.uid()) = owner_id);

create policy "listings: edit own sublet"
  on public.listings for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check (source = 'user' and (select auth.uid()) = owner_id);

create policy "listings: delete own sublet"
  on public.listings for delete to authenticated
  using ((select auth.uid()) = owner_id);

-- ---- listing photos -------------------------------------------------
create policy "photos: anyone can read"
  on public.listing_photos for select to anon, authenticated using (true);

create policy "photos: listing owner manages"
  on public.listing_photos for all to authenticated
  using (exists (select 1 from public.listings l
                 where l.id = listing_id and l.owner_id = (select auth.uid())))
  with check (exists (select 1 from public.listings l
                      where l.id = listing_id and l.owner_id = (select auth.uid())));

-- ---- commute cache: read-only for users; only the server writes ------
create policy "commutes: anyone can read"
  on public.commute_cache for select to anon, authenticated using (true);

-- ---- reviews --------------------------------------------------------
create policy "reviews: anyone can read"
  on public.reviews for select to anon, authenticated using (true);

create policy "reviews: write own"
  on public.reviews for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "reviews: edit own"
  on public.reviews for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create policy "reviews: delete own"
  on public.reviews for delete to authenticated
  using ((select auth.uid()) = user_id);

-- ---- saved listings (private) ---------------------------------------
create policy "saved: own only"
  on public.saved_listings for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- ---- conversations: only the two people in it -----------------------
create policy "conversations: participants can read"
  on public.conversations for select to authenticated
  using ((select auth.uid()) in (renter_id, owner_id));

-- A renter starts a chat; owner_id must really be the listing's owner.
create policy "conversations: renter starts"
  on public.conversations for insert to authenticated
  with check (
    (select auth.uid()) = renter_id
    and owner_id = (select l.owner_id from public.listings l where l.id = listing_id)
  );

-- ---- messages: only participants, and only as yourself --------------
create policy "messages: participants can read"
  on public.messages for select to authenticated
  using (exists (select 1 from public.conversations c
                 where c.id = conversation_id
                   and (select auth.uid()) in (c.renter_id, c.owner_id)));

create policy "messages: participants send as themselves"
  on public.messages for insert to authenticated
  with check (
    (select auth.uid()) = sender_id
    and exists (select 1 from public.conversations c
                where c.id = conversation_id
                  and (select auth.uid()) in (c.renter_id, c.owner_id))
  );
