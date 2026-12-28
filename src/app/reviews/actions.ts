"use server";
// Write / edit / delete your review. RLS: only as yourself, never on your own listing.
import { createClient } from "@/lib/supabase/server";
import { limitMessage } from "@/lib/limits";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
type Result = { ok: true } | { ok: false; error: string };

async function currentUser() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  return { supabase, userId: data?.claims?.sub ?? null };
}

export async function saveReview(input: {
  listingId: string; rating: number; body: string; stayedFrom: string; stayedTo: string;
}): Promise<Result> {
  const { supabase, userId } = await currentUser();
  if (!userId) return { ok: false, error: "Log in to write a review." };
  const { listingId, rating, body, stayedFrom, stayedTo } = input ?? {};
  if (!UUID.test(listingId)) return { ok: false, error: "Invalid listing." };
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return { ok: false, error: "Pick 1 to 5 stars." };
  const text = typeof body === "string" ? body.trim() : "";
  if (text.length < 20) return { ok: false, error: "Write at least 20 characters so it's useful to others." };
  if (text.length > 2000) return { ok: false, error: "Reviews are limited to 2000 characters." };
  if (!DATE.test(stayedFrom) || !DATE.test(stayedTo)) return { ok: false, error: "Add when you stayed there." };
  if (stayedTo < stayedFrom) return { ok: false, error: "Move-out must be after move-in." };
  const today = new Date().toISOString().slice(0, 10);
  if (stayedFrom > today) return { ok: false, error: "You can review a place once you've stayed there." };
  if (stayedFrom < "2000-01-01") return { ok: false, error: "Check the dates." };

  const { error } = await supabase.from("reviews").upsert(
    { listing_id: listingId, user_id: userId, rating, body: text, stayed_from: stayedFrom, stayed_to: stayedTo, updated_at: new Date().toISOString() },
    { onConflict: "listing_id,user_id" } // one review per person per listing: editing replaces it
  );
  const limited = limitMessage(error, "reviews");
  if (limited) return { ok: false, error: limited };
  if (error) {
    console.error("saveReview:", error.message);
    // RLS blocks reviewing your own listing.
    return { ok: false, error: error.code === "42501" ? "You can't review your own listing." : "Couldn't save the review." };
  }
  return { ok: true };
}

export async function deleteReview(listingId: string): Promise<Result> {
  const { supabase, userId } = await currentUser();
  if (!userId) return { ok: false, error: "Log in first." };
  if (!UUID.test(listingId)) return { ok: false, error: "Invalid listing." };
  const { error } = await supabase.from("reviews").delete().eq("listing_id", listingId).eq("user_id", userId);
  return error ? { ok: false, error: "Couldn't delete." } : { ok: true };
}
