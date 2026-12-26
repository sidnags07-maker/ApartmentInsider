"use client";
// "Report this listing": a small inline form, no browser popups.
import { useState, useTransition } from "react";
import { reportListing, type ReportReason } from "@/app/listings/actions";

const REASONS: { value: ReportReason; label: string }[] = [
  { value: "scam", label: "Looks like a scam" },
  { value: "unavailable", label: "Already rented / not available" },
  { value: "wrong_info", label: "Wrong price, address, or details" },
  { value: "offensive", label: "Offensive or inappropriate" },
  { value: "other", label: "Something else" },
];

export default function ReportButton({ listingId, alreadyReported, loggedIn }: {
  listingId: string;
  alreadyReported: boolean;
  loggedIn: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ReportReason>("scam");
  const [details, setDetails] = useState("");
  const [result, setResult] = useState<string | null>(alreadyReported ? "You reported this listing. Thanks." : null);
  const [pending, startTransition] = useTransition();

  if (!loggedIn) return <p className="text-xs text-gray-500">Log in to report this listing.</p>;
  if (result) return <p className="text-xs text-gray-500">{result}</p>;
  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="text-xs text-gray-500 underline hover:text-red-600">
        ⚑ Report this listing
      </button>
    );
  }
  return (
    <div className="space-y-2 rounded-md border border-gray-200 p-3 text-sm dark:border-gray-800">
      <p className="font-medium">What&apos;s wrong with this listing?</p>
      <select value={reason} onChange={(e) => setReason(e.target.value as ReportReason)}
        className="w-full rounded-md border border-gray-300 bg-transparent px-2 py-1.5 dark:border-gray-700">
        {REASONS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
      </select>
      <textarea value={details} onChange={(e) => setDetails(e.target.value)} maxLength={1000} rows={3}
        placeholder="Details (optional): e.g. asked me to wire a deposit"
        className="w-full rounded-md border border-gray-300 bg-transparent px-2 py-1.5 dark:border-gray-700" />
      <div className="flex gap-2">
        <button disabled={pending}
          onClick={() => startTransition(async () => {
            const r = await reportListing(listingId, reason, details);
            setResult(r.ok ? "Thanks. We'll review it, and listings reported by several people are hidden." : r.error);
          })}
          className="rounded-md bg-red-600 px-3 py-1.5 text-white disabled:opacity-50">Send report</button>
        <button onClick={() => setOpen(false)} className="rounded-md border border-gray-300 px-3 py-1.5 dark:border-gray-700">Cancel</button>
      </div>
    </div>
  );
}
