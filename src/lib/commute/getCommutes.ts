// Commute times for a list of listings to one office, with a database cache.
// SERVER ONLY: uses the secret Supabase key to write the cache.
//
// 1. Read commute_cache for these listings + this office.
// 2. Ask Mapbox (drive/walk/bike) or Google (transit) ONLY for what's missing.
// 3. Save the new answers, so the next person searching near this office pays nothing.
import { createAdminClient } from "@/lib/supabase/admin";
import { MAPBOX_BATCH, mapboxMatrix } from "./mapbox";
import { GOOGLE_BATCH, googleTransitMatrix } from "./google";
import type { Commutes, Leg, Mode, Point } from "./types";

// Only the closest N results get commute times: keeps each search to a few API calls.
export const COMMUTE_LIMIT = 48;
// Roads and transit schedules change slowly. Recheck after a month.
const CACHE_DAYS = 30;

export function modesFor(hasCar: boolean): Mode[] {
  return hasCar ? ["drive", "walk"] : ["transit", "walk"];
}

// Google bills transit per home-office pair ("element"). Stay under the free 10,000 a month.
const TRANSIT_MONTHLY_LIMIT = Number(process.env.GOOGLE_TRANSIT_MONTHLY_LIMIT ?? 9000);

// 3 decimals of a degree is about 110 m. Two people at the same office building
// type slightly different addresses but land on the same cache key.
const round3 = (n: number) => Math.round(n * 1000) / 1000;

type Home = Point & { id: string };

export async function getCommutes(homes: Home[], office: Point, modes: Mode[]): Promise<Map<string, Commutes>> {
  const result = new Map<string, Commutes>(homes.map((h) => [h.id, {}]));
  if (homes.length === 0) return result;

  // Route to the ROUNDED point, so the cached answer matches its key exactly.
  const dest = { lat: round3(office.lat), lng: round3(office.lng) };
  const admin = createAdminClient();

  const since = new Date(Date.now() - CACHE_DAYS * 86_400_000).toISOString();
  const { data: cached, error } = await admin
    .from("commute_cache")
    .select("listing_id, mode, minutes, meters")
    .eq("dest_lat", dest.lat)
    .eq("dest_lng", dest.lng)
    .in("mode", modes)
    .in("listing_id", homes.map((h) => h.id))
    .gte("computed_at", since);
  if (error) console.error("commute_cache read failed:", error.message);

  for (const row of cached ?? []) {
    result.get(row.listing_id)![row.mode as Mode] =
      row.minutes == null ? null : { minutes: row.minutes, meters: row.meters };
  }

  const computedAt = new Date().toISOString();
  const fresh: {
    listing_id: string; dest_lat: number; dest_lng: number; mode: Mode;
    minutes: number | null; meters: number | null; computed_at: string;
  }[] = [];

  // Each mode runs in parallel (different APIs); batches within a mode run one by one.
  await Promise.all(
    modes.map(async (mode) => {
      const missing = homes.filter((h) => !(mode in result.get(h.id)!));
      const size = mode === "transit" ? GOOGLE_BATCH : MAPBOX_BATCH;

      for (let i = 0; i < missing.length; i += size) {
        const batch = missing.slice(i, i + size);
        if (mode === "transit") {
          // Take the units from this month's budget first. Limit reached (or the check
          // failed): skip Google. Listings still show, just without a transit time.
          const { data: allowed, error: capError } = await admin.rpc("claim_api_units", {
            p_provider: "google_transit", p_units: batch.length, p_monthly_limit: TRANSIT_MONTHLY_LIMIT,
          });
          if (capError) console.error("claim_api_units failed:", capError.message);
          if (!allowed) return;
        }
        let legs: Leg[];
        try {
          legs = mode === "transit"
            ? await googleTransitMatrix(batch, dest)
            : await mapboxMatrix(mode, batch, dest);
        } catch (e) {
          // One provider failing shouldn't break the page: show listings without that time.
          console.error(`Commute lookup failed (${mode}):`, e instanceof Error ? e.message : e);
          return;
        }
        batch.forEach((h, j) => {
          result.get(h.id)![mode] = legs[j];
          fresh.push({
            listing_id: h.id, dest_lat: dest.lat, dest_lng: dest.lng, mode,
            minutes: legs[j]?.minutes ?? null, meters: legs[j]?.meters ?? null,
            computed_at: computedAt,
          });
        });
      }
    })
  );

  if (fresh.length > 0) {
    // Upsert: replaces stale rows (same primary key) instead of failing on duplicates.
    const { error: saveError } = await admin.from("commute_cache").upsert(fresh);
    if (saveError) console.error("commute_cache save failed:", saveError.message);
  }
  return result;
}
