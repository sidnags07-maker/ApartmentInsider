// /my-listings: the sublets you've posted, with their status and controls.
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import SiteHeader from "@/components/SiteHeader";
import OwnerControls from "@/components/OwnerControls";
import { photoUrl } from "@/lib/photos";
import { bedsLabel } from "@/lib/format";

export default async function MyListingsPage() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  const userId = auth?.claims?.sub;
  if (!userId) redirect("/login");

  const { data: listings } = await supabase
    .from("listings")
    .select("id, address, price_monthly, bedrooms, status, available_from, available_to, created_at, listing_photos (url, position)")
    .eq("owner_id", userId)
    .neq("status", "removed")
    .order("created_at", { ascending: false });

  return (
    <div className="min-h-screen">
      <SiteHeader />
      <main className="mx-auto max-w-3xl space-y-4 p-6">
        <h1 className="text-2xl font-semibold">My listings</h1>
        {!listings?.length && (
          <p className="text-gray-500">
            You haven&apos;t posted anything yet. <Link href="/sublets/new" className="text-blue-600 hover:underline">Post a sublet</Link>
          </p>
        )}
        <ul className="space-y-3">
          {listings?.map((l) => {
            const cover = [...(l.listing_photos ?? [])].sort((a, b) => a.position - b.position)[0];
            return (
              <li key={l.id} className="flex gap-4 rounded-md border border-gray-200 p-3 dark:border-gray-800">
                <div className="relative h-24 w-32 shrink-0 overflow-hidden rounded bg-gray-100 dark:bg-gray-900">
                  {cover && <Image src={photoUrl(cover.url)} alt="" fill sizes="128px" className="object-cover" />}
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2">
                    <Link href={`/listings/${l.id}`} className="font-semibold hover:underline">
                      ${l.price_monthly.toLocaleString()}/mo · {bedsLabel(l.bedrooms)}
                    </Link>
                    <span className={`rounded px-2 py-0.5 text-xs ${l.status === "active" ? "bg-green-100 text-green-800" : "bg-gray-200 text-gray-700"}`}>
                      {l.status === "active" ? "Live" : "Rented"}
                    </span>
                  </div>
                  <p className="truncate text-sm text-gray-500">{l.address}</p>
                  <p className="text-xs text-gray-500">{l.available_from} to {l.available_to}</p>
                  <OwnerControls id={l.id} status={l.status} />
                </div>
              </li>
            );
          })}
        </ul>
      </main>
    </div>
  );
}
