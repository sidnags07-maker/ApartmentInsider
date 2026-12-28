-- Spam limits: how many messages, new conversations, sublets and reviews one person
-- can create per day. Also: no posting while one of your listings is hidden for reports.
-- Enforced by triggers, so calling the API directly can't skip them.
-- Adds one table, functions and triggers, and tightens one policy. No rows are changed or deleted.

-- ---------------------------------------------------------------------
-- 1. The counter. Counting existing rows wouldn't work: post, delete, repeat.
-- ---------------------------------------------------------------------
create table public.daily_actions (
  user_id  uuid    not null references public.profiles (id) on delete cascade,
  action   text    not null check (action in ('message', 'conversation', 'sublet', 'review')),
  day      date    not null,                 -- UTC
  count    integer not null default 0,
  primary key (user_id, action, day)
);
alter table public.daily_actions enable row level security; -- no policies: server only
revoke all on public.daily_actions from anon, authenticated;
grant all on public.daily_actions to service_role;

-- ---------------------------------------------------------------------
-- 2. One trigger function for all four tables. It gets its settings from the
--    trigger: action name, daily limit, and which column holds the user's id.
-- AFTER INSERT, not BEFORE: editing a review is an upsert, and a BEFORE trigger would
-- count every edit as a new review. An error here still cancels the insert.
-- security definer: users can't touch daily_actions themselves.
-- To change a limit later: drop the trigger and create it again with the new number.
-- ---------------------------------------------------------------------
create function public.enforce_daily_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_action text    := tg_argv[0];
  v_limit  integer := tg_argv[1]::integer;
  v_user   uuid    := (to_jsonb(new) ->> tg_argv[2])::uuid;
  v_today  date    := (now() at time zone 'utc')::date;
  v_count  integer;
begin
  -- Our own server (RentCast sync, seed script) isn't a logged-in user: no limits.
  if (select auth.uid()) is null or v_user is null then
    return null;
  end if;

  -- Add one and check the limit in a single step, so simultaneous requests can't slip past.
  insert into public.daily_actions as d (user_id, action, day, count)
  values (v_user, v_action, v_today, 1)
  on conflict (user_id, action, day) do update
    set count = d.count + 1
    where d.count < v_limit
  returning d.count into v_count;

  if v_count is null then
    raise exception 'daily_limit' using errcode = 'PT429'; -- the API answers "429 Too Many Requests"
  end if;

  -- First of the day: tidy up this person's old counters.
  if v_count = 1 then
    delete from public.daily_actions where user_id = v_user and day < v_today - 7;
  end if;
  return null; -- ignored for AFTER triggers
end;
$$;

create trigger limit_messages after insert on public.messages
  for each row execute function public.enforce_daily_limit('message', '200', 'sender_id');
create trigger limit_conversations after insert on public.conversations
  for each row execute function public.enforce_daily_limit('conversation', '20', 'renter_id');
create trigger limit_sublets after insert on public.listings
  for each row when (new.source = 'user')
  execute function public.enforce_daily_limit('sublet', '5', 'owner_id');
create trigger limit_reviews after insert on public.reviews
  for each row execute function public.enforce_daily_limit('review', '5', 'user_id');

-- ---------------------------------------------------------------------
-- 3. Hidden listings: no new posts until someone reviews it, and no deleting it to
--    get around that. (Deleting the whole account still works.)
-- ---------------------------------------------------------------------
create function public.block_post_while_hidden()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null
     and exists (select 1 from public.listings where owner_id = new.owner_id and hidden) then
    raise exception 'hidden_listing' using errcode = 'PT403';
  end if;
  return new;
end;
$$;
create trigger block_post_while_hidden before insert on public.listings
  for each row when (new.source = 'user')
  execute function public.block_post_while_hidden();

alter policy "listings: delete own sublet" on public.listings
  using ((select auth.uid()) = owner_id and not hidden);

revoke execute on function public.enforce_daily_limit, public.block_post_while_hidden
  from public, anon, authenticated;

notify pgrst, 'reload schema';
