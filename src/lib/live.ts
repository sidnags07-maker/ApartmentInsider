// Names shared by the server (sends) and the browser (listens) for live updates.
// Kept in its own file so client code doesn't import server-only modules.
export const LIVE_CHANNEL = "listings";
export const AREA_REFRESHED = "area_refreshed";

export type AreaRefreshedMessage = { refreshId: string; lat: number; lng: number; radiusM: number };
export type Area = { lat: number; lng: number; radiusM: number };

// Do two circles on the map overlap? (Haversine = distance on a sphere.)
export function circlesOverlap(a: Area, b: Area) {
  const R = 6_371_000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  const distance = 2 * R * Math.asin(Math.sqrt(h));
  return distance < a.radiusM + b.radiusM;
}
