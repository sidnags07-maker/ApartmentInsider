# Database

Supabase Postgres with PostGIS. The schema lives in `supabase/migrations/` and is applied by running each file in order in the SQL Editor. **Never edit an old migration that has already run; add a new one.**

## Conventions

- Locations are `extensions.geography(Point, 4326)`. Write them as `SRID=4326;POINT(lng lat)`: **longitude first** (x, y).
- Distances are meters (`ST_DWithin`, `ST_Distance` on geography).
- Allowed values use `check (x in (...))` instead of Postgres enums (easier to change later).
- Policies use `(select auth.uid())` instead of `auth.uid()` so Postgres evaluates it once per query, not once per row.
- Functions use `set search_path = ''` and fully qualified names (`public.`, `extensions.`), which prevents search-path hijacking.

## Tables

### `profiles`: one per user
`id` (= `auth.users.id`), `name`, `school`, `edu_verified`, `school_domain` (e.g. `iu.edu`, shown with the badge), `edu_verified_at`, `has_car`, `is_admin`, `created_at`. Users may only update `name`, `school`, `has_car` (column grants); `edu_verified` is set by the server after a code check.

### `edu_verifications` (server only)
Pending .edu codes: `user_id`, `email`, `code_hash` (HMAC-SHA256 keyed with the server secret, never the code), `expires_at` (10 min), `attempts` (max 5), `sent_today` (max 5), `last_sent_at` (1 per minute).

### `edu_verified_emails` (server only)
`email` (primary key) → `user_id` (unique). One school email can verify one account. Kept out of `profiles` because profiles are readable by every logged-in user.
Created automatically by the `on_auth_user_created` trigger (`handle_new_user()`), which copies the name from sign-up metadata or Google.

### `workplaces`: a user's internship (not used by the UI yet)
`user_id`, `company_name`, `address`, `location`, `start_date`, `end_date` (must be after start), `max_budget`, `max_commute_minutes`.

### `listings`: RentCast listings and (later) user sublets
| Column | Notes |
|---|---|
| `source` | `'rentcast'` or `'user'` |
| `external_id` | RentCast id, **unique**: the sync upserts on it |
| `owner_id` | Set for user sublets |
| `address`, `city`, `state`, `zip` | |
| `location` | geography point, GIST indexed |
| `lat`, `lng` | **Generated** from `location` (migration 004), so the app can read plain numbers |
| `price_monthly`, `bedrooms` (0 = studio), `bathrooms`, `square_feet`, `property_type` | |
| `furnished`, `available_from`, `available_to`, `min_stay_months`, `landlord_approved_sublet` | Sublet fields (step 6). Posting requires confirming the user may sublet. |
| `description` | Sublet description, max 4000 characters (migration 008) |
| `contact_name`, `contact_phone`, `contact_email`, `contact_website` | From RentCast's listing agent/office when present (~13%) |
| `price_history` | jsonb `[{date, price}]`, used for the "↓ $X" price-drop badge |
| `listed_date`, `last_synced_at` | `last_synced_at` = last time RentCast confirmed it |
| `walk_score`, `transit_score`, `nearest_stop_meters` | Reserved, not filled yet |
| `status` | `'active'`, `'rented'`, `'removed'`. Only active rows are public. |
| `hidden` | Set by the report trigger after 3 different reports. Separate from `status` so a RentCast refresh (which sets `status = 'active'`) can't un-hide a reported scam. Public read policy: `status = 'active' and not hidden`. |

A check constraint requires `owner_id` for user rows and `external_id` for RentCast rows.

### `listing_photos`
`listing_id`, `url`, `position` (0 = cover). `url` holds the **storage path** (`<user id>/<listing id>/0.jpg`) in the `listing-photos` bucket, not a full URL; `src/lib/photos.ts` turns it into a URL.

### Storage bucket `listing-photos`
Public read (anyone can view a photo by URL). 5 MB max, JPEG/PNG/WebP only (enforced by Supabase). Policies on `storage.objects`: logged-in users can upload, update and delete only inside the folder named after their own user id.

### `commute_cache`
Primary key `(listing_id, dest_lat, dest_lng, mode)`. `dest_lat/lng` are `numeric(6,3)/(7,3)` (office rounded to ~110 m). `mode` in `drive|transit|walk|bike`. `minutes`/`meters` **NULL = no route** (migration 006; both-or-neither check). `computed_at` drives the 30-day expiry.

### `reviews`
`listing_id`, `user_id`, `rating` 1 to 5, `body` (max 2000), `stayed_from/to` (in order), `updated_at`. One review per user per listing (editing = upsert). Can't review your own listing (insert policy). Reviews are shown **per building**: see `building_reviews`.

### `saved_listings`
`(user_id, listing_id)`. For favorites.

### `conversations`, `messages`
A conversation is one renter + one owner about one listing (`unique (listing_id, renter_id)`, renter can't be owner, and `owner_id` must be the listing's real owner, so RentCast listings can't be messaged). Messages are 1 to 5000 characters.
`conversations.last_message_at` is kept current by the `on_message_sent` trigger (`touch_conversation()`, security definer because users can't update conversations) and sorts the inbox.
`messages` is in the `supabase_realtime` publication: new rows stream to browsers, filtered by its RLS policy per listener.

### `conversation_reads`
`(conversation_id, user_id)` → `last_read_at`. "I've read up to here." A separate table so you can only move your own marker. RLS: own rows only, and only in conversations you're in.

### `listing_reports`
`listing_id`, `reporter_id`, `reason` (`scam`, `wrong_info`, `unavailable`, `offensive`, `other`), `details` (max 1000), one per user per listing. RLS: file as yourself, see only your own (nobody can see who else reported). Trigger `on_listing_reported` → `hide_heavily_reported_listing()` (security definer) sets `listings.hidden = true` at 3 reports. Un-hide manually after review: `update listings set hidden = false where id = '...'`.

### `rentcast_areas`: which areas we fetched and when
Primary key `(center_lat, center_lng, radius_m)`, plus `last_fetched_at`, `listing_count`, `complete` (false = more listings exist than we downloaded), `refresh_started_at` (a refresh is in progress). RLS on with no policies: server only.

### `api_usage`: monthly API request counter
Primary key `(provider, month)`, `requests`. RLS on, no policies: server only.

### `daily_actions`: spam limits
Primary key `(user_id, action, day)`, `count`. `action` in `message|conversation|sublet|review`, `day` in UTC. RLS on, no policies: server only. A separate counter, because counting rows could be dodged by posting and deleting.

## Functions

| Function | Who can run it | What it does |
|---|---|---|
| `handle_new_user()` | trigger | Creates the profile row on sign-up |
| `search_listings(p_lat, p_lng, p_radius_m, p_max_price?, p_min_beds?, p_limit=500, p_sublets_only=false)` | anon, authenticated, service_role | Active listings within the radius, filtered, nearest first, max 1000, with sublet dates and the cover photo path. `security invoker` so RLS applies. |
| `mark_stale_rentcast_listings(p_lat, p_lng, p_radius_m, p_synced_before)` | service_role | Marks RentCast listings in the circle that weren't seen in this sync as `removed`. Only called when the fetch was complete. |
| `claim_api_request(p_provider, p_monthly_limit)` | service_role | Atomically adds 1 to this month's counter if under the limit. Returns true/false. One statement, so it can't overshoot. |
| `claim_api_units(p_provider, p_units, p_monthly_limit)` | service_role | Same, for many units at once (all or nothing). Used for Google transit, billed per home-office pair. |
| `claim_edu_attempt(p_user_id, p_max_attempts)` | service_role | Uses up one verification try and returns the code hash to compare. No row = expired or no tries left. |
| `claim_edu_send(p_user_id, p_email, p_code_hash, p_valid_minutes, p_wait_seconds, p_max_per_day)` | service_role | Saves a new code only if the sending limits allow it. Returns true/false. |
| `enforce_daily_limit(action, limit, user column)` | trigger | After each insert on messages (200/day), conversations (20), user sublets (5), reviews (5): counts it, or refuses with `daily_limit` (HTTP 429). Skips our own server. |
| `block_post_while_hidden()` | trigger | Refuses a new sublet (`hidden_listing`, HTTP 403) while the owner has a hidden one |
| `area_status(p_lat, p_lng, p_radius_m, p_ttl_hours)` | service_role | `fresh` / `busy` / `stale` for a search circle (250 m slack) |
| `begin_area_refresh(...)` | service_role | Takes an advisory lock, checks status, claims the area. Returns `claimed`, `fresh` or `busy`. |
| `building_reviews(p_listing_id)` | anon, authenticated | All reviews of listings within 15 m (same building), verified reviewers first, with first name, badge, school domain, `is_mine`, `this_unit`. `security definer` (reads rented/hidden listings' locations and reviewer first names only). |
| `building_ratings(p_ids uuid[])` | anon, authenticated | Average rating + count per listing (building-level), up to 1000 ids; used for search cards |
| `touch_conversation()` | trigger | Sets `conversations.last_message_at` when a message is sent |
| `unread_conversation_count()` | authenticated | How many of your conversations have a message from the other person newer than your read marker (`security invoker`) |
| `expire_unconfirmed_listings(p_days)` | service_role | Marks RentCast listings not confirmed in `p_days` as removed (safety net for dense areas) |

Postgres lets everyone execute new functions by default, so every server-only function has `revoke execute ... from public, anon, authenticated`.

## Security: two layers

1. **GRANTs** decide which tables a role can touch at all. `anon` can only read the public tables. `service_role` gets everything (migration 002, because this project doesn't grant it automatically).
2. **Row-level security (RLS)** decides which rows. Every table has RLS on.

| Table | Who can read | Who can write |
|---|---|---|
| profiles | logged-in users | yourself (update) |
| workplaces | yourself | yourself |
| listings | everyone (active only); owners see their own in any status | users insert/delete their own **sublets** only, and may update only `status` (column grants, migration 013, so a reported listing can't be un-hidden by its owner). Hidden listings can't be deleted by their owner (014); RentCast rows only via the server |
| listing_photos | everyone | the listing's owner |
| commute_cache | everyone | server only |
| reviews | everyone | yourself |
| saved_listings | yourself | yourself |
| conversations / messages | the two participants | renter starts (owner must be the listing's owner); participants send as themselves |
| conversation_reads | yourself | yourself, in your own conversations |
| rentcast_areas, api_usage | server only | server only |

The secret key (`admin.ts`) bypasses RLS, which is why it's server-only.

## Migrations

| File | Summary |
|---|---|
| `20261224000000_init.sql` | PostGIS; all core tables; profile trigger + backfill; indexes; grants; RLS policies |
| `20261225000000_service_role_grants.sql` | `grant all` to service_role on tables/sequences + default privileges |
| `20261225010000_rentcast_sync.sql` | listing columns (property_type, square_feet, listed_date, contact_website, price_history); `rentcast_areas`; `mark_stale_rentcast_listings` |
| `20261225020000_listing_lat_lng.sql` | generated `lat`/`lng` columns |
| `20261225030000_search_listings.sql` | `search_listings()` |
| `20261225040000_commute_no_route.sql` | nullable minutes/meters + both-or-neither check |
| `20261225050000_live_refresh.sql` | `api_usage`, `claim_api_request`, `refresh_started_at`, `area_status`, `begin_area_refresh`, `expire_unconfirmed_listings` |
| `20261226030000_reviews_verification.sql` | `profiles.school_domain/edu_verified_at`; `edu_verifications`; `edu_verified_emails`; review checks + no self-review; `building_reviews`, `building_ratings` |
| `20261227000000_listing_source_details.sql` | `listings.mls_number`, `mls_name`, `agent_website`, `office_name` (RentCast details for reaching the original listing) |
| `20261228010000_daily_limits.sql` | `daily_actions`; daily limit triggers; no posting or deleting while a listing is hidden |
| `20261228000000_security_hardening.sql` | Column grants on `listings`; `claim_api_units`, `claim_edu_attempt`, `claim_edu_send` |
| `20261226020000_listing_reports.sql` | `listings.hidden`; public read policy changed to `active and not hidden`; `listing_reports`; auto-hide trigger |
| `20261226010000_messaging.sql` | `conversations.last_message_at` + trigger; `conversation_reads`; `unread_conversation_count()`; `messages` added to Realtime |
| `20261226000000_sublets.sql` | `listings.description`; `listing-photos` bucket + storage policies; `search_listings` recreated with sublet columns, cover photo, `p_sublets_only` |

After a migration that changes tables or functions, `notify pgrst, 'reload schema'` tells the REST API to pick up the change (included at the end of the files that need it).

## Useful queries (SQL Editor)

```sql
-- RentCast requests used this month
select * from public.api_usage order by month desc;

-- Areas we've loaded
select *, now() - last_fetched_at as age from public.rentcast_areas order by last_fetched_at desc;

-- Active listings per city
select city, state, count(*) from public.listings where status = 'active' group by 1, 2 order by 3 desc;

-- Reported listings, most reports first
select l.address, l.hidden, count(*) as reports, array_agg(r.reason) as reasons
from public.listing_reports r join public.listings l on l.id = r.listing_id
group by l.id order by reports desc;

-- Un-hide a listing after reviewing it (also lets its owner post and delete again).
-- Clear its reports too, or the next single report hides it again.
delete from public.listing_reports where listing_id = '...';
update public.listings set hidden = false where id = '...';

-- Who is most active today
select * from public.daily_actions where day = (now() at time zone 'utc')::date order by count desc limit 20;

-- Change a daily limit (example: messages to 300)
drop trigger limit_messages on public.messages;
create trigger limit_messages after insert on public.messages
  for each row execute function public.enforce_daily_limit('message', '300', 'sender_id');

-- Commute cache size by mode
select mode, count(*), count(*) filter (where minutes is null) as no_route from public.commute_cache group by 1;

-- Test the search (Midtown, 1 mile, under $4000)
select address, price_monthly, round(distance_m) from public.search_listings(40.7549, -73.984, 1609, 4000) limit 10;
```
