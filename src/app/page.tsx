// Home page: header + search bar + results list + map.
// Server Component: reads the search from the URL, queries the database, then sends the page.
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import SearchBar from "@/components/SearchBar";
import SearchResults from "@/components/SearchResults";
import type { MapListing, Office } from "@/components/ListingsMap";
import { METERS_PER_MILE } from "@/lib/format";

// Default view before anyone searches: Midtown Manhattan, 5 miles.
const DEFAULT_CENTER = { lat: 40.7549, lng: -73.984 };
const DEFAULT_RADIUS_MI = 5;

type SearchParams = Promise<{ [key: string]: string | string[] | undefined }>;

// URL values are untrusted text: parse them and reject anything weird.
function num(value: string | string[] | undefined, min: number, max: number): number | null {
  if (typeof value !== "string" || value.trim() === "") return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
}

export default async function Home({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  const lat = num(sp.lat, -90, 90);
  const lng = num(sp.lng, -180, 180);
  const hasOffice = lat != null && lng != null;
  const address = hasOffice && typeof sp.address === "string" ? sp.address : "";
  const radiusMi = num(sp.radius, 0.5, 10) ?? (hasOffice ? 3 : DEFAULT_RADIUS_MI);
  const maxPrice = num(sp.maxPrice, 1, 1_000_000);
  const minBeds = num(sp.minBeds, 0, 10);

  const center = hasOffice ? { lat, lng } : DEFAULT_CENTER;
  const radiusM = Math.round(radiusMi * METERS_PER_MILE);

  const supabase = await createClient();

  // getClaims() verifies the token's signature, so this can't be faked with an edited cookie.
  const { data: auth } = await supabase.auth.getClaims();
  const userId = auth?.claims?.sub;
  const { data: profile } = userId
    ? await supabase.from("profiles").select("name").eq("id", userId).single()
    : { data: null };

  // PostGIS search in the database: within the radius, matching filters, closest first.
  const { data: listings, error } = await supabase.rpc("search_listings", {
    p_lat: center.lat,
    p_lng: center.lng,
    p_radius_m: radiusM,
    p_max_price: maxPrice,
    p_min_beds: minBeds,
  });

  const office: Office | null = hasOffice ? { lat, lng, radiusM } : null;

  return (
    <div className="flex h-screen flex-col">
      <header className="space-y-3 border-b border-gray-200 px-4 py-3 dark:border-gray-800">
        <div className="flex items-center justify-between">
          <span className="text-lg font-semibold">ApartmentInsider</span>
          {userId ? (
            <div className="flex items-center gap-3 text-sm">
              <span className="text-gray-500">{profile?.name ?? auth?.claims?.email}</span>
              <form action="/auth/signout" method="post">
                <button className="rounded-md border border-gray-300 px-3 py-1">Log out</button>
              </form>
            </div>
          ) : (
            <Link
              href="/login"
              className="rounded-md bg-black px-3 py-1.5 text-sm text-white dark:bg-white dark:text-black"
            >
              Log in
            </Link>
          )}
        </div>

        {/* key: reset the form's state whenever the URL's search changes */}
        <SearchBar
          key={JSON.stringify(sp)}
          initial={{
            address,
            lat: hasOffice ? lat : null,
            lng: hasOffice ? lng : null,
            radius: radiusMi,
            maxPrice,
            minBeds,
          }}
        />
      </header>

      <main className="min-h-0 flex-1">
        {error ? (
          <p className="p-6 text-red-600">Couldn&apos;t load listings: {error.message}</p>
        ) : (
          <SearchResults
            listings={(listings ?? []) as MapListing[]}
            center={[center.lng, center.lat]}
            office={office}
          />
        )}
      </main>
    </div>
  );
}
