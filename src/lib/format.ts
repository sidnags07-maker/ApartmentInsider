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

// 1287 -> "0.8 mi"
export function milesLabel(meters: number) {
  return `${(meters / METERS_PER_MILE).toFixed(1)} mi`;
}

// How much lower the price is than its highest earlier asking price (0 if none).
export function priceDrop(current: number, history: { price: number }[] | null) {
  const highest = Math.max(current, ...(history ?? []).map((h) => h.price));
  return highest - current;
}
