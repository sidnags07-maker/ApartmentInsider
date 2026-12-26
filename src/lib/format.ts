// Small display helpers shared by the map and the results list.

// 5160 -> "$5.2k", 950 -> "$950"
export function shortPrice(n: number) {
  return n >= 1000 ? `$${(n / 1000).toFixed(1)}k` : `$${n}`;
}

// 0 -> "Studio", 2 -> "2 bd", null -> null
export function bedsLabel(beds: number | null) {
  if (beds === 0) return "Studio";
  return beds != null ? `${beds} bd` : null;
}

export const METERS_PER_MILE = 1609.344;

// 1287 -> "0.8 mi", 40 -> "< 0.1 mi"
export function milesLabel(meters: number) {
  const mi = meters / METERS_PER_MILE;
  return mi < 0.05 ? "< 0.1 mi" : `${mi.toFixed(1)} mi`;
}

// How much lower the price is than its highest earlier asking price (0 if none).
export function priceDrop(current: number, history: { price: number }[] | null) {
  const highest = Math.max(current, ...(history ?? []).map((h) => h.price));
  return highest - current;
}

// 24 -> "24 min", 72 -> "1h 12m", 0 -> "< 1 min" (same building as the office)
export function minutesLabel(min: number) {
  if (min < 1) return "< 1 min";
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)}h ${min % 60}m`;
}

export const MODE_ICON = { drive: "🚗", transit: "🚇", walk: "🚶", bike: "🚲" } as const;
export const MODE_NAME = { drive: "drive", transit: "transit", walk: "walk", bike: "bike" } as const;

// Walking more than an hour isn't a real option, so don't clutter the card with it.
export const MAX_WALK_MINUTES = 60;
