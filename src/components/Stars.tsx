// Star rating picture (SVG, inherits the text color). The number next to it is exact.
const PATH = "M12 2.8l2.7 5.8 6.3.7-4.7 4.3 1.3 6.2L12 16.7l-5.6 3.1 1.3-6.2L3 9.3l6.3-.7z";

export function Star({ filled, className = "h-3.5 w-3.5" }: { filled: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path d={PATH} fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth={1.6} strokeLinejoin="round" />
    </svg>
  );
}

export default function Stars({ value, className = "h-3.5 w-3.5" }: { value: number; className?: string }) {
  const full = Math.round(value);
  return (
    <span className="inline-flex items-center gap-0.5 text-foreground" role="img" aria-label={`${value.toFixed(1)} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((i) => <Star key={i} filled={i <= full} className={className} />)}
    </span>
  );
}
