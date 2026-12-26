"use client";
// Write or edit your review of a place you stayed in.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteReview, saveReview } from "@/app/reviews/actions";

type Existing = { rating: number; body: string; stayed_from: string; stayed_to: string } | null;

export default function ReviewForm({ listingId, existing, verified }: {
  listingId: string; existing: Existing; verified: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState(existing?.rating ?? 0);
  const [hover, setHover] = useState(0);
  const [body, setBody] = useState(existing?.body ?? "");
  const [from, setFrom] = useState(existing?.stayed_from ?? "");
  const [to, setTo] = useState(existing?.stayed_to ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const input = "w-full rounded-md border border-gray-300 bg-transparent px-3 py-2 text-sm dark:border-gray-700";

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="rounded-md border border-gray-300 px-3 py-1.5 text-sm dark:border-gray-700">
        {existing ? "Edit your review" : "✍️ I stayed here: write a review"}
      </button>
    );
  }

  return (
    <form className="space-y-3 rounded-md border border-gray-200 p-4 dark:border-gray-800" onSubmit={(e) => {
      e.preventDefault();
      setError(null);
      start(async () => {
        const r = await saveReview({ listingId, rating, body, stayedFrom: from, stayedTo: to });
        if (r.ok) { setOpen(false); router.refresh(); } else setError(r.error);
      });
    }}>
      <div className="flex items-center gap-1" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((i) => (
          <button type="button" key={i} onClick={() => setRating(i)} onMouseEnter={() => setHover(i)}
            className="text-2xl text-amber-500" aria-label={`${i} star${i > 1 ? "s" : ""}`}>
            {i <= (hover || rating) ? "★" : "☆"}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <label className="text-sm"><span className="mb-1 block">Moved in</span>
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} required className={input} /></label>
        <label className="text-sm"><span className="mb-1 block">Moved out</span>
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} required className={input} /></label>
      </div>
      <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={5} maxLength={2000} className={input}
        placeholder="How was it? Landlord, noise, safety, commute, anything an intern should know." />
      {!verified && <p className="text-xs text-gray-500">Tip: verify your school email in Account so your review shows a 🎓 badge.</p>}
      {error && <p className="text-sm text-red-500">{error}</p>}
      <div className="flex gap-2">
        <button disabled={pending || rating === 0} className="rounded-md bg-black px-4 py-2 text-sm text-white disabled:opacity-50 dark:bg-white dark:text-black">
          {existing ? "Update review" : "Post review"}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="rounded-md border border-gray-300 px-4 py-2 text-sm dark:border-gray-700">Cancel</button>
        {existing && (
          <button type="button" disabled={pending} className="ml-auto text-sm text-red-600"
            onClick={() => start(async () => { const r = await deleteReview(listingId); if (r.ok) { setOpen(false); router.refresh(); } else setError(r.error); })}>
            Delete review
          </button>
        )}
      </div>
    </form>
  );
}
