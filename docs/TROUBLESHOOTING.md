# Troubleshooting

Every problem we actually hit while building, with the cause and the fix.

## Listing shows the Mapbox 3D view instead of Google's photorealistic one
Browser console says `Google 3D unavailable, using Mapbox` or Google logs a key error:
- `NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY` missing: add it and **restart** `npm run dev` (NEXT_PUBLIC_ values are baked in at start).
- `RefererNotAllowedMapError`: add your site (`http://localhost:3000/*`, later the real domain) under the key's *Website* restrictions.
- `ApiNotActivatedMapError` / `ApiTargetBlockedMapError`: enable **Maps JavaScript API** and allow it in the key's API restrictions.
- Monthly cap reached: `select * from api_usage where provider='google3d'`.

## Listing 3D view is blank or gray (Mapbox fallback)
- Check `NEXT_PUBLIC_MAPBOX_TOKEN` (the search map would be broken too).
- Needs WebGL; very old browsers or disabled hardware acceleration show a blank box.
- No green building, only a pin: Mapbox has no building outline there (common outside big cities). Expected.

## Header says "Account" with a "?" avatar
That account has no name (older email sign-ups weren't asked for one). Set it in **Account → Name**. New email sign-ups are asked for a name.

## Setup and keys

**App can't connect to Supabase / env values look wrong**
`.env.local` was missing, or values had a **leading space** from pasting (`KEY= value`).
Fix: create it from `.env.example`; remove spaces after `=`. Check without printing secrets:
```bash
grep -E '^[A-Z_]+= ' .env.local | cut -d= -f1    # lists keys that start with a space
```
Restart `npm run dev` if a value still seems stale.

**Google sign-in: "Unsupported provider: missing OAuth secret"**
The Client Secret wasn't saved in Supabase → Authentication → Providers → Google. Paste it and click Save.

**Google sign-in redirects to an error page**
The Google client's Authorized redirect URI must be exactly `https://<project-ref>.supabase.co/auth/v1/callback`, and Supabase's Redirect URLs must include `http://localhost:3000/auth/callback`.

## Database

**`42501 permission denied` using the secret key**
This project doesn't grant tables to `service_role` automatically. Run migration 002 (`service_role_grants`). New tables need `grant all ... to service_role` too.

**`Could not find the 'X' column of 'listings' in the schema cache`**
A migration didn't actually run (or the REST API hasn't reloaded). Re-run the migration and check for "Success"; it ends with `notify pgrst, 'reload schema'`.

**`Couldn't load listings: Could not find the function public.search_listings`**
Migration 005 hasn't been run.

**Logged-out REST calls return 401 for some tables**
Expected: only listings, photos, reviews and commute_cache are public. Profiles, workplaces, saved listings and messages need login.

## RentCast

**`403 billing/subscription-inactive`**
No active plan. Activate the free Developer plan in the RentCast dashboard.

**"Monthly RentCast limit reached" / list says "monthly update limit reached"**
The `api_usage` counter hit the limit. The app keeps showing saved listings. Wait for the 1st, raise `RENTCAST_MONTHLY_LIMIT` (stay under your plan), or upgrade RentCast.

**Sync script: `Top-level await is currently not supported with the "cjs" output format`**
tsx runs scripts as CommonJS; wrap the code in `async function main()`.

**Sync script treats the longitude as a flag**
Write `--lng=-73.9840` (with `=`).

## Map and UI

**Map is blank but the listing count shows**
Mapbox's CSS sets `position: relative` on the map container, overriding `absolute inset-0`, so its height is 0. Keep the map `div` inside an `absolute inset-0` wrapper with `h-full w-full`.

**TypeScript: cannot find namespace `GeoJSON`**
Mapbox's types use the global `GeoJSON` namespace. `@types/geojson` is installed and `tsconfig.json` has `"allowUmdGlobalAccess": true`.

**Address autocomplete picks the wrong city (e.g. Brooklyn instead of Manhattan)**
Expected for ambiguous addresses; pick from the suggestion list. Results are biased to the user's location (`proximity=ip`).

## Sublets and messaging

**Build error: a "use server" file can only export async functions**
Constants and types used by both a Server Action file and client code go in a normal module (e.g. `src/lib/messages.ts`), not in the `"use server"` file.

**Supabase warns "this query may destroy data" on a migration**
It appears whenever a script contains `drop`. Check what is dropped: `drop function` / `drop policy` followed by a matching `create` is a normal replacement. `drop table` or `delete from` without `where` destroys data.

**Chat says "Connecting…" forever / messages only appear after refresh**
Migration 009 adds `messages` to the Realtime publication; make sure it ran. Realtime must get the user's token (`supabase.realtime.setAuth()`), otherwise RLS treats the listener as anonymous and sends nothing.

**`cannot insert a non-DEFAULT value into column "lat"`**
`lat`/`lng` are generated from `location` by the database. Write only `location` (`SRID=4326;POINT(lng lat)`).

**Photo upload fails with a policy error**
Uploads must go to `<your user id>/<listing id>/...` in the `listing-photos` bucket, max 5 MB, JPEG/PNG/WebP (migration 008).

## Commutes

**Next.js dev overlay: `Commute lookup failed (transit): "Missing GOOGLE_MAPS_API_KEY"`**
Add the key to `.env.local`. Until then listings and walk/drive times still work.

**Transit times missing but no error**
Google quota reached for the day, or no transit route ("no route" is cached for 30 days). Check Routes API → Quotas.

**Commute times don't show at all**
They only load for logged-in users, only with an office address searched, only for the 48 closest results.

## Live updates

**Status line stuck on "Someone else is refreshing this area"**
Another refresh claimed it within the last 2 minutes. It updates when that finishes; claims expire after 2 minutes if a refresh crashed.

**Other open maps don't update**
Check Supabase → Realtime settings still allow public channels. The server sends via `channel.httpSend` on channel `listings`, event `area_refreshed`.

**Listing count jumped without me refreshing**
Probably correct: a search somewhere overlapping your area triggered a refresh (for example a 10-mile search), and your page reloaded its results live.

## "Commute lookup failed (walk): Mapbox matrix 422 ... minimum number of matrix elements is 2"
Happened when only **one** listing in an area still needed a commute time: 1 home x 1 office = 1 element, and Mapbox Matrix requires at least 2. Fix (`src/lib/commute/mapbox.ts`): with a single home, also request office -> office as a second destination and ignore it.

## "Contact on Zillow" opened a different home
RentCast listings often aren't on Zillow. Zillow's address link (`/homes/<address>_rb/`) then silently redirects to the closest thing it has: another unit in the building, or a random search page. Replaced with "Find this listing online", a Google search for the exact street + unit (`findListingUrl`).

## "permission denied for table listings" when saving a sublet
Users may only write the `listings` columns granted in migration 013. If the sublet form gets a new field, add that column to the `grant insert (...)` in a new migration. The same goes for `grant update (...)` if editing is added.

## "You've reached today's limit" while testing
Daily limits reset at midnight UTC. To reset yours now: `delete from daily_actions where user_id = '<your id>';`

## Transit times missing, or .edu codes fail with "Couldn't create a code"
Migration 013 may not have run (the server log says the function can't be found). If only transit is missing, the monthly cap may be reached: `select * from api_usage where provider = 'google_transit';`

## Google keys: which restriction goes on which key
Two Google keys, set up differently. Mixing them up breaks things:

| Key | Application restrictions | API restrictions |
|---|---|---|
| `GOOGLE_MAPS_API_KEY` (server, transit times) | **None** (server calls come from no website, so a Websites restriction makes Google answer `ACCESS_DENIED`) | **Routes API** only |
| `NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY` (3D view) | **Websites**: `http://localhost:3000/*`, `https://apartment-insider.vercel.app/*` | **Maps JavaScript API** only |

How to test the browser key is really locked: load a normal 2D Google map with it from an address NOT on the list (e.g. a page served on `127.0.0.1:8765`). It must fail with `RefererNotAllowedMapError`. Don't test with the 3D map: it doesn't report key errors to the page, so even a fake key looks "accepted".
