# Architecture

How a search turns into a page, and why things are built the way they are.

## Big picture

```
Browser ──► proxy.ts (refresh session cookie)
        ──► app/page.tsx (Server Component)
              ├─ getClaims()                       who is logged in (verified JWT)
              ├─ rpc search_listings               PostGIS search in Postgres
              ├─ getAreaStatus()                   is our copy of this area < 24 h old?
              └─ getCommutes()                     cache first, then Mapbox / Google
        ◄── HTML with listings + commutes
Browser: SearchResults (list + map) + LiveUpdates
              ├─ POST /api/refresh-area            only if the area is stale
              └─ Realtime channel "listings"       re-run the search when an overlapping area changes
```

Server code holds every secret key. The browser only ever gets the Supabase URL, the publishable key and the Mapbox public token.

## Three Supabase clients (`src/lib/supabase/`)

| File | Runs in | Key | Respects RLS? | Used for |
|---|---|---|---|---|
| `client.ts` | Browser | publishable | Yes | Login page, Realtime subscription |
| `server.ts` | Server | publishable + user's cookie | Yes, as that user | Page queries, auth checks |
| `admin.ts` | Server only | **secret** | **No** | Sync, refresh, commute cache writes, budget |

`admin.ts` must never be imported into a `"use client"` file. Even if it were, `SUPABASE_SECRET_KEY` has no `NEXT_PUBLIC_` prefix, so Next.js would not send it.

## Authentication

- **Email/password** and **Google OAuth** through Supabase Auth, PKCE flow.
- Both send the user back to `/auth/callback`, which calls `exchangeCodeForSession(code, flowId)` and redirects to `/` (or `/auth/error`).
- **`src/proxy.ts`** (Next 16's new name for middleware) runs on every non-static request and calls `getClaims()`, which refreshes an expiring session and writes the new cookie. Users stay logged in past the 1-hour access token.
- Always use `getClaims()` on the server (verifies the JWT signature), never trust `getSession()` for authorization.
- Sign-out is a POST (`/auth/signout`, 303 to `/login`) so a link or image can't log someone out.

## Search (step 4)

1. `SearchBar` autocompletes the address with Mapbox Geocoding v6 (debounced 300 ms, previous request cancelled with `AbortController`).
2. Submitting writes the search to the URL: `/?address=…&lat=…&lng=…&radius=3&maxPrice=4000&minBeds=1&car=0&sort=commute`. Refresh, back button and sharing all work.
3. `page.tsx` parses every URL value with range checks (`num(value, min, max)`): URL input is untrusted.
4. `search_listings()` (Postgres function, `security invoker` so RLS applies) uses `ST_DWithin` on the GIST-indexed `geography` column, filters price/beds, orders by `ST_Distance`, caps at 1000 rows.

Distance shown on cards is a **straight line**; the commute line underneath is the real route time.

## Map (step 3)

- `ListingsMap` creates the Mapbox map **once**; later searches only call `setData` on its sources and move the camera.
- Sources: `listings` (clustered GeoJSON), `office` (red point + 64-point circle polygon of the radius).
- Popups are built with `document.createElement` + `textContent` (never `innerHTML`) and links are allowed only if they start with `http(s)://`, because listing text comes from a third party (XSS).
- Mapbox's CSS forces `position: relative` on the map container, so the map div sits inside an `absolute inset-0` wrapper (otherwise height is 0 and the map is blank).
- When RentCast has an **MLS number** (about 16% of listings), the search adds it, which pins down the exact listing. The contact card also shows **"Listed by agent · brokerage"** and an **"Agent's website"** (or **"Brokerage website"**) link: those are the agent's profile or company homepage, never the listing itself, so the label says so. Websites from RentCast go through `safeWebsite` (https only, no `javascript:`, no `user:pass@`).
- "Find this listing online" opens a Google search for the exact street address + unit (`findListingUrl`), because RentCast doesn't provide listing URLs. A Zillow link was used before, but when the listing isn't on Zillow, Zillow silently opens a **different unit** or even a different city (seen: Unit 841 -> #2-252; an Indianapolis address -> Manhattan rentals).

## Commute times (step 5)

`src/lib/commute/getCommutes.ts`:

1. Modes: no car → `transit` + `walk`; car → `drive` + `walk`.
2. Only the **48 closest** results, and only for **logged-in** users (stops anyone from scripting searches to run up the API bill).
3. Office coordinates are **rounded to 3 decimals (~110 m)** so coworkers at the same building share cache rows. The route is computed to the rounded point so cache keys match exactly.
4. Read `commute_cache` rows newer than **30 days**.
5. For what's missing, call in batches (**matrix** requests: many origins, one destination):
   - Mapbox Matrix (drive/walk/bike): 24 homes + office per request
   - Google Compute Route Matrix (transit): up to 100 homes per request, departure = **next weekday 8:30am** at the office (time zone estimated as `round(lng / 15)` hours)
6. Save every answer, including **"no route" (NULL minutes)** so we never pay to ask again.
7. A provider failing (missing key, quota, outage) is logged and skipped: the page still shows listings and the other modes.

Sorting with `sort=commute`: fastest primary-mode time first; listings without a time keep distance order after them.

## Live listings (step 5+)

Goal: rented listings disappear and new ones appear without a reload.

**Stale-while-revalidate:**
1. The page renders immediately from the database.
2. `getAreaStatus()` asks Postgres if an area fetched in the last 24 h covers the whole search circle (`fresh` / `busy` / `stale`). This costs no API request.
3. If stale and the user is logged in, `LiveUpdates` POSTs `/api/refresh-area`.
4. `refreshArea()`:
   - `begin_area_refresh()`: check + claim the area in one locked step (advisory lock) so two simultaneous searches don't both spend requests
   - `syncArea()` with `beforeRequest` → `claim_api_request()` before **each** page (atomic budget check, hard stop at the monthly limit)
   - upsert listings, mark missing ones removed **only if the list was complete**, run the 30-day expiry
   - **broadcast one message** `area_refreshed {refreshId, lat, lng, radiusM}` on Realtime channel `listings` via `httpSend`
5. Every open page whose search circle overlaps calls `router.refresh()`, which re-runs the server search (and commutes for new listings). The triggering page ignores its own `refreshId`.

Why one broadcast instead of Postgres row changes: a refresh touches hundreds of rows; pushing each would flood browsers and hit Realtime rate limits. Also RLS hides rows once they're `removed`, so row-level change events wouldn't reach viewers anyway.

**Lazy, not scheduled:** areas refresh only when someone searches them, at most once per 24 h. No one searching = no cost. A nightly job would spend the 50/month budget on areas nobody looks at.

## Sublets (step 6a)

Pages: `/sublets/new` (post), `/listings/[id]` (details, any listing), `/my-listings` (your posts). Actions live in `src/app/sublets/actions.ts` (Server Actions).

**Posting flow** (`SubletForm`):
1. The browser generates the listing id (`crypto.randomUUID()`).
2. Each photo is resized to max 1600 px and re-encoded as JPEG on a canvas. This shrinks it and **strips EXIF metadata, including GPS location**.
3. Photos upload **directly from the browser to Supabase Storage** at `<user id>/<listing id>/<n>.jpg`. Storage rules only allow your own folder. (Server Actions have a 1 MB body limit, and routing photos through our server would waste bandwidth.)
4. `createSublet()` re-validates every field on the server, checks every photo path is inside `<your id>/<this listing id>/`, inserts the listing (as the user, so RLS applies) and the photo rows.
5. If anything fails, the browser deletes the photos it uploaded (no orphaned files).
6. A broadcast (`broadcastAreaChanged`, 300 m around the listing) makes open maps show the new pin live.

**Managing:** `setSubletStatus()` (rented / active) and `deleteSublet()` (removes the photo files, then the row; related rows cascade). Both filter by `owner_id` in the query as well as relying on RLS, and both broadcast so maps update live. Delete uses a two-click confirm in the UI.

**Search:** sublets come back from `search_listings` like any listing, with a purple "Sublet" badge, dates, cover photo, and a "Sublets only" filter (`?sublets=1`). Commute times work the same way.

**Images:** `next/image` only loads from our bucket (`images.remotePatterns` in `next.config.ts`).

**Why every Server Action re-checks everything:** a Server Action is a public POST endpoint. Anyone can call it directly with any arguments, so the form's checks are only for convenience.

## Messaging (step 6b)

Pages: `/messages` (inbox), `/messages/[id]` (chat). Actions in `src/app/messages/actions.ts`.

- **Start:** "Message the poster" on a sublet's page is a plain `<form>` calling `startConversation(listingId)`. It reuses the existing conversation (one per renter per listing) or creates one, then redirects to it. RLS insists `owner_id` is the listing's real owner.
- **Send:** `sendMessage()` trims and length-checks the text, inserts it as the current user (RLS: you must be in the conversation, sending as yourself), and marks the conversation read for the sender.
- **Live:** `ChatThread` subscribes to Realtime `postgres_changes` (INSERT on `messages`, filter `conversation_id=eq.<id>`). Realtime evaluates the messages RLS policy **for each listener**, so only the two participants receive a message. `supabase.realtime.setAuth()` runs first so Realtime knows which user is listening. Messages are de-duplicated by id (the sender gets both the action's result and the live event).
- **Unread:** `conversation_reads` stores each user's "read up to" time. Opening a chat or receiving a message while it's open marks it read. `UnreadBadge` in the header shows `unread_conversation_count()` and re-counts when a message from someone else arrives (live, same RLS filtering).
- **Privacy:** emails and phone numbers are never shown; people talk inside the app. Message text is rendered as plain text (React escaping), never HTML.

Broadcast vs postgres_changes: listing refreshes use **broadcast** (one message for hundreds of rows, public data). Messages use **postgres_changes** because each row is private and RLS must decide who receives it.

## Contacting a listing (one Contact section for every listing)

Every listing page has a `#contact` section; map popups have a **Contact** / **Message** button that jumps to it. What it shows:

| Listing | Contact method |
|---|---|
| Sublet (poster is a user) | In-app chat (messaging above) |
| Agent with a valid email | `EmailComposer`: write the email in the app (pre-filled template), then **Open in email app** (`mailto:`), **Open in Gmail**, or **Copy**. Sent from the user's own email; we never see or store it. |
| Agent with a valid phone | Call (`tel:`) / Text (`sms:`) |
| No contact details (~85% of RentCast listings) | Find this listing online (web search for the exact address + unit) |

**Protections (`src/lib/contact.ts`, `EmailComposer`, `SafetyTips`, `ReportButton`):**
1. **Outside data is checked before it becomes a link.** `safeEmail()` accepts one plain address only (no `?`, `&`, `,`, `;`, spaces), so data like `agent@x.com?bcc=evil@e.com` can't silently copy a stranger. `safePhone()` accepts only US numbers. Subject and body are `encodeURIComponent`-encoded (CRLF line breaks), so typed text can't add recipients either. Failing values just don't get a button.
2. **Disclosure:** "This opens your own email app. The agent will see your email address." Calling/texting notes the same for phone numbers. Nothing personal is auto-inserted except the user's first name in the sign-off.
3. **Scam checklist** shown before any contact; email requires ticking "I've read the safety tips".
4. **Report this listing** (login required, one per user per listing, reasons + details). Three different reporters hide it automatically via `listings.hidden`.
5. Popups no longer show raw emails/phones, so every contact path goes through 1 to 3.

Planned upgrade: an **email relay** (send from our domain, replies come back into the in-app inbox, user's address hidden). Needs a domain + email service; the composer UI stays the same.

## UI and design system

The look ("direction E") came from a design canvas comparing photo-first, commute-first and compare-first layouts: warm, photo-friendly cards with the filters and detail needed to compare places.

All colors are **tokens** in `src/app/globals.css`: `--background`, `--foreground` (navy #14213d), `--surface`, `--card`, `--border`, `--muted`, `--brand` (evergreen #0b6e4f), `--brand-soft`, `--brand-ink`, `--warn`, `--on-brand` (text on a green button). Tailwind exposes them as `bg-surface`, `text-muted`, `bg-brand`, `text-on-brand`, etc. The map can't read CSS variables, so `ListingsMap.tsx` repeats `BRAND` and `INK`.

- **Always light.** The page stays white even when the device is in dark mode (photos and maps read best on white); `color-scheme: light` keeps form controls light too.
- **No emoji in the UI.** Icons are small SVG line icons in `Icons.tsx`; ratings use SVG stars (`Stars.tsx`).
- **Reviews** read like a comment thread: a plain "Lived here? Write a review" box on top that opens up (stars, move-in/out, Post) once you start typing; new reviews appear first, yours on top.
- **Fonts:** Plus Jakarta Sans (body) and Bricolage Grotesque (display: logo, headlines, prices; class `display`). Loaded with `next/font` in `layout.tsx`.
- **Logo:** lowercase "apartment**insider**" (one smooth shape, the bold half carries the meaning) next to a house inside a dashed **commute ring**, the same ring the map draws around your office. `Logo.tsx`, favicon `src/app/icon.svg`.
- **Shared classes:** `btn` + `btn-primary | btn-secondary | btn-ghost | btn-danger`, `btn-sm | btn-lg`, `input`, `label`, `hint`, `card`, `link`, `badge`, `badge-sublet`, `chip`, `display`, `map-thumb`.
- **Header:** logo, the **pill search** (office, internship dates, budget, distance) in the middle on wide screens, own row on smaller ones; Post your place, Messages, account menu (never the email).
- **Search page:** filter sidebar (wide screens) or drawer (smaller) | list | map.
  - Sidebar filters run **in the browser on the loaded results** (no API calls), with **faceted counts**: each option's count = listings passing every *other* group + that option. Inside a group options are OR, across groups AND. Transit vs car is a new search (URL), since it changes which commute times are fetched.
  - Sort (fastest, closest, cheapest, top rated) is client-side too.
  - Cards link to the listing; hovering a card rings its pin on the map. Listings without photos show a street-grid "map" with a pin and "No photos yet".
  - **Fits your internship** (`src/lib/fit.ts`): with `from`/`to` dates in the URL, sublets get a bar (outline = internship, fill = availability) and a note: covers your whole stay / misses your first N weeks / ends N weeks early / not free. Agent listings never state lease length, so they get one tip above the list instead of a bar each.
- **Landing page** for logged-out visitors: headline over faint commute rings, big search, three features, "post your place" band.
- **Listing page:** photo mosaic or Mapbox Static map, sticky contact card.

## Listing intro: 3D view of the block

RentCast listings have no photos. Licensed photo sources (MLS feeds via Bridge Interactive, ATTOM, CoreLogic) need business approval or enterprise contracts, and copying photos from listing sites (scraping, Open Graph images, link-preview services like Microlink) would infringe copyright and their terms. Tried and dropped: Google Street View (looked bad) and Google Aerial View videos (US-only, one building at a time, billed per view).

**Primary: Google Photorealistic 3D Maps** (`Google3D.tsx`): photo-textured 3D buildings, slowly circling the listing (`flyCameraAround`), with a 3D marker.
- Loaded in the browser by `src/lib/googleMaps.ts` with a **separate browser key** (`NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY`), restricted to our website + Maps JavaScript API only. The server key (Routes) never reaches the browser.
- Billed per **map load** (Immersive Maps SKU); dragging/zooming afterwards is free. The listing page (server) counts each render with `claim_api_request('google3d', GOOGLE_3D_MONTHLY_LIMIT)` (default 1000/month); over the cap the page renders Mapbox instead. Also set a daily quota on Maps JavaScript API in Google Cloud.
- Same behavior rules: orbit stops on first touch/click/wheel, none with "reduce motion", paused off screen.
- Google's terms: no Mapbox map on the same screen, so Mapbox appears only instead of it.

**Fallback: Mapbox 3D** (`Building3D.tsx`), used when there's no browser key, the cap is reached, or Google fails (script blocked, key refused via `gm_authFailure`):
- Standard style, realistic config (`REALISTIC`: facades/windows where Mapbox has data, stone buildings, natural parks/water), listing building highlighted evergreen (`buildings` featureset + `setFeatureState({select:true})`), navy pin kept visible (`occludedOpacity: 1`).
- Orbit via `requestAnimationFrame` + `setBearing`; scroll zoom off, two-finger gestures on phones. Live satellite ground was tried but Mapbox returned 429 for raster satellite tiles on this account.

Search cards without photos use small unlabeled **satellite thumbnails** (`satelliteUrl` in `src/lib/staticMap.ts`); their Mapbox credit is a line under the list.

## Reviews and student verification (step 7)

**Reviews are per building.** A unit's listing disappears when it's rented, but the building stays. `building_reviews()` returns every review of any listing within **15 m** (units in one building share a map point), so reviews survive listings and new listings in the same building start with history. Cards show the building average (`building_ratings()`).
Rules (`src/app/reviews/actions.ts` + RLS): logged in, 1 to 5 stars, 20 to 2000 characters, move-in date in the past, one review per listing (editing replaces it), never your own listing. Verified students' reviews are listed first with a 🎓 badge. We can't prove someone stayed somewhere; verification + one-per-account + reporting are the realistic defenses.

**.edu verification** (`/account`, `src/app/account/actions.ts`):
1. User enters a school email (must end in `.edu`; one school email per account, enforced by `edu_verified_emails`).
2. Server generates a 6-digit code with `crypto.randomInt`, stores only an **HMAC** of it (keyed with the server secret), expires in 10 min, max 5 wrong tries, max 1 code/minute and 5/day.
3. `sendMail()` (`src/lib/mailer.ts`) sends it. **Without `RESEND_API_KEY` + `MAIL_FROM`, development writes the email to `.data/dev-mail.log`** (git-ignored); production refuses to run without real email.
4. Code is compared in constant time (`timingSafeEqual`). On success the server (secret key) sets `edu_verified`, `school_domain`; users can't set these themselves (no column grant).
5. The badge shows the school domain, never the email: on reviews, sublet poster info, and chat headers.

**Account page** also saves name and "I have a car" (`profiles.has_car`), which becomes the search default when the URL doesn't say `car=`.

## Security model (summary)

- RLS on every table plus explicit GRANTs (two layers). See DATABASE.md.
- Server-only functions have `execute` revoked from `public, anon, authenticated`.
- Server Actions (`sublets/actions.ts`): check login, validate every field, scope every query to the owner.
- User text (descriptions) is rendered as plain text by React, never as HTML.
- `/api/refresh-area`: requires JSON content type (blocks cross-site form posts), requires login, validates numbers, hides internal errors.
- Secrets only in `.env.local` / host env vars; `.data/` (licensed RentCast data) is git-ignored.
- Browser protections (`next.config.ts` headers): no other site can frame our pages, no file-type guessing, only our domain is sent as referrer, no camera/mic/location access.
- Verification codes: tries and sends are counted in one database statement, so simultaneous requests can't get past the limits.
- Spam: daily per-person limits enforced by database triggers (`daily_actions`), so calling the API directly can't skip them. `src/lib/limits.ts` turns refusals into readable messages. Owners of a hidden listing can't post, or delete it, until it's reviewed.
- Paid APIs: database-enforced monthly budgets for RentCast, Google transit and Google 3D, Google quota + budget alert, commute lookups capped and login-only.

## Key decisions

| Decision | Why |
|---|---|
| Supabase over MongoDB | Relational data (users, listings, reviews, messages), PostGIS for geo search, RLS, built-in auth/realtime |
| RentCast for listings | Licensed API; scraping Zillow/StreetEasy breaks their terms and breaks often |
| Nationwide, tested on NYC/SF/Seattle/Chicago/Austin | Interns go to big cities |
| Mapbox for drive/walk + Google for transit | Mapbox has no transit; Google has transit; Mapbox's free tier is larger |
| Search state in the URL | Shareable, bookmarkable, survives refresh |
| Postgres functions for search and budget | Filtering/sorting near the data with indexes; atomic counters can't overshoot |
| Show contact info when present + link out | Only about 13% of RentCast listings include agent contact details |

## Smart search (company or address)

The office box (`SearchBar`, `HeroSearch`) uses `AddressInput` with `smart`, which calls the **Mapbox Search Box API** instead of the Geocoding API, so it also finds companies and places by name ("Google Kirkland", "Goldman Sachs New York").
- `/suggest` while typing (debounced 300 ms, previous request aborted), then `/retrieve` for the chosen suggestion's coordinates. Pressing Enter without picking uses the first suggestion.
- Both calls share a **session token** (`crypto.randomUUID()`), and Mapbox bills one *session* per typing + pick (free tier, then per 1,000 sessions). The token resets after each pick.
- The saved label is "Company, full address", so the URL and box show both.
- **Typo backup:** "salesforce indanapolis" returns no company because the city is misspelled. When the first search has no company result and 2+ words, the last 1-2 words are treated as the city, the Geocoding API fixes the spelling ("indanapolis" -> Indianapolis), and the company name is searched near that city, keeping only results in that city. The dropdown then says **"Showing results for salesforce Indianapolis"** so the user sees what was changed (only when the spelling actually changed).
- **Non-offices filtered out:** lockers, parking garages, ATMs, chargers, pickup points (`NOT_AN_OFFICE`), so "amazon seattle" shows offices, not Amazon Lockers.
- Mapbox's data can be imperfect (it lists Salesforce Tower Indianapolis with the San Francisco street address, though the coordinates are right). We use the coordinates, so search still centers correctly.
- The sublet form keeps the plain Geocoding mode: a sublet needs a real street address, not a business.
