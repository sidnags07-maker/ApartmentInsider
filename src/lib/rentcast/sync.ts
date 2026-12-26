// Syncs one area: fetch from RentCast (or use given data), upsert into `listings`,
// mark listings that disappeared as removed, and record when we fetched the area.
import { createAdminClient } from "@/lib/supabase/admin";
import { fetchRentalsPage, PAGE_SIZE } from "./client";
import { mapListing } from "./mapListing";
import type { RentCastListing } from "./types";

const MILES_TO_METERS = 1609.344;
const UPSERT_BATCH = 200;

export type SyncResult = {
  fetched: number;
  upserted: number;
  skipped: number;
  removed: number;
  complete: boolean;
  requestsUsed: number;
};

export async function syncArea(opts: {
  lat: number;
  lng: number;
  radiusMiles: number;
  maxPages?: number; // each page = 1 RentCast request
  preloaded?: RentCastListing[]; // use saved data instead of calling the API (costs 0 requests)
  // Called before every API request. Return false to stop (e.g. monthly budget used up).
  beforeRequest?: () => Promise<boolean>;
}): Promise<SyncResult> {
  const supabase = createAdminClient();
  const syncedAt = new Date().toISOString();
  const maxPages = opts.maxPages ?? 1;

  // 1. Get the raw listings.
  let raw: RentCastListing[] = [];
  let requestsUsed = 0;
  let complete: boolean;

  if (opts.preloaded) {
    raw = opts.preloaded;
    complete = raw.length < PAGE_SIZE;
  } else {
    complete = false;
    for (let page = 0; page < maxPages; page++) {
      if (opts.beforeRequest && !(await opts.beforeRequest())) break; // out of budget
      const batch = await fetchRentalsPage({
        lat: opts.lat,
        lng: opts.lng,
        radiusMiles: opts.radiusMiles,
        offset: page * PAGE_SIZE,
      });
      requestsUsed++;
      raw.push(...batch);
      if (batch.length < PAGE_SIZE) {
        complete = true; // a short page means there's nothing more
        break;
      }
    }
  }

  // 2. Convert to our format, dropping bad rows and duplicates.
  const byId = new Map<string, NonNullable<ReturnType<typeof mapListing>>>();
  for (const r of raw) {
    const row = mapListing(r, syncedAt);
    if (row) byId.set(row.external_id, row);
  }
  const rows = [...byId.values()];

  // 3. Upsert: insert new listings, update ones we already have (matched on external_id).
  for (let i = 0; i < rows.length; i += UPSERT_BATCH) {
    const { error } = await supabase
      .from("listings")
      .upsert(rows.slice(i, i + UPSERT_BATCH), { onConflict: "external_id" });
    if (error) throw new Error(`Upsert failed: ${error.message}`);
  }

  // 4. Mark listings we didn't see this time as removed.
  //    ONLY if we got the complete list. If we hit the page limit, a missing
  //    listing might just be on a page we didn't fetch, not actually rented.
  let removed = 0;
  if (complete) {
    const { data, error } = await supabase.rpc("mark_stale_rentcast_listings", {
      p_lat: opts.lat,
      p_lng: opts.lng,
      p_radius_m: Math.round(opts.radiusMiles * MILES_TO_METERS),
      p_synced_before: syncedAt,
    });
    if (error) throw new Error(`Marking stale listings failed: ${error.message}`);
    removed = data ?? 0;
  }

  // 5. Remember that we fetched this area (for the TTL check later).
  const { error: areaError } = await supabase.from("rentcast_areas").upsert({
    center_lat: Math.round(opts.lat * 1000) / 1000,
    center_lng: Math.round(opts.lng * 1000) / 1000,
    radius_m: Math.round(opts.radiusMiles * MILES_TO_METERS),
    last_fetched_at: syncedAt,
    listing_count: rows.length,
    complete,
    refresh_started_at: null, // done refreshing
  });
  if (areaError) throw new Error(`Recording area failed: ${areaError.message}`);

  return {
    fetched: raw.length,
    upserted: rows.length,
    skipped: raw.length - rows.length,
    removed,
    complete,
    requestsUsed,
  };
}
