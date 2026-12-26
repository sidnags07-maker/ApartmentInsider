# ApartmentInsider

Find short-term housing near your internship or new job, ranked by your **real commute**, not just distance.

Interns and new hires usually need a place for 3 to 6 months in a city they don't know. ApartmentInsider lets you type your office address and shows rentals around it with the commute time by transit, car or on foot, your budget and bedroom filters, and the listing agent's contact details when available. Listings stay current on their own: when you search an area, the app refreshes it if its copy is old, and every open map updates live.

> **Status:** all 7 planned steps are built; next up is deployment (see [Roadmap](#roadmap)).

## Features

- **Smart search**: type a company and city ("Goldman Sachs New York", "Microsoft Redmond") or an address (Mapbox Search Box API), plus radius, max rent, bedrooms
- **Commute times**: transit (Google Routes), driving and walking (Mapbox Matrix), cached in the database
- **"I have a car" toggle**: ranks by drive time instead of transit time
- **Map + list**: clustered pins, your office and search circle, click a card to open its pin and vice versa
- **Live listings**: an area is refreshed from RentCast when searched and older than 24 h; rented listings disappear and new ones appear without reloading, for everyone viewing that area
- **Post a sublet**: address autocomplete, dates, furnished, up to 8 photos (resized and stripped of GPS data in the browser), shows up live on everyone's map
- **Listing pages and "My listings"**: details, photo gallery, mark as rented, delete
- **Messaging**: renters chat with sublet posters inside the app; messages arrive live, unread badge in the header, emails and phones stay private
- **One Contact button on every listing**: in-app chat for sublets, an email composer for agent listings (sends from your own email app), Call/Text, or "Find this listing online" (web search for the exact address + unit), with a scam-safety checklist and strict checks on outside contact data
- **Report a listing**: three reports from different users hide it automatically
- **Reviews from past renters**, shared by every unit in the same building (PostGIS, 15 m), star ratings on search cards
- **Verified student label**: verify a .edu email with a 6-digit code (hashed, rate-limited, one email per account); shown on reviews, sublets and chats
- **Account page**: name, "I have a car" default, verification
- **Polished, responsive UI**: landing page, evergreen + navy design system (always light), filter sidebar with live counts, phone layout with a list/map toggle
- **"Fits your internship"**: enter your dates and each sublet shows whether it covers your whole stay
- **Accounts**: email/password and Google sign-in (Supabase Auth)
- **Shareable searches**: the whole search lives in the URL
- **Cost guards**: monthly API budget enforced in the database, commute lookups only for logged-in users

## Tech stack

| Part | Choice |
|---|---|
| Framework | Next.js 16 (App Router, TypeScript, Turbopack), React 19, Tailwind CSS 4 |
| Database | Supabase Postgres + **PostGIS** (geography points, GIST index, `ST_DWithin`) |
| Auth | Supabase Auth (email + Google OAuth, PKCE, cookies via `@supabase/ssr`) |
| Live updates | Supabase Realtime (broadcast) |
| Listings | RentCast API (long-term rental listings) |
| Maps, geocoding, drive/walk times | Mapbox GL JS, Geocoding v6, Matrix API |
| Transit times | Google Routes API (Compute Route Matrix) |

## Quick start

You need Node 20+ and the accounts/keys listed in [docs/SETUP.md](docs/SETUP.md).

```bash
npm install
cp .env.example .env.local      # then fill in the values (never commit this file)
# run every file in supabase/migrations/ in order, in the Supabase SQL Editor
npm run dev                     # http://localhost:3000
```

Load some listings without spending API requests (if you have a saved file):

```bash
npm run sync -- --file .data/rentcast_nyc.json --lat 40.7549 --lng=-73.9840 --radius 5
```

Or just log in and search an office address: the app fetches that area from RentCast automatically.

Create test data (a test user + sample sublet, for trying messaging):

```bash
npm run seed
```

## Documentation

| Doc | What's in it |
|---|---|
| [docs/SETUP.md](docs/SETUP.md) | Setting everything up from zero: every account, key, dashboard setting and migration |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | How it works: request flow, search, commutes, caching, live refresh, design decisions |
| [docs/DATABASE.md](docs/DATABASE.md) | Every table, function, security rule and migration |
| [docs/OPERATIONS.md](docs/OPERATIONS.md) | API budgets and costs, the sync script, checking usage, known limitations |
| [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md) | Errors we've hit and how they were fixed |
| [PLAN.md](PLAN.md) | The original product plan and build order |

## Project structure

```
src/
  app/
    page.tsx                  Home: reads the search from the URL, runs it, renders results
    login/page.tsx            Email + Google sign-in / sign-up
    auth/callback/route.ts    Finishes sign-in (exchanges the code for a session)
    auth/signout/route.ts     POST: signs out
    auth/error/page.tsx       Shown when sign-in fails
    api/refresh-area/route.ts POST: refresh an area's listings from RentCast
    sublets/new/page.tsx      Post a sublet
    sublets/actions.ts        Server Actions: create, mark rented/active, delete
    listings/[id]/page.tsx    Listing details (any listing)
    my-listings/page.tsx      Your posted sublets
    messages/page.tsx         Inbox
    messages/[id]/page.tsx    One conversation
    messages/actions.ts       Server Actions: start conversation, send, mark read
    listings/actions.ts       Server Action: report a listing
    reviews/actions.ts        Server Actions: save / delete your review
    account/page.tsx          Profile + student verification
    account/actions.ts        Server Actions: save profile, send + verify .edu code
  components/
    SearchBar.tsx             Address autocomplete + filters, writes the search to the URL
    SearchResults.tsx         List + map side by side, shared selection
    ListingsMap.tsx           Mapbox map: clusters, office circle, popups
    LiveUpdates.tsx           Starts refreshes, listens for live updates, status line
    SiteHeader.tsx            Top bar + nav on every page
    AddressInput.tsx          Mapbox address autocomplete (search bar + sublet form)
    SubletForm.tsx            Sublet form, photo resize + upload
    OwnerControls.tsx         Mark rented / delete buttons
    ChatThread.tsx            Live chat window
    UnreadBadge.tsx           Header "Messages" link with live unread count
    MessageButton.tsx         "Message the poster" form
    EmailComposer.tsx         Write an email to an agent, open it in your email app
    SafetyTips.tsx            Rental-scam checklist
    ReportButton.tsx          Report this listing
    Reviews.tsx               Building reviews + average (Server Component)
    ReviewForm.tsx            Write / edit / delete your review
    Stars.tsx, VerifiedBadge.tsx
    Landing.tsx, HeroSearch.tsx Logged-out landing page + big search box
    Logo.tsx, Icons.tsx, EmptyState.tsx, UserMenu.tsx, LoginForm.tsx
    AccountForms.tsx          Profile form + .edu verification form
  lib/
    supabase/                 client.ts (browser), server.ts (server, user's session), admin.ts (secret key)
    rentcast/                 client.ts (API), mapListing.ts, sync.ts (upsert), refresh.ts (on-demand)
    commute/                  mapbox.ts, google.ts, getCommutes.ts (cache-first), types.ts
    live.ts                   Realtime channel names + circle overlap helper
    broadcast.ts              Server: send "area changed" to open maps
    photos.ts                 Storage path -> public URL
    messages.ts               Message type + limits shared by server and client
    contact.ts                Strict email/phone checks, safe mailto/Gmail links
    mailer.ts                 Sends email (Resend), or writes to .data/dev-mail.log in development
    format.ts                 Display helpers ($5.2k, 0.8 mi, 1h 12m)
  proxy.ts                    Runs on every request: refreshes the login session cookie
scripts/sync-rentcast.ts      Manual RentCast sync (npm run sync)
scripts/seed.ts               Test user + sample sublet, reply as them (npm run seed)
supabase/migrations/          Database schema, in order
```

## Roadmap

1. [x] Next.js + Supabase + login (email, Google)
2. [x] Database tables, PostGIS, row-level security
3. [x] RentCast listings + map
4. [x] Search by office with PostGIS
5. [x] Commute times + caching, live listing refresh
6. [x] User-posted sublets, photos, messaging
7. [x] Reviews and .edu verification

## Data and terms

Listing data comes from RentCast and stays in our database; saved raw API responses (`.data/`) are never committed. The "Find this listing online" button only opens a web search for the address; nothing is scraped.
