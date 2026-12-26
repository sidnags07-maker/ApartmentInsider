// The shape of a RentCast rental listing, based on a real NYC response
// (500 listings, Dec 2026). Fields marked optional were missing on some listings.

export type RentCastHistoryEntry = {
  event: string; // "Rental Listing"
  price: number;
  listingType: string;
  listedDate: string; // ISO date
  removedDate: string | null;
  daysOnMarket: number;
};

export type RentCastListing = {
  id: string; // e.g. "50-Murray-St,-Unit-811A,-New-York,-NY-10007"
  formattedAddress: string;
  addressLine1: string;
  addressLine2: string | null;
  city: string;
  state: string;
  zipCode: string;
  county: string;
  latitude: number;
  longitude: number;
  propertyType: string; // Apartment, Condo, Single Family, Townhouse
  bedrooms: number;
  bathrooms?: number | null;
  squareFootage?: number | null;
  status: string; // "Active"
  price: number;
  listingType: string;
  listedDate: string;
  removedDate: string | null;
  daysOnMarket: number;
  history?: Record<string, RentCastHistoryEntry>; // keyed by date
  listingAgent?: { name?: string; phone?: string; email?: string; website?: string };
  listingOffice?: { name?: string; phone?: string; email?: string; website?: string };
  mlsName?: string | null; // e.g. "RealtyMXNYC" (about 16% of NYC listings)
  mlsNumber?: string | null; // the listing's ID in that MLS
};
