// On-demand ("lazy") refresh of the RentCast listings around a search.
// SERVER ONLY: spends RentCast requests and uses the secret Supabase key.
//
//   fresh copy (< 24 h)  -> do nothing, costs 0 requests
//   someone else is on it -> do nothing, their refresh will update everyone
//   stale                -> fetch, update the database, tell open maps to reload
import { randomUUID } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { METERS_PER_MILE } from "@/lib/format";
import { AREA_REFRESHED, LIVE_CHANNEL, type AreaRefreshedMessage } from "@/lib/live";
import { syncArea } from "./sync";

export const FRESH_HOURS = 24;
// The free plan is 50 requests a month. Stop at 40 to keep some for manual syncs.
const MONTHLY_LIMIT = Number(process.env.RENTCAST_MONTHLY_LIMIT ?? 40);
// Each page = 1 request = up to 500 listings.
const MAX_PAGES = 2;
// Listings RentCast hasn't reconfirmed in this many days get hidden (see migration 007).
const EXPIRE_DAYS = 30;

export type AreaStatus = "fresh" | "busy" | "stale";

export type RefreshOutcome =
  | { status: "fresh" | "busy" }
  | { status: "limit" } // monthly budget used up: keep showing the saved copy
  | { status: "refreshed"; refreshId: string; added: number; removed: number; expired: number; complete: boolean };

const round3 = (n: number) => Math.round(n * 1000) / 1000;

export async function getAreaStatus(lat: number, lng: number, radiusM: number): Promise<AreaStatus> {
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("area_status", {
    p_lat: lat, p_lng: lng, p_radius_m: radiusM, p_ttl_hours: FRESH_HOURS,
  });
  if (error) {
    console.error("area_status failed:", error.message);
    return "fresh"; // if we can't tell, don't spend money
  }
  return data as AreaStatus;
}

export async function refreshArea(lat: number, lng: number, radiusM: number): Promise<RefreshOutcome> {
  const admin = createAdminClient();
  const center = { lat: round3(lat), lng: round3(lng) };

  // 1. Check + claim in one database step (no double refreshes).
  const { data: claim, error: claimError } = await admin.rpc("begin_area_refresh", {
    p_lat: center.lat, p_lng: center.lng, p_radius_m: radiusM, p_ttl_hours: FRESH_HOURS,
  });
  if (claimError) throw new Error(`begin_area_refresh: ${claimError.message}`);
  if (claim !== "claimed") return { status: claim as "fresh" | "busy" };

  // 2. Count listings before, so we can report how many are new.
  const before = await countActive(center, radiusM);

  // 3. Fetch + save. Every page asks the budget first.
  let outOfBudget = false;
  const result = await syncArea({
    lat: center.lat,
    lng: center.lng,
    radiusMiles: radiusM / METERS_PER_MILE,
    maxPages: MAX_PAGES,
    beforeRequest: async () => {
      const { data: ok, error } = await admin.rpc("claim_api_request", {
        p_provider: "rentcast", p_monthly_limit: MONTHLY_LIMIT,
      });
      if (error) throw new Error(`claim_api_request: ${error.message}`);
      if (!ok) outOfBudget = true;
      return Boolean(ok);
    },
  });

  if (outOfBudget && result.requestsUsed === 0) {
    // Nothing fetched. Let the claim expire so the area is retried next month.
    await admin.from("rentcast_areas").update({ refresh_started_at: null })
      .eq("center_lat", center.lat).eq("center_lng", center.lng).eq("radius_m", radiusM);
    return { status: "limit" };
  }

  // 4. Safety net for dense areas where the list wasn't complete.
  const { data: expired } = await admin.rpc("expire_unconfirmed_listings", { p_days: EXPIRE_DAYS });

  const after = await countActive(center, radiusM);
  const refreshId = randomUUID();
  const outcome = {
    status: "refreshed" as const,
    refreshId,
    // new = how much the count grew, plus the ones that replaced removed listings
    added: Math.max(0, after - before + result.removed),
    removed: result.removed,
    expired: expired ?? 0,
    complete: result.complete,
  };

  // 5. Push: tell every open map "this area changed". One message, not one per listing.
  await broadcastAreaRefreshed({ refreshId, lat: center.lat, lng: center.lng, radiusM });
  return outcome;
}

async function countActive(center: { lat: number; lng: number }, radiusM: number) {
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("search_listings", {
    p_lat: center.lat, p_lng: center.lng, p_radius_m: radiusM, p_limit: 1000,
  });
  return error ? 0 : (data?.length ?? 0);
}

async function broadcastAreaRefreshed(msg: AreaRefreshedMessage) {
  const admin = createAdminClient();
  const channel = admin.channel(LIVE_CHANNEL);
  try {
    // httpSend = send over plain HTTPS. The server doesn't need to stay connected.
    const res = await channel.httpSend(AREA_REFRESHED, msg);
    if (!res.success) console.error("Broadcast failed:", res.status, res.error);
  } finally {
    await admin.removeChannel(channel);
  }
}
