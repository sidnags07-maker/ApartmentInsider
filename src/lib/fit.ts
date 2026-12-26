// "Does this place fit my internship?" Compares a listing's availability with the
// user's internship dates (all YYYY-MM-DD strings).

export type Fit = {
  tone: "good" | "warn";
  note: string;          // "Covers your whole stay", "Misses your first 2 weeks"...
  label: string;         // left caption under the bar
  // Bar geometry, as % of a window that spans the internship plus a margin:
  stay: { left: number; width: number };          // the internship (outline)
  available: { left: number; width: number };     // when it's available (fill)
};

const DAY = 86_400_000;
const t = (d: string) => new Date(`${d}T00:00:00`).getTime();
const short = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });
const weeks = (ms: number) => {
  const w = Math.round(ms / (7 * DAY));
  return w <= 1 ? "1 week" : `${w} weeks`;
};

export function internshipFit(
  from: string | null, to: string | null,
  availableFrom: string | null, availableTo: string | null, isSublet: boolean,
): Fit | null {
  if (!from || !to || t(to) <= t(from)) return null;
  const s = t(from), e = t(to);
  const margin = (e - s) * 0.35;
  const w0 = s - margin, w1 = e + margin, span = w1 - w0;
  const pct = (x: number) => Math.min(100, Math.max(0, ((x - w0) / span) * 100));
  const stay = { left: pct(s), width: pct(e) - pct(s) };

  // Agent listings don't say how long the lease is (most are 12 months), so there's
  // nothing to compare: the list shows one general tip instead of a bar per card.
  if (!isSublet) return null;
  const a = availableFrom ? t(availableFrom) : -Infinity;
  const b = availableTo ? t(availableTo) : Infinity;
  const available = { left: pct(a), width: pct(b) - pct(a) };
  const range = `${availableFrom ? short(availableFrom) : "Now"} to ${availableTo ? short(availableTo) : "open-ended"}`;

  if (b <= s || a >= e) return { tone: "warn", note: "Not free during your internship", label: range, stay, available };
  if (a <= s && b >= e) return { tone: "good", note: "Covers your whole stay", label: range, stay, available };
  if (a > s) return { tone: "warn", note: `Misses your first ${weeks(a - s)}`, label: range, stay, available };
  return { tone: "warn", note: `Ends ${weeks(e - b)} early`, label: range, stay, available };
}
