// ★★★★☆ display. Rounded to the nearest half for the picture; the number is exact.
export default function Stars({ value, size = "text-sm" }: { value: number; size?: string }) {
  const full = Math.round(value * 2) / 2;
  return (
    <span className={`${size} text-amber-500`} aria-label={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((i) => (i <= full ? "★" : i - 0.5 === full ? "⯪" : "☆")).join("")}
    </span>
  );
}
