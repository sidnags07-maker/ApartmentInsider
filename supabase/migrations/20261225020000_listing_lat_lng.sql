-- The API returns `location` as encoded binary (EWKB), which maps can't read.
-- Generated columns: Postgres computes plain lat/lng from `location` automatically
-- on every insert/update, so they can never get out of sync.
alter table public.listings
  add column lat double precision
    generated always as (extensions.st_y(location::extensions.geometry)) stored,
  add column lng double precision
    generated always as (extensions.st_x(location::extensions.geometry)) stored;

-- Make sure the API notices the new columns right away.
notify pgrst, 'reload schema';
