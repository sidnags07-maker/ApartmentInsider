// POST /api/refresh-area  { lat, lng, radiusM }
// Called by the results page when its area's copy is old. Spends RentCast requests,
// so it re-checks everything on the server: never trust what the browser says.
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { refreshArea } from "@/lib/rentcast/refresh";

export async function POST(request: Request) {
  // Only JSON. A sneaky form on another website can't send this content type
  // without the browser asking our permission first (CORS preflight), which we never give.
  if (!request.headers.get("content-type")?.includes("application/json")) {
    return NextResponse.json({ error: "Expected JSON" }, { status: 415 });
  }

  // Logged-in users only: refreshes cost real requests from a small monthly budget.
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims?.sub) {
    return NextResponse.json({ error: "Log in to load new listings" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Bad JSON" }, { status: 400 });
  }
  const { lat, lng, radiusM } = (body ?? {}) as Record<string, unknown>;
  const ok =
    typeof lat === "number" && lat >= -90 && lat <= 90 &&
    typeof lng === "number" && lng >= -180 && lng <= 180 &&
    typeof radiusM === "number" && radiusM >= 500 && radiusM <= 16_100; // 0.3 to 10 miles
  if (!ok) return NextResponse.json({ error: "Bad area" }, { status: 400 });

  try {
    const outcome = await refreshArea(lat, lng, Math.round(radiusM));
    return NextResponse.json(outcome);
  } catch (e) {
    // Log the details for us; don't send internal errors to the browser.
    console.error("refresh-area failed:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Refresh failed" }, { status: 500 });
  }
}
