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
    <div className="rounded-xl bg-surface p-4 text-xs text-muted">
      <p className="mb-1.5 text-sm font-semibold text-foreground">Avoid rental scams</p>
      <ul className={`list-disc space-y-0.5 pl-4 ${compact ? "" : "text-[13px]"}`}>
        {SAFETY_TIPS.map((t) => <li key={t}>{t}</li>)}
      </ul>
    </div>
  );
}
