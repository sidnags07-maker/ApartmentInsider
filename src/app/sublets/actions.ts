"use server";
// Server Actions for sublets. Each one can be called with a direct POST by anyone,
// not just through our forms, so EVERY action checks who is logged in and validates
// every field itself. The database's RLS rules are a second safety net.
import { createClient } from "@/lib/supabase/server";
import { limitMessage } from "@/lib/limits";
import { broadcastAreaChanged } from "@/lib/broadcast";
import { MAX_PHOTOS, PHOTO_BUCKET } from "@/lib/photos";

export type SubletInput = {
  id: string; // generated in the browser so photos can be uploaded into its folder first
  address: string;
  city: string;
  state: string;
  zip: string | null;
  lat: number;
  lng: number;
  price: number;
  bedrooms: number;
  bathrooms: number;
  furnished: boolean;
  availableFrom: string; // YYYY-MM-DD
  availableTo: string;
  minStayMonths: number | null;
  description: string;
  allowedToSublet: boolean;
  photos: string[]; // storage paths, in display order
};

type Result = { ok: true; id: string } | { ok: false; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const LIVE_RADIUS_M = 300; // area to announce when one listing changes

async function currentUser() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  return { supabase, userId: data?.claims?.sub ?? null };
}

// Returns an error message, or null if the input is valid.
function validate(s: SubletInput, userId: string): string | null {
  const num = (n: unknown, min: number, max: number) => typeof n === "number" && Number.isFinite(n) && n >= min && n <= max;
  if (typeof s !== "object" || s === null) return "Invalid form.";
  if (!UUID.test(s.id)) return "Invalid listing id.";
  if (typeof s.address !== "string" || s.address.length < 5 || s.address.length > 300) return "Pick the address from the suggestions.";
  if (typeof s.city !== "string" || !s.city || s.city.length > 100) return "That address has no city. Pick a full street address.";
  if (typeof s.state !== "string" || !/^[A-Z]{2}$/.test(s.state)) return "That address has no US state. Pick a full street address.";
  if (s.zip !== null && (typeof s.zip !== "string" || s.zip.length > 10)) return "Invalid ZIP.";
  if (!num(s.lat, -90, 90) || !num(s.lng, -180, 180)) return "Invalid location.";
  if (!num(s.price, 1, 50_000) || !Number.isInteger(s.price)) return "Rent must be a whole number of dollars.";
  if (!num(s.bedrooms, 0, 10) || !num(s.bathrooms, 0.5, 10)) return "Check bedrooms and bathrooms.";
  if (typeof s.furnished !== "boolean") return "Invalid furnished value.";
  if (!DATE.test(s.availableFrom) || !DATE.test(s.availableTo)) return "Pick both dates.";
  if (s.availableTo <= s.availableFrom) return "The end date must be after the start date.";
  const today = new Date().toISOString().slice(0, 10);
  if (s.availableTo < today) return "Those dates are already over.";
  if (s.minStayMonths !== null && (!num(s.minStayMonths, 1, 24) || !Number.isInteger(s.minStayMonths))) return "Minimum stay must be 1 to 24 months.";
  if (typeof s.description !== "string" || s.description.length > 4000) return "Description is too long (4000 characters max).";
  if (s.allowedToSublet !== true) return "You must confirm you're allowed to sublet.";
  if (!Array.isArray(s.photos) || s.photos.length > MAX_PHOTOS) return `Up to ${MAX_PHOTOS} photos.`;
  // Photos must be in YOUR folder for THIS listing, nowhere else.
  const prefix = `${userId}/${s.id}/`;
  for (const p of s.photos) {
    if (typeof p !== "string" || !p.startsWith(prefix) || !/^[\w-]+\/[\w-]+\/[\w.-]+$/.test(p)) return "Invalid photo.";
  }
  return null;
}

export async function createSublet(input: SubletInput): Promise<Result> {
  const { supabase, userId } = await currentUser();
  if (!userId) return { ok: false, error: "Log in to post a sublet." };

  const problem = validate(input, userId);
  if (problem) return { ok: false, error: problem };

  const { error } = await supabase.from("listings").insert({
    id: input.id,
    source: "user",
    owner_id: userId,
    address: input.address,
    city: input.city,
    state: input.state,
    zip: input.zip,
    location: `SRID=4326;POINT(${input.lng} ${input.lat})`, // longitude first
    price_monthly: input.price,
    bedrooms: input.bedrooms,
    bathrooms: input.bathrooms,
    furnished: input.furnished,
    available_from: input.availableFrom,
    available_to: input.availableTo,
    min_stay_months: input.minStayMonths,
    description: input.description.trim() || null,
    landlord_approved_sublet: true,
    property_type: "Sublet",
    status: "active",
  });
  const limited = limitMessage(error, "new sublets");
  if (limited) return { ok: false, error: limited };
  if (error) {
    console.error("createSublet:", error.message);
    return { ok: false, error: "Couldn't save the listing. Try again." };
  }

  if (input.photos.length > 0) {
    const { error: photoError } = await supabase
      .from("listing_photos")
      .insert(input.photos.map((url, position) => ({ listing_id: input.id, url, position })));
    if (photoError) console.error("createSublet photos:", photoError.message); // listing still exists
  }

  // Live: maps showing this area add the new pin right away.
  await broadcastAreaChanged({ lat: input.lat, lng: input.lng, radiusM: LIVE_RADIUS_M });
  return { ok: true, id: input.id };
}

// Mark rented (hides it from search) or active again.
export async function setSubletStatus(id: string, status: "active" | "rented"): Promise<Result> {
  const { supabase, userId } = await currentUser();
  if (!userId) return { ok: false, error: "Log in first." };
  if (!UUID.test(id) || (status !== "active" && status !== "rented")) return { ok: false, error: "Invalid request." };

  const { data, error } = await supabase
    .from("listings")
    .update({ status })
    .eq("id", id)
    .eq("owner_id", userId) // only your own (RLS also enforces this)
    .select("lat, lng")
    .single();
  if (error || !data) return { ok: false, error: "Listing not found." };

  await broadcastAreaChanged({ lat: data.lat, lng: data.lng, radiusM: LIVE_RADIUS_M });
  return { ok: true, id };
}

export async function deleteSublet(id: string): Promise<Result> {
  const { supabase, userId } = await currentUser();
  if (!userId) return { ok: false, error: "Log in first." };
  if (!UUID.test(id)) return { ok: false, error: "Invalid request." };

  const { data: listing } = await supabase
    .from("listings")
    .select("lat, lng, hidden, listing_photos (url)")
    .eq("id", id)
    .eq("owner_id", userId)
    .single();
  if (!listing) return { ok: false, error: "Listing not found." };
  // RLS refuses this too, but silently, and we would already have deleted the photos.
  if (listing.hidden) return { ok: false, error: "This listing was hidden after several reports, so it can't be deleted until it's been reviewed." };

  // Delete the photo files too, or they'd sit in storage forever.
  const paths = (listing.listing_photos ?? []).map((p: { url: string }) => p.url);
  if (paths.length > 0) {
    const { error: storageError } = await supabase.storage.from(PHOTO_BUCKET).remove(paths);
    if (storageError) console.error("deleteSublet storage:", storageError.message);
  }

  // Photo rows, commute cache, saved listings, conversations go with it (on delete cascade).
  const { error } = await supabase.from("listings").delete().eq("id", id).eq("owner_id", userId);
  if (error) return { ok: false, error: "Couldn't delete. Try again." };

  await broadcastAreaChanged({ lat: listing.lat, lng: listing.lng, radiusM: LIVE_RADIUS_M });
  return { ok: true, id };
}
