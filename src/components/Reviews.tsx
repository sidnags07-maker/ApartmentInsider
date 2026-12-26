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

  // Newest first, with your own on top, like a comment thread.
  reviews.sort((a, b) => Number(b.is_mine) - Number(a.is_mine) || b.created_at.localeCompare(a.created_at));

  // Your own review of THIS listing (for editing) and your initial for the avatar.
  const [{ data: mine }, { data: me }] = userId
    ? await Promise.all([
        supabase.from("reviews").select("rating, body, stayed_from, stayed_to").eq("listing_id", listingId).eq("user_id", userId).maybeSingle(),
        supabase.from("profiles").select("name").eq("id", userId).single(),
      ])
    : [{ data: null }, { data: null }];

  return (
    <section className="space-y-5">
      <div>
        <h2 className="display flex flex-wrap items-center gap-x-3 text-xl font-extrabold">
          Reviews{reviews.length > 0 && <span className="text-base font-semibold text-muted">{reviews.length}</span>}
          {reviews.length > 0 && (
            <span className="flex items-center gap-1.5 font-sans text-sm font-semibold"><Stars value={avg} />{avg.toFixed(1)}</span>
          )}
        </h2>
        <p className="mt-1 text-xs text-muted">From past renters of this building, including other units.</p>
      </div>

      {userId && !isOwner && (
        // key: a new form once a review exists, so Edit starts filled in (state is set on mount).
        <ReviewForm key={mine ? `edit-${mine.stayed_from}-${mine.rating}` : "new"} listingId={listingId} existing={mine ?? null} initial={(me?.name?.trim()[0] ?? "?").toUpperCase()} />
      )}
      {!userId && (
        <a href="/login" className="block rounded-xl border border-border px-4 py-3 text-sm text-muted hover:border-foreground/30">
          Log in to write a review
        </a>
      )}

      {reviews.length === 0 ? (
        <p className="text-sm text-muted">No reviews yet.</p>
      ) : (
        <ul className="divide-y divide-border border-t border-border">
          {reviews.map((r) => (
            <li key={r.id} className="flex gap-3 py-4">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-surface text-sm font-semibold" aria-hidden="true">
                {(r.reviewer_first_name?.[0] ?? "M").toUpperCase()}
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
                  <span className="font-semibold">{r.reviewer_first_name ?? "Member"}{r.is_mine ? " (you)" : ""}</span>
                  {r.reviewer_verified && <VerifiedBadge school={r.school_domain} />}
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted">
                  <Stars value={r.rating} className="h-3 w-3" />
                  <span>Stayed {month(r.stayed_from)} to {month(r.stayed_to)}{r.this_unit ? "" : " · another unit"}</span>
                </div>
                {/* Plain text: React escapes it, so review text can't inject HTML. */}
                {r.body && <p className="mt-2 whitespace-pre-line text-sm leading-relaxed">{r.body}</p>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
