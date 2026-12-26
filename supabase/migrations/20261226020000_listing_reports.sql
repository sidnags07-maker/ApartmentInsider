-- Report a listing (scam, wrong info, already rented...). Listings reported by
-- several different users are hidden automatically until someone reviews them.

-- ---------------------------------------------------------------------
-- 1. Hidden flag. Separate from status: a RentCast refresh sets status back to
--    'active', but must NOT un-hide a listing users flagged as a scam.
-- ---------------------------------------------------------------------
alter table public.listings
  add column hidden boolean not null default false;

-- Hidden listings disappear for everyone except their owner. Changing the
-- existing policy's rule (no drop needed) also covers search_listings, which
-- runs with the caller's permissions.
alter policy "listings: anyone can read active" on public.listings
  using (status = 'active' and not hidden);

-- ---------------------------------------------------------------------
-- 2. Reports: one per user per listing.
-- ---------------------------------------------------------------------
create table public.listing_reports (
  id           uuid primary key default gen_random_uuid(),
  listing_id   uuid not null references public.listings (id) on delete cascade,
  reporter_id  uuid not null references public.profiles (id) on delete cascade,
  reason       text not null check (reason in ('scam', 'wrong_info', 'unavailable', 'offensive', 'other')),
  details      text check (length(details) <= 1000),
  created_at   timestamptz not null default now(),
  unique (listing_id, reporter_id)
);
create index listing_reports_listing_idx on public.listing_reports (listing_id);

alter table public.listing_reports enable row level security;
grant select, insert on public.listing_reports to authenticated;
grant all on public.listing_reports to service_role;

create policy "reports: file as yourself"
  on public.listing_reports for insert to authenticated
  with check ((select auth.uid()) = reporter_id);

-- You can see your own reports (so the UI can say "you reported this"). Nobody
-- can see who else reported a listing.
create policy "reports: see your own"
  on public.listing_reports for select to authenticated
  using ((select auth.uid()) = reporter_id);

-- ---------------------------------------------------------------------
-- 3. Auto-hide at 3 different reporters. security definer: reporters can't
--    update listings themselves, so the trigger does it with elevated rights.
-- ---------------------------------------------------------------------
create function public.hide_heavily_reported_listing()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select count(*) from public.listing_reports where listing_id = new.listing_id) >= 3 then
    update public.listings set hidden = true where id = new.listing_id;
  end if;
  return new;
end;
$$;
revoke execute on function public.hide_heavily_reported_listing from public, anon, authenticated;

create trigger on_listing_reported
  after insert on public.listing_reports
  for each row execute function public.hide_heavily_reported_listing();

notify pgrst, 'reload schema';
