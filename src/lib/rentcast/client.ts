// Talks to the RentCast API. Every call here costs 1 request from the monthly quota.
import type { RentCastListing } from "./types";

const BASE_URL = "https://api.rentcast.io/v1";
export const PAGE_SIZE = 500; // RentCast's max per request

export async function fetchRentalsPage(params: {
  lat: number;
  lng: number;
  radiusMiles: number;
  offset?: number;
}): Promise<RentCastListing[]> {
  const key = process.env.RENTCAST_API_KEY;
  if (!key) throw new Error("Missing RENTCAST_API_KEY");

  const url = new URL(`${BASE_URL}/listings/rental/long-term`);
  url.searchParams.set("latitude", String(params.lat));
  url.searchParams.set("longitude", String(params.lng));
  url.searchParams.set("radius", String(params.radiusMiles));
  url.searchParams.set("status", "Active");
  url.searchParams.set("limit", String(PAGE_SIZE));
  url.searchParams.set("offset", String(params.offset ?? 0));

  const res = await fetch(url, {
    headers: { "X-Api-Key": key, Accept: "application/json" },
  });
  if (!res.ok) {
    throw new Error(`RentCast ${res.status}: ${await res.text()}`);
  }
  return (await res.json()) as RentCastListing[];
}
