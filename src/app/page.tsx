// Home page: header + full-screen map of listings.
// Server Component: loads listings from the database before sending the page.
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import ListingsMap, { type MapListing } from "@/components/ListingsMap";

// Midtown Manhattan, for now. Step 4 will center on the user's office.
const NYC_CENTER: [number, number] = [-73.984, 40.7549];

export default async function Home() {
  const supabase = await createClient();

  // getClaims() verifies the token's signature, so this can't be faked with an edited cookie.
  const { data: auth } = await supabase.auth.getClaims();
  const userId = auth?.claims?.sub;
  const { data: profile } = userId
    ? await supabase.from("profiles").select("name").eq("id", userId).single()
    : { data: null };

  // RLS only returns active listings to the public anyway; the filter makes it explicit.
  const { data: listings, error } = await supabase
    .from("listings")
    .select(
      "id, address, price_monthly, bedrooms, bathrooms, property_type, square_feet, contact_name, contact_phone, contact_email, contact_website, price_history, lat, lng"
    )
    .eq("status", "active")
    .limit(1000);

  return (
    <div className="flex h-screen flex-col">
      <header className="flex items-center justify-between border-b border-gray-200 px-4 py-3 dark:border-gray-800">
        <div>
          <span className="text-lg font-semibold">ApartmentInsider</span>
          <span className="ml-3 text-sm text-gray-500">
            {listings ? `${listings.length} listings` : ""}
          </span>
        </div>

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
      </header>

      <main className="relative min-h-0 flex-1">
        {error ? (
          <p className="p-6 text-red-600">Couldn&apos;t load listings: {error.message}</p>
        ) : (
          <ListingsMap listings={(listings ?? []) as MapListing[]} center={NYC_CENTER} />
        )}
      </main>
    </div>
  );
}
