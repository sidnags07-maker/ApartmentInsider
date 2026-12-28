-- Security fixes: hidden listings stay hidden, a spending cap for Google transit
-- lookups, and verification-code limits that hold up against simultaneous requests.
-- Changes permissions and adds functions only. No rows are changed or deleted.

-- ---------------------------------------------------------------------
-- 1. Owners could un-hide a reported listing.
-- RLS decides WHICH ROWS you can edit, not which COLUMNS. So an owner calling the
-- API directly could set hidden = false on their own sublet. Column grants fix that:
-- users may only fill in the columns our form uses, and only change the status.
-- (The server's secret key and the auto-hide trigger are not affected.)
-- ---------------------------------------------------------------------
revoke insert, update on public.listings from anon, authenticated;
grant insert (
  id, source, owner_id, address, city, state, zip, location,
  price_monthly, bedrooms, bathrooms, furnished,
  available_from, available_to, min_stay_months, description,
  landlord_approved_sublet, property_type, status
) on public.listings to authenticated;
grant update (status) on public.listings to authenticated;

-- ---------------------------------------------------------------------
-- 2. Monthly cap for APIs billed per unit (Google bills transit per home-office pair).
-- Same idea as claim_api_request, but takes many units at once: all or nothing.
-- ---------------------------------------------------------------------
create function public.claim_api_units(p_provider text, p_units integer, p_monthly_limit integer)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  v_month date := date_trunc('month', now() at time zone 'utc')::date;
  v_count integer;
begin
  if p_units is null or p_units < 1 or p_monthly_limit is null or p_units > p_monthly_limit then
    return false;
  end if;
  insert into public.api_usage as u (provider, month, requests)
  values (p_provider, v_month, p_units)
  on conflict (provider, month) do update
    set requests = u.requests + p_units
    where u.requests + p_units <= p_monthly_limit
  returning u.requests into v_count;
  return v_count is not null;
end;
$$;

-- ---------------------------------------------------------------------
-- 3. .edu codes: "read the counter, then add 1" let many requests sent at the same
-- instant all see the same count. Checking and counting in ONE statement makes
-- Postgres handle them one at a time.
-- ---------------------------------------------------------------------

-- Use up one try, and return the code to compare with. No row = no tries left,
-- expired, or no code pending.
create function public.claim_edu_attempt(p_user_id uuid, p_max_attempts integer)
returns table (email text, code_hash text, attempts integer)
language sql
set search_path = ''
as $$
  update public.edu_verifications v
  set attempts = v.attempts + 1
  where v.user_id = p_user_id
    and v.attempts < p_max_attempts
    and v.expires_at > now()
  returning v.email, v.code_hash, v.attempts;
$$;

-- Save a new code if the sending limits allow it. false = too soon, or too many today.
create function public.claim_edu_send(
  p_user_id uuid, p_email text, p_code_hash text,
  p_valid_minutes integer, p_wait_seconds integer, p_max_per_day integer
)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'utc')::date;
  v_count integer;
begin
  insert into public.edu_verifications as v
    (user_id, email, code_hash, expires_at, attempts, sent_today, last_sent_at)
  values
    (p_user_id, p_email, p_code_hash, now() + make_interval(mins => p_valid_minutes), 0, 1, now())
  on conflict (user_id) do update
    set email = excluded.email,
        code_hash = excluded.code_hash,
        expires_at = excluded.expires_at,
        attempts = 0,
        sent_today = case when (v.last_sent_at at time zone 'utc')::date = v_today then v.sent_today + 1 else 1 end,
        last_sent_at = now()
    where v.last_sent_at <= now() - make_interval(secs => p_wait_seconds)
      and ((v.last_sent_at at time zone 'utc')::date <> v_today or v.sent_today < p_max_per_day)
  returning v.sent_today into v_count;
  return v_count is not null;
end;
$$;

-- Functions are executable by everyone by default. These are server-only.
revoke execute on function public.claim_api_units, public.claim_edu_attempt, public.claim_edu_send
  from public, anon, authenticated;
grant execute on function public.claim_api_units, public.claim_edu_attempt, public.claim_edu_send
  to service_role;

notify pgrst, 'reload schema';
