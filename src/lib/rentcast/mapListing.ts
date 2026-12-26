// Converts one RentCast listing into a row for our `listings` table.
// A pure function (no network, no database), so it's easy to test.
import type { RentCastListing } from "./types";

export type ListingRow = {
  source: "rentcast";
  external_id: string;
  address: string;
  city: string;
  state: string;
  zip: string | null;
  location: string; // PostGIS accepts text like "SRID=4326;POINT(lng lat)"
  price_monthly: number;
  bedrooms: number | null;
  bathrooms: number | null;
  property_type: string | null;
  square_feet: number | null;
  listed_date: string | null;
  contact_name: string | null;
  contact_phone: string | null;
  contact_email: string | null;
  contact_website: string | null; // the brokerage (office) website
  agent_website: string | null;
  office_name: string | null;
  mls_number: string | null;
  mls_name: string | null;
  price_history: { date: string; price: number }[] | null;
  status: "active";
  last_synced_at: string;
};

export function mapListing(r: RentCastListing, syncedAt: string): ListingRow | null {
  // Skip anything we can't put on a map or price.
  if (r.latitude == null || r.longitude == null || !r.price || r.price <= 0) {
    return null;
  }

  const history = r.history
    ? Object.values(r.history)
        .map((h) => ({ date: h.listedDate.slice(0, 10), price: h.price }))
        .sort((a, b) => a.date.localeCompare(b.date))
    : null;

  return {
    source: "rentcast",
    external_id: r.id,
    address: r.formattedAddress,
    city: r.city,
    state: r.state,
    zip: r.zipCode ?? null,
    // Note: POINT takes LONGITUDE first, then latitude (x, y).
    location: `SRID=4326;POINT(${r.longitude} ${r.latitude})`,
    price_monthly: Math.round(r.price),
    bedrooms: r.bedrooms ?? null,
    bathrooms: r.bathrooms ?? null,
    property_type: r.propertyType ?? null,
    square_feet: r.squareFootage && r.squareFootage > 0 ? r.squareFootage : null,
    listed_date: r.listedDate ? r.listedDate.slice(0, 10) : null,
    contact_name: r.listingAgent?.name ?? r.listingOffice?.name ?? null,
    contact_phone: r.listingAgent?.phone ?? null,
    contact_email: r.listingAgent?.email ?? null,
    contact_website: r.listingOffice?.website ?? null,
    agent_website: r.listingAgent?.website ?? null,
    office_name: r.listingOffice?.name ?? null,
    mls_number: r.mlsNumber?.trim() || null,
    mls_name: r.mlsName?.trim() || null,
    price_history: history && history.length > 0 ? history : null,
    status: "active",
    last_synced_at: syncedAt,
  };
}
