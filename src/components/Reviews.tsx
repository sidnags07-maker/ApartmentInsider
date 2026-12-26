// Reviews for this building (every unit within 15 m shares them). Server Component.
import { createClient } from "@/lib/supabase/server";
import Stars from "./Stars";
import VerifiedBadge from "./VerifiedBadge";
import ReviewForm from "./ReviewForm";

type Review = {
  id: string; rating: number; body: string | null; stayed_from: string | null; stayed_to: string | null;
  created_at: string; reviewer_first_name: string | null; reviewer_verified: boolean;
  school_domain: string | null; is_mine: boolean; this_unit: boolean;
};

const month = (d: string | null) =>
  d ? new Date(`${d}T00:00:00`).toLocaleDateString("en-US", { month: "short", year: "numeric" }) : "?";

export default async function Reviews({ listingId, userId, isOwner }: {
  listingId: string; userId: string | null; isOwner: boolean;
}) {
  const supabase = await createClient();
  const { data } = await supabase.rpc("building_reviews", { p_listing_id: listingId });
  const reviews = (data ?? []) as Review[];
  const avg = reviews.length ? reviews.reduce((s, r) => s + r.rating, 0) / reviews.length : 0;

  // Your own review of THIS listing, for editing.
  const [{ data: mine }, { data: me }] = userId
    ? await Promise.all([
        supabase.from("reviews").select("rating, body, stayed_from, stayed_to").eq("listing_id", listingId).eq("user_id", userId).maybeSingle(),
        supabase.from("profiles").select("edu_verified").eq("id", userId).single(),
      ])
    : [{ data: null }, { data: null }];

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-baseline gap-3">
        <h2 className="text-lg font-semibold">Reviews from past renters</h2>
        {reviews.length > 0 && (
          <span className="text-sm"><Stars value={avg} /> {avg.toFixed(1)} · {reviews.length} review{reviews.length > 1 ? "s" : ""}</span>
        )}
      </div>
      <p className="-mt-3 text-xs text-gray-500">Includes reviews of other units in this building.</p>

      {reviews.length === 0 && <p className="text-sm text-gray-500">No reviews yet for this building.</p>}
      <ul className="space-y-3">
        {reviews.map((r) => (
          <li key={r.id} className="rounded-md border border-gray-200 p-3 dark:border-gray-800">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <Stars value={r.rating} />
              <span className="font-medium">{r.reviewer_first_name ?? "Member"}{r.is_mine ? " (you)" : ""}</span>
              {r.reviewer_verified && <VerifiedBadge school={r.school_domain} />}
            </div>
            <p className="mt-0.5 text-xs text-gray-500">
              Stayed {month(r.stayed_from)} to {month(r.stayed_to)} · {r.this_unit ? "this unit" : "another unit in this building"}
            </p>
            {/* Plain text: React escapes it, so review text can't inject HTML. */}
            {r.body && <p className="mt-2 whitespace-pre-line text-sm">{r.body}</p>}
          </li>
        ))}
      </ul>

      {userId && !isOwner && (
        <ReviewForm listingId={listingId} existing={mine ?? null} verified={Boolean(me?.edu_verified)} />
      )}
      {!userId && <p className="text-sm text-gray-500">Log in to write a review.</p>}
    </section>
  );
}
