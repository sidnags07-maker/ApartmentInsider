"use client";
// Buttons for the owner of a sublet: mark rented / available again, delete.
// Delete is two clicks ("Delete" then "Yes, delete") instead of a browser popup.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteSublet, setSubletStatus } from "@/app/sublets/actions";

export default function OwnerControls({ id, status, afterDelete = "/my-listings" }: {
  id: string;
  status: string;
  afterDelete?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function run(action: () => Promise<{ ok: boolean; error?: string }>, then: () => void) {
    setError(null);
    startTransition(async () => {
      const r = await action();
      if (!r.ok) setError(r.error ?? "Something went wrong.");
      else then();
    });
  }

  const btn = "rounded-md border border-gray-300 px-3 py-1.5 text-sm disabled:opacity-50 dark:border-gray-700";
  return (
    <div className="flex flex-wrap items-center gap-2">
      {status === "active" ? (
        <button disabled={pending} className={btn}
          onClick={() => run(() => setSubletStatus(id, "rented"), () => router.refresh())}>
          Mark as rented
        </button>
      ) : (
        <button disabled={pending} className={btn}
          onClick={() => run(() => setSubletStatus(id, "active"), () => router.refresh())}>
          Make available again
        </button>
      )}
      {confirming ? (
        <>
          <button disabled={pending} className={`${btn} border-red-500 text-red-600`}
            onClick={() => run(() => deleteSublet(id), () => { router.push(afterDelete); router.refresh(); })}>
            Yes, delete forever
          </button>
          <button disabled={pending} className={btn} onClick={() => setConfirming(false)}>Cancel</button>
        </>
      ) : (
        <button disabled={pending} className={`${btn} text-red-600`} onClick={() => setConfirming(true)}>Delete</button>
      )}
      {error && <span className="text-sm text-red-500">{error}</span>}
    </div>
  );
}
