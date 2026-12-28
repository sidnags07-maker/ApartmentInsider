# Setup from zero

Everything needed to get ApartmentInsider running on a new machine or a new Supabase project. Do the sections in order.

## 0. Prerequisites

- Node.js 20+ and npm
- Git
- Accounts: Supabase, Google Cloud, RentCast, Mapbox (all have free tiers; only Google needs a card)

```bash
git clone https://github.com/sidnags07-maker/ApartmentInsider.git
cd ApartmentInsider
npm install
cp .env.example .env.local
```

`.env.local` holds every key. It is ignored by git (`.env*` in `.gitignore`). **Never commit it, never paste its values into chats or issues.**

## 1. Environment variables

| Variable | Where it comes from | Secret? |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Project Settings → Data API → Project URL | No (sent to the browser) |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase → Project Settings → API Keys → Publishable key (`sb_publishable_...`) | No (safe in the browser because of RLS) |
| `SUPABASE_SECRET_KEY` | Supabase → Project Settings → API Keys → Secret key (`sb_secret_...`) | **Yes.** Skips all security rules. Server only. |
| `RENTCAST_API_KEY` | RentCast dashboard → API → API Keys | **Yes** |
| `NEXT_PUBLIC_MAPBOX_TOKEN` | Mapbox → Account → Tokens → Default public token (`pk.`) | No (public tokens are made for browsers) |
| `NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY` | Google Cloud → Credentials → **a second API key** for the photorealistic 3D listing view. Restrict it: *Application restrictions* = Websites → `http://localhost:3000/*` (add the real domain at deploy); *API restrictions* = **Maps JavaScript API** only. Optional: without it listings use the Mapbox 3D view. | No (browser key, locked to your site) |
| `GOOGLE_TRANSIT_MONTHLY_LIMIT` | Optional. Max transit lookups (home-office pairs) per month (default 9000); after that, listings show without a transit time. | No |
| `GOOGLE_3D_MONTHLY_LIMIT` | Optional. Max Google 3D map loads per month (default 1000); after that, Mapbox 3D. | No |
| `GOOGLE_MAPS_API_KEY` | Google Cloud → Credentials (see section 6) | **Yes** |
| `RESEND_API_KEY`, `MAIL_FROM` | Optional. Real email sending (verification codes). Needs a domain verified in Resend. Without them, development writes emails to `.data/dev-mail.log`. | **Key: yes** |
| `RENTCAST_MONTHLY_LIMIT` | Optional. How many RentCast requests the app may spend per month (default 40) | No |

Rule: **only variables starting with `NEXT_PUBLIC_` reach the browser.** Secret keys must never get that prefix.

Write values with no spaces or quotes: `KEY=value`. (Pasting often adds a leading space; see TROUBLESHOOTING.)

## 2. Supabase project

1. Create a project at supabase.com. Save the database password somewhere safe (password manager).
2. Copy the Project URL, publishable key and secret key into `.env.local` (table above).
3. **Run the migrations.** Open SQL Editor → New snippet, paste each file from `supabase/migrations/` **in filename order**, and click Run:

   | # | File | What it does |
   |---|---|---|
   | 001 | `20261224000000_init.sql` | PostGIS, all core tables, indexes, grants, row-level security |
   | 002 | `20261225000000_service_role_grants.sql` | Lets the server (secret key) read/write all tables |
   | 003 | `20261225010000_rentcast_sync.sql` | Extra listing columns, `rentcast_areas`, stale-listing function |
   | 004 | `20261225020000_listing_lat_lng.sql` | Generated `lat`/`lng` columns |
   | 005 | `20261225030000_search_listings.sql` | `search_listings()` PostGIS search |
   | 006 | `20261225040000_commute_no_route.sql` | Cache "no route found" commute answers |
   | 007 | `20261225050000_live_refresh.sql` | API budget counter, area freshness + lock, expiry |
   | 008 | `20261226000000_sublets.sql` | Sublet description, `listing-photos` storage bucket + rules, new `search_listings` |
   | 009 | `20261226010000_messaging.sql` | Inbox order, read tracking, unread count, live message delivery |
   | 010 | `20261226020000_listing_reports.sql` | Report a listing; 3 reports hide it (`listings.hidden`) |
   | 011 | `20261226030000_reviews_verification.sql` | .edu verification tables, review rules, building-level reviews + ratings |
   | 012 | `20261227000000_listing_source_details.sql` | MLS number, agent website and brokerage name on listings |
   | 013 | `20261228000000_security_hardening.sql` | Locks listing columns, transit cap, stricter code limits. **Run before deploying the code that uses it.** |
   | 014 | `20261228010000_daily_limits.sql` | Daily limits on messages, conversations, sublets and reviews |

   Check each one says "Success". If one fails, fix it before running the next (see DATABASE.md for what each creates).

4. **Auth URLs.** Authentication → URL Configuration:
   - Site URL: `http://localhost:3000` (your real domain once deployed)
   - Redirect URLs: add `http://localhost:3000/auth/callback` (and `https://<your-domain>/auth/callback` when deployed)
5. **Email sign-up** works out of the box (Authentication → Providers → Email). Supabase's built-in email sender is rate limited; set up custom SMTP before real users.
6. **Storage**: nothing to do. Migration 008 creates the public `listing-photos` bucket (5 MB, JPEG/PNG/WebP only) and its upload rules. Check it under Storage after running it.
7. **Realtime**: nothing to do. The app uses public broadcast channels, which are allowed by default. If you ever switch Realtime to "private channels only", live updates stop until you add channel policies.

## 3. Google sign-in

Uses the **same Google Cloud project** as the Routes key later.

1. Google Cloud Console → **Google Auth Platform** (OAuth consent screen): app name, support email, audience **External**, add your email as a test user while in testing.
2. **Clients → Create client → Web application.**
   - Authorized redirect URI: `https://<your-project-ref>.supabase.co/auth/v1/callback`
     (Supabase shows this exact URL on its Google provider page.)
3. Copy the **Client ID** and **Client secret**.
4. Supabase → Authentication → Providers → **Google** → enable, paste both, **Save**.

The client secret goes **only into Supabase**: not `.env.local`, not the code. Don't download the JSON unless you need it; if you do, keep it out of the repo.

## 4. RentCast

1. Sign up at rentcast.io → API dashboard.
2. **Activate a plan.** The free Developer plan gives **50 requests/month** (each request returns up to 500 listings). Without an active plan every request returns `403 billing/subscription-inactive`.
3. Create an API key → `RENTCAST_API_KEY`.

## 5. Mapbox

1. Sign up at mapbox.com → Account → Tokens.
2. Copy the **Default public token** (`pk.`) → `NEXT_PUBLIC_MAPBOX_TOKEN`.

Used for the map, address autocomplete, and drive/walk commute times (free tier: about 100k matrix elements/month).

## 6. Google Routes (transit times)

1. Google Cloud Console (same project) → **Billing** → link a billing account.
2. APIs & Services → Library → **Routes API** → Enable.
3. APIs & Services → Credentials → **Create credentials → API key**.
4. Click the key → **API restrictions → Restrict key → only "Routes API"** → Save. Application restrictions: None (the server calls it).
5. **Budget alert:** Billing → Budgets & alerts → $5, scope = this project, all services.
6. **Hard limit:** APIs & Services → Routes API → Quotas → set the per-day matrix elements quota to about 500.
7. Paste the key → `GOOGLE_MAPS_API_KEY`.

A budget only sends emails; the quota is what actually stops spending.

## 7. Run it

```bash
npm run dev            # http://localhost:3000
npx tsc --noEmit       # type check
npm run lint           # lint
```

Sign up or log in, type an office address, pick it from the suggestions, Search. The first search in a new area triggers a RentCast refresh (about 2 requests) and listings appear a few seconds later.

## 8. Deploying (not done yet)

Planned: Vercel. Add every variable from section 1 in Vercel → Project → Settings → Environment Variables, then add the production URL to Supabase Auth Site URL / Redirect URLs.
