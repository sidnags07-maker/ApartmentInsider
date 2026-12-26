// The ApartmentInsider mark (a house inside a dashed commute ring, like the ring the
// map draws around your office) + the lowercase wordmark "apartment insider".
export function LogoMark({ className = "h-8 w-8", light = false }: { className?: string; light?: boolean }) {
  const color = light ? "#7ad3ae" : "var(--brand)";
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
      <circle cx="20" cy="20" r="17.5" fill="none" stroke={color} strokeWidth="3" strokeDasharray="5 3.4" />
      <path d="M11 19.5 20 12.5l9 7M13.5 18v9.5h13V18" fill="none" stroke={color} strokeWidth="2.8"
        strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// One smooth lowercase shape; the bold half carries the meaning.
export default function Logo({ light = false, compact = false }: { light?: boolean; compact?: boolean }) {
  return (
    <span className="flex items-center gap-1.5 sm:gap-2">
      <LogoMark light={light} className="h-7 w-7 sm:h-8 sm:w-8" />
      <span className={`font-display text-[18px] sm:text-[22px] leading-none tracking-[-0.045em] ${compact ? "hidden sm:inline" : ""}`}>
        <span className="font-normal">apartment</span><span className="font-extrabold">insider</span>
      </span>
    </span>
  );
}
