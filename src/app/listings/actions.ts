"use server";
// Report a listing. Public POST endpoint: check login and input here; RLS makes
// sure you can only file reports as yourself. Three different reporters hide the
// listing automatically (database trigger, migration 010).
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REASONS = ["scam", "wrong_info", "unavailable", "offensive", "other"] as const;
export type ReportReason = (typeof REASONS)[number];

export async function reportListing(
  listingId: string,
  reason: ReportReason,
  details: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) return { ok: false, error: "Log in to report a listing." };
  if (!UUID.test(listingId) || !REASONS.includes(reason)) return { ok: false, error: "Invalid report." };
  const text = typeof details === "string" ? details.trim().slice(0, 1000) : "";

  const { error } = await supabase
    .from("listing_reports")
    .insert({ listing_id: listingId, reporter_id: userId, reason, details: text || null });
  if (error) {
    if (error.code === "23505") return { ok: false, error: "You already reported this listing." }; // unique violation
    console.error("reportListing:", error.message);
    return { ok: false, error: "Couldn't send the report. Try again." };
  }
  return { ok: true };
}
