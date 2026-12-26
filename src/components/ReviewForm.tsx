"use client";
// The review box at the top of the reviews: looks like a plain comment box; the
// stars, dates and Post button appear once you start writing. Also edits your review.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteReview, saveReview } from "@/app/reviews/actions";
import { Star } from "./Stars";

type Existing = { rating: number; body: string; stayed_from: string; stayed_to: string } | null;

export default function ReviewForm({ listingId, existing, initial }: {
  listingId: string; existing: Existing; initial: string;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [focused, setFocused] = useState(false);
  const [rating, setRating] = useState(existing?.rating ?? 0);
  const [hover, setHover] = useState(0);
  const [body, setBody] = useState(existing?.body ?? "");
  const [from, setFrom] = useState(existing?.stayed_from ?? "");
  const [to, setTo] = useState(existing?.stayed_to ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  // Already reviewed: your review is in the list below; offer to edit it.
  if (existing && !editing) {
    return (
      <p className="text-sm text-muted">
        You reviewed this place.{" "}
        <button onClick={() => setEditing(true)} className="link">Edit your review</button>
      </p>
    );
  }

  const expanded = editing || focused || body.length > 0;
  const reset = () => { setEditing(false); setFocused(false); if (!existing) { setBody(""); setRating(0); setFrom(""); setTo(""); } setError(null); };

  return (
    <form className="flex gap-3" onSubmit={(e) => {
      e.preventDefault();
      setError(null);
      start(async () => {
        const r = await saveReview({ listingId, rating, body, stayedFrom: from, stayedTo: to });
        if (r.ok) { reset(); router.refresh(); } else setError(r.error);
      });
    }}>
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-foreground text-sm font-semibold text-background" aria-hidden="true">
        {initial}
      </span>
      <div className="min-w-0 flex-1 space-y-3">
        <textarea value={body} onChange={(e) => setBody(e.target.value)} onFocus={() => setFocused(true)}
          rows={expanded ? 4 : 1} maxLength={2000} aria-label="Your review"
          className="input resize-none" placeholder="Lived here? Write a review" />

        {expanded && (
          <>
            <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
              <fieldset>
                <legend className="label">Rating</legend>
                <div className="flex items-center gap-1 text-foreground" onMouseLeave={() => setHover(0)}>
                  {[1, 2, 3, 4, 5].map((i) => (
                    <button type="button" key={i} onClick={() => setRating(i)} onMouseEnter={() => setHover(i)}
                      aria-label={`${i} star${i > 1 ? "s" : ""}`} aria-pressed={rating === i} className="p-0.5">
                      <Star filled={i <= (hover || rating)} className="h-6 w-6" />
                    </button>
                  ))}
                </div>
              </fieldset>
              <label className="text-sm"><span className="label">Moved in</span>
                <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} required className="input w-40" /></label>
              <label className="text-sm"><span className="label">Moved out</span>
                <input type="date" value={to} onChange={(e) => setTo(e.target.value)} required className="input w-40" /></label>
            </div>
            {error && <p className="text-sm text-red-600">{error}</p>}
            <div className="flex items-center gap-2">
              <button disabled={pending || rating === 0 || body.trim().length === 0} className="btn btn-primary btn-sm">
                {existing ? "Save" : "Post"}
              </button>
              <button type="button" onClick={reset} className="btn btn-ghost btn-sm">Cancel</button>
              {existing && (
                <button type="button" disabled={pending} className="ml-auto text-sm text-red-600 hover:underline"
                  onClick={() => start(async () => { const r = await deleteReview(listingId); if (r.ok) { reset(); router.refresh(); } else setError(r.error); })}>
                  Delete
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </form>
  );
}
