// Mapbox Matrix API: drive / walk / bike times from many homes to one office in ONE request.
// SERVER ONLY (called from getCommutes).
import type { Leg, Mode, Point } from "./types";

const PROFILE: Partial<Record<Mode, string>> = {
  drive: "driving",
  walk: "walking",
  bike: "cycling",
};

// Mapbox allows 25 coordinates per request: 24 homes + the office.
export const MAPBOX_BATCH = 24;

export async function mapboxMatrix(mode: Mode, homes: Point[], office: Point): Promise<Leg[]> {
  const profile = PROFILE[mode];
  if (!profile) throw new Error(`Mapbox can't do mode "${mode}"`);
  if (homes.length === 0) return [];
  if (homes.length > MAPBOX_BATCH) throw new Error(`Max ${MAPBOX_BATCH} homes per request`);

  // Coordinates are lng,lat (x,y), same as GeoJSON. The office goes last.
  const coords = [...homes, office].map((p) => `${p.lng},${p.lat}`).join(";");
  const url = new URL(`https://api.mapbox.com/directions-matrix/v1/mapbox/${profile}/${coords}`);
  url.searchParams.set("sources", homes.map((_, i) => i).join(";")); // from each home...
  // Mapbox needs at least 2 matrix elements. With one home, also ask office->office
  // (a second destination, ignored below) so the request is valid.
  url.searchParams.set("destinations", homes.length === 1 ? "1;0" : String(homes.length)); // ...to the office
  url.searchParams.set("annotations", "duration,distance");
  url.searchParams.set("access_token", process.env.NEXT_PUBLIC_MAPBOX_TOKEN!);

  const res = await fetch(url, { cache: "no-store" });
  const data = await res.json();
  // Never put `url` in the error: it contains the token.
  if (!res.ok || data.code !== "Ok") throw new Error(`Mapbox matrix ${res.status} ${data.code ?? ""} ${data.message ?? ""}`);

  // durations[i][0] = seconds from home i to the office (null = no route)
  return homes.map((_, i) => {
    const seconds: number | null = data.durations[i][0];
    const meters: number | null = data.distances[i][0];
    return seconds == null || meters == null
      ? null
      : { minutes: Math.round(seconds / 60), meters: Math.round(meters) };
  });
}
