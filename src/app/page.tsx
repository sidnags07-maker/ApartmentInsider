// Home page: header + search bar + results list + map.
// Server Component: reads the search from the URL, queries the database, then sends the page.
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import SearchBar from "@/components/SearchBar";
import SearchResults from "@/components/SearchResults";
import type { MapListing, Office } from "@/components/ListingsMap";
import { METERS_PER_MILE } from "@/lib/format";
import { COMMUTE_LIMIT, getCommutes, modesFor } from "@/lib/commute/getCommutes";
import type { Mode } from "@/lib/commute/types";
import { getAreaStatus } from "@/lib/rentcast/refresh";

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
    ? await supabase.from("profiles").select("name, has_car").eq("id", userId).single()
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

  // Is our saved copy of this area older than 24 h? (Cheap database check, no API call.)
  // If so the page still shows the saved listings now, and the browser asks for a refresh.
  const areaStatus = office ? await getAreaStatus(office.lat, office.lng, office.radiusM) : "fresh";

  // Car: the URL wins (?car=1 / ?car=0), otherwise use the profile setting.
  const hasCar = sp.car === "1" ? true : sp.car === "0" ? false : Boolean(profile?.has_car);
  const primaryMode: Mode = hasCar ? "drive" : "transit";
  const sort = sp.sort === "distance" ? "distance" : "commute";

  // Commute times cost API calls, so only for logged-in users and only the closest results.
  // (Anyone could otherwise run up our bill by scripting searches.)
  let results = (listings ?? []) as MapListing[];
  const canCommute = Boolean(office && userId && results.length > 0);
  if (canCommute) {
    const closest = results.slice(0, COMMUTE_LIMIT);
    const commutes = await getCommutes(closest, { lat: lat!, lng: lng! }, modesFor(hasCar));
    results = results.map((l) => (commutes.has(l.id) ? { ...l, commute: commutes.get(l.id) } : l));

    if (sort === "commute") {
      // Fastest primary commute first. Listings without a time keep their distance order, after.
      const time = (l: MapListing) => l.commute?.[primaryMode]?.minutes ?? Infinity;
      results = results
        .map((l, i) => ({ l, i }))
        .sort((a, b) => time(a.l) - time(b.l) || a.i - b.i)
        .map(({ l }) => l);
    }
  }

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
            hasCar,
            sort,
          }}
        />
      </header>

      <main className="min-h-0 flex-1">
        {error ? (
          <p className="p-6 text-red-600">Couldn&apos;t load listings: {error.message}</p>
        ) : (
          <SearchResults
            listings={results}
            center={[center.lng, center.lat]}
            office={office}
            primaryMode={primaryMode}
            area={{ lat: center.lat, lng: center.lng, radiusM }}
            needsRefresh={areaStatus !== "fresh"}
            loggedIn={Boolean(userId)}
            commuteNote={
              !office ? null
              : !userId ? "Log in to see commute times."
              : sort === "commute" ? `fastest ${hasCar ? "drive" : "transit"} first (closest ${COMMUTE_LIMIT} checked)`
              : "closest first"
            }
          />
        )}
      </main>
    </div>
  );
}
