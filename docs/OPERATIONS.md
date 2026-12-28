# Operations: costs, limits and maintenance

## Paid / limited APIs

| Service | Free allowance | What we use it for | Guard |
|---|---|---|---|
| RentCast | 50 requests/month (Developer plan), 500 listings per request | Listings | `api_usage` counter: the app stops at `RENTCAST_MONTHLY_LIMIT` (default 40); the manual script stops at 50 |
| Google Routes | ~10,000 Compute Route Matrix elements/month (Essentials) | Transit times | `api_usage` counter `google_transit`: stops at `GOOGLE_TRANSIT_MONTHLY_LIMIT` (default 9000). Login-only, 48 closest results, 30-day cache, key restricted to Routes API, daily quota + $5 budget alert in Google Cloud |
| Mapbox | ~100k matrix elements, generous map loads and geocoding | Map, autocomplete, drive/walk times | Same cache + limits as above |
| Supabase | Free plan (pauses instead of charging) | Database, auth, realtime | n/a |

Check the providers' pricing pages before changing plans; these numbers change.

### What a search costs

- **Area already fresh (< 24 h):** 0 RentCast requests.
- **Area stale or new:** 1 or 2 RentCast requests (up to 1000 listings), once per 24 h per area, shared by everyone.
- **Commutes:** first search near an office: up to 48 transit elements (Google) and 48 walk or drive elements (Mapbox). Repeat searches near the same office within 30 days: 0.

With the free RentCast plan that's roughly 18 new-area refreshes a month. For real users, upgrade RentCast and raise `RENTCAST_MONTHLY_LIMIT`.

## Checking usage

```sql
select * from public.api_usage order by month desc;          -- RentCast requests this month
select * from public.rentcast_areas order by last_fetched_at desc;
```

Google: Cloud Console → APIs & Services → Routes API → Metrics / Quotas. Mapbox: Account → Statistics. RentCast: API dashboard.

Note: our counter resets on the 1st (UTC); RentCast's real quota resets on your billing date. The limit of 40 leaves room for that mismatch.

## Manual RentCast sync

```bash
# From a saved file: 0 requests
npm run sync -- --file .data/rentcast_nyc.json --lat 40.7549 --lng=-73.9840 --radius 5

# Live: 1 request per page (counted in api_usage)
npm run sync -- --lat 40.7549 --lng=-73.9840 --radius 5 --pages 1
```

- Use `--lng=-73.98` with `=`: a bare negative number is read as a flag.
- Saved raw responses go in `.data/` (git-ignored: RentCast data is licensed).
- Re-running is safe (upsert on `external_id`).

## Test data (seed script)

```bash
npm run seed                      # create/update "Test Poster (seed)" + a sample Chelsea sublet
npm run seed -- --reply "Hi!"     # reply AS the test poster in the newest chat about the sample sublet
npm run seed -- --reset           # delete the test user and everything they own (cascades)
```

- Test user: `test-poster@apartmentinsider.test` (`.test` is a reserved domain, so it can't reach a real inbox). Its random password is written once to `.env.local` as `SEED_TEST_PASSWORD` (never printed, never committed), in case you want to log in as it.
- The sample sublet has a fixed id (`5eed0000-0000-4000-8000-000000000001`), so re-running updates it instead of adding copies: `http://localhost:3000/listings/5eed0000-0000-4000-8000-000000000001`
- Testing messaging: open the sample sublet as yourself → Message the poster → send → run `--reply` and watch it arrive live; leave the chat open on `/messages` to see the unread badge.
- Run `--reset` before deploying so test data doesn't appear to real users.

## 3D listing view usage

- **Google 3D** map loads are counted in `api_usage` under `google3d` (cap `GOOGLE_3D_MONTHLY_LIMIT`, default 1000/month): `select * from api_usage where provider='google3d';` Also set a daily quota for Maps JavaScript API in Google Cloud (APIs & Services → Maps JavaScript API → Quotas) and keep the budget alert.
- **Mapbox** (fallback 3D view, search map, card thumbnails, smart search sessions via the Search Box API): map loads + Static Images requests, both with large free tiers; check account.mapbox.com.

## Email in development

Verification codes go to `.data/dev-mail.log` (and a line in the `npm run dev` terminal) until real email is set up:
```bash
tail -n 8 .data/dev-mail.log    # see the latest code
```
To send real email: buy a domain, verify it in Resend, set `RESEND_API_KEY` and `MAIL_FROM` in `.env.local` (and in Vercel). Production throws if they're missing, so codes never silently go nowhere.

## How listings stay current

- Searched areas refresh lazily when older than 24 h (see ARCHITECTURE.md).
- Missing listings are removed exactly when the fetch was complete (area under 1000 listings).
- In dense areas (e.g. Manhattan) a fetch is partial, so RentCast listings not reconfirmed for **30 days** are hidden. They come back if a later refresh sees them.
- Areas nobody searches never refresh and cost nothing.

## Known limitations

- **Straight-line distance** on cards; real time is the commute line (only for the 48 closest, logged-in).
- **Transit departure time** is estimated from longitude, so it can be off by an hour around daylight saving.
- **Dense areas** can't detect removals exactly (RentCast sorts by last-seen date, not distance).
- **RentCast has no listing URLs**, and many of its listings aren't on Zillow. "Find this listing online" runs a Google search for the exact street + unit (`findListingUrl` in `src/lib/format.ts`), which finds it on Realtor.com, StreetEasy, Zillow or the agent's site.
- **Some RentCast rows are odd**, e.g. a cheap "4 bd Single Family" that's really one room for rent.
- **"I have a car"** lives in the URL only; it isn't saved to the profile yet.
- **Walk to nearest stop, Walk Score** not implemented yet.
- **Realtime** listens to every refresh nationwide and filters by circle overlap in the browser. Fine now; per-region channels would scale better.
- **Spam limits are per account**, so someone with many accounts gets many allowances. Photo uploads have a size limit but no daily limit.
- **Hidden listings need you to review them.** The owner can't post or delete until you un-hide or remove it, and three fake accounts could cause that. Nothing alerts you yet: run the "Reported listings" query in DATABASE.md now and then.
- **Active listings can be bulk-downloaded** through the public Supabase API, including agent contact details.
- **The transit cap is shared**, so one heavy user could use up the month for everyone (it costs nothing extra).

## Before committing

```bash
git status --short | grep -E "\.env|\.data"   # must print nothing
npx tsc --noEmit && npm run lint
```

The repo is public: anything ever committed is visible forever in history. If a key is ever committed, revoke it at the provider and create a new one (deleting the file isn't enough).
