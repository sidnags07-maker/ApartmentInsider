// Rental-scam checklist shown before anyone contacts a listing.
// Interns are frequent targets: new city, booking from far away, in a hurry.
export const SAFETY_TIPS = [
  "Never wire money, pay with gift cards or crypto, or send a deposit before seeing the place (in person or a live video tour).",
  "Be careful with “I'm overseas, I'll mail you the keys” stories.",
  "A price far below similar places nearby is a red flag.",
  "Never send your SSN, bank details, or ID photos by email.",
  "Sign a written lease or sublease before paying, and pay in a way you can trace.",
];

export default function SafetyTips({ compact = false }: { compact?: boolean }) {
  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
      <p className="mb-1 font-semibold">🛡️ Stay safe</p>
      <ul className={`list-disc space-y-0.5 pl-4 ${compact ? "" : "text-[13px]"}`}>
        {SAFETY_TIPS.map((t) => <li key={t}>{t}</li>)}
      </ul>
    </div>
  );
}
