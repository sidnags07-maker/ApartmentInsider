// Google Routes API (Compute Route Matrix): TRANSIT times from many homes to one office.
// SERVER ONLY: uses GOOGLE_MAPS_API_KEY, which must never reach the browser.
import type { Leg, Point } from "./types";

// Google allows at most 100 elements (homes x offices) per TRANSIT matrix request.
export const GOOGLE_BATCH = 100;

type Element = {
  originIndex?: number; // left out when it is 0 (protobuf default values are omitted)
  duration?: string; // "1234s"
  distanceMeters?: number;
  condition?: "ROUTE_EXISTS" | "ROUTE_NOT_FOUND";
};

const waypoint = (p: Point) => ({ waypoint: { location: { latLng: { latitude: p.lat, longitude: p.lng } } } });

export async function googleTransitMatrix(homes: Point[], office: Point): Promise<Leg[]> {
  const key = process.env.GOOGLE_MAPS_API_KEY;
  if (!key) throw new Error("Missing GOOGLE_MAPS_API_KEY");
  if (homes.length === 0) return [];
  if (homes.length > GOOGLE_BATCH) throw new Error(`Max ${GOOGLE_BATCH} homes per request`);

  const res = await fetch("https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix", {
    method: "POST",
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": key,
      // Field mask: ask only for what we use. Google bills by the fields you request.
      "X-Goog-FieldMask": "originIndex,duration,distanceMeters,condition",
    },
    body: JSON.stringify({
      origins: homes.map(waypoint),
      destinations: [waypoint(office)],
      travelMode: "TRANSIT",
      departureTime: nextWeekdayMorning(office.lng),
    }),
  });
  if (!res.ok) throw new Error(`Google Routes ${res.status}: ${(await res.text()).slice(0, 300)}`);

  const elements: Element[] = await res.json();
  const legs: Leg[] = homes.map(() => null);
  for (const e of elements) {
    if (e.condition === "ROUTE_EXISTS" && e.duration) {
      legs[e.originIndex ?? 0] = {
        minutes: Math.round(parseInt(e.duration, 10) / 60),
        meters: e.distanceMeters ?? 0,
      };
    }
  }
  return legs;
}

// Transit depends on the clock: 11pm Saturday is useless for an intern.
// Ask for the next weekday at 8:30am at the office. Time zone is estimated from
// longitude (15 degrees = 1 hour): NYC -74 -> UTC-5, SF -122 -> UTC-8.
// Daylight saving can make it off by an hour, which is fine for rush-hour estimates.
export function nextWeekdayMorning(lng: number, now = new Date()): string {
  const offsetHours = Math.round(lng / 15);
  const t = new Date(now);
  t.setUTCDate(t.getUTCDate() + 1);
  t.setUTCHours(8 - offsetHours, 30, 0, 0); // 8:30 local, written in UTC
  const localDay = () => new Date(t.getTime() + offsetHours * 3_600_000).getUTCDay();
  while (localDay() === 0 || localDay() === 6) t.setUTCDate(t.getUTCDate() + 1);
  return t.toISOString();
}
