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

export const MODE_NAME = { drive: "drive", transit: "transit", walk: "walk", bike: "bike" } as const;

// Walking more than an hour isn't a real option, so don't clutter the card with it.
export const MAX_WALK_MINUTES = 60;

// RentCast gives no link to the actual listing, and it's often not on Zillow
// (Zillow then silently opens a DIFFERENT unit). A web search for the exact street
// address + unit finds it on whichever site has it (Realtor.com, StreetEasy, Zillow...).
// "826 9th Ave, Apt 2RS, New York, NY 10019" -> "826 9th Ave" "2RS" New York NY 10019 for rent
// With an MLS number (the listing's ID in the agents' database) the search adds it,
// which pins down this exact listing: "826 9th Ave" "2RS" "22416966" ...
export function findListingUrl(address: string, mlsNumber?: string | null) {
  const parts = address.split(",").map((p) => p.trim());
  const street = parts[0];
  const unitPart = parts.find((p, i) => i > 0 && /^(?:(?:apt|unit|ste|suite|fl)\b|#)/i.test(p));
  const unit = unitPart?.replace(/^(apt|unit|ste|suite|fl)\.?\s*|^#\s*/i, "");
  const rest = parts.filter((p, i) => i > 0 && p !== unitPart).join(" ");
  const mls = mlsNumber?.replace(/["\s]/g, "");
  const q = [`"${street}"`, unit && `"${unit}"`, mls && `"${mls}"`, rest, "for rent"].filter(Boolean).join(" ");
  return `https://www.google.com/search?q=${encodeURIComponent(q)}`;
}
