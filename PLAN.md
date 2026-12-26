# ApartmentInsider Plan

A web app that helps interns and new hires find short-term housing (apartments, houses, sublets) near their internship or workplace for the length of their stay. Nationwide, with testing focused on major intern cities first (NYC, SF Bay Area, Seattle, Chicago, Austin).

Users can filter and rank by:
- Whether they have a car
- Commute time by car, transit, walking or bike
- Walking distance to bus/train stops and nearby places
- Budget
- Ratings from past renters
- Availability for their exact dates (e.g., June to August)

## Data sources

| Data | Source | Notes |
|---|---|---|
| Regular rental listings | RentCast API (`/listings/rental/long-term`) | Nationwide, radius search. Free tier = 50 requests/month. Mostly 12-month leases. Cache in our DB, refresh daily. |
| Sublets | Posted by users in the app | Main niche: students leaving a city for the summer sublet to interns coming in. |
| Commute times | Google Routes API | Drive, transit, walk, bike. Cache every result. |
| Address to coordinates | Google Geocoding API | Geocode each office/listing once and store it. |
| Walkability | Walk Score API | Walk, Transit, Bike scores. |
| Ratings | Our own reviews from past renters | Google Places limits storing its reviews. |

## How renters get a place

| Listing type | Flow |
|---|---|
| RentCast apartment | Contact button shows agent/manager info, renter applies and signs directly with the landlord |
| User sublet | In-app messaging, poster confirms landlord approval, standard sublease template, they pay each other directly |

No in-app payments in v1 (Stripe Connect later if the app grows).

Trust and safety (rental scams target remote interns):
- .edu email verification for people posting sublets
- Warn about listings that ask for payment before a video tour
- Reviews from past interns

## Tech stack

| Layer | Choice |
|---|---|
| Frontend + backend | Next.js (TypeScript) |
| Database | Supabase (PostgreSQL + PostGIS) |
| Login | Supabase Auth |
| Photo storage | Supabase Storage |
| Messaging | Supabase Realtime |
| Map | Mapbox (or Google Maps JS) |
| Geocoding | Google Geocoding API |
| Commutes | Google Routes API |
| Walkability | Walk Score API |
| Scheduled listing refresh | Vercel Cron |
| Hosting | Vercel |

API keys go in `.env.local`, never in code or on GitHub.

## Database

```
users ─┬─< workplaces           (a user's internship office + dates)
       ├─< listings             (sublets they post; RentCast ones have no owner)
       ├─< reviews >─── listings
       ├─< saved_listings >── listings
       └─< conversations ─< messages

listings ─< listing_photos
listings ─< commute_cache       (listing × destination × travel mode)
```
(`─<` means one to many)

### Tables

**users**
- id, email, name, school, edu_verified (bool), has_car (bool), created_at

**workplaces**
- id, user_id, company_name, address, location (PostGIS point), start_date, end_date, max_budget, max_commute_minutes

**listings**
- id, source ("rentcast" | "user"), external_id (RentCast id, unique, used for upserts)
- owner_id (null for RentCast listings)
- address, city, state, zip, location (PostGIS point)
- price_monthly, bedrooms, bathrooms, furnished
- available_from, available_to, min_stay_months
- contact_name, contact_phone, contact_email
- landlord_approved_sublet (bool, user sublets)
- walk_score, transit_score, nearest_stop_meters
- status ("active" | "rented" | "removed"), last_synced_at

**commute_cache**
- listing_id, dest_lat, dest_lng (rounded so nearby offices share results), mode ("drive" | "transit" | "walk" | "bike"), minutes, meters, computed_at

**reviews**
- id, listing_id, user_id, rating (1 to 5), text, stayed_from, stayed_to

**saved_listings**
- user_id, listing_id

**conversations**
- id, listing_id, renter_id, owner_id

**messages**
- id, conversation_id, sender_id, body, sent_at

**listing_photos**
- id, listing_id, url, position

## How a search works

1. User enters office address and dates. Geocode once, save to `workplaces`.
2. PostGIS query: active listings within X miles (`ST_DWithin`), under budget, available for their dates.
3. For each result, check `commute_cache`. If missing, call Google Routes once and save it.
4. Rank: car owners by drive time; everyone else by transit time + walking distance to nearest stop.

## Build order

1. [x] Set up Next.js + Supabase + login (email + Google)
2. [x] Create database tables (+ RLS, migration in web/supabase/migrations)
3. [x] Pull RentCast listings for one city, show them on a map (NYC, Mapbox clusters + popups)
4. [x] Office search with PostGIS
5. [x] Commute times + caching (+ live listing refresh)
6. [ ] User sublets, photos, messaging
7. [ ] Reviews and .edu verification

## Skills to learn along the way

- Relational database design (tables, foreign keys, joins)
- Geospatial queries with PostGIS
- API keys, rate limits and caching
- Upserts for syncing outside data
- Auth and row-level security in Supabase
