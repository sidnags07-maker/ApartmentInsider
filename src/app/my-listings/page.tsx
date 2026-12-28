// /my-listings: the sublets you've posted, with their status and controls.
import Image from "next/image";
import Link from "next/link";
import EmptyState from "@/components/EmptyState";
import { HomeIcon } from "@/components/Icons";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import SiteHeader from "@/components/SiteHeader";
import OwnerControls from "@/components/OwnerControls";
import { photoUrl } from "@/lib/photos";
import { bedsLabel } from "@/lib/format";

export const metadata = { title: "My listings" };

export default async function MyListingsPage() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  const userId = auth?.claims?.sub;
  if (!userId) redirect("/login");

  const { data: listings } = await supabase
    .from("listings")
    .select("id, address, price_monthly, bedrooms, status, hidden, available_from, available_to, created_at, listing_photos (url, position)")
    .eq("owner_id", userId)
    .neq("status", "removed")
    .order("created_at", { ascending: false });

  return (
    <div className="min-h-screen">
      <SiteHeader />
      <main className="mx-auto max-w-3xl space-y-5 px-4 py-8">
        <div className="flex items-center justify-between gap-3">
          <h1 className="display text-3xl font-extrabold">My listings</h1>
          {listings?.length ? <Link href="/sublets/new" className="btn btn-secondary btn-sm">+ New sublet</Link> : null}
        </div>
        {!listings?.length && (
          <EmptyState icon={<HomeIcon className="h-6 w-6" />} title="You haven't posted anything yet"
            action={<Link href="/sublets/new" className="btn btn-primary">Post a sublet</Link>}>
            Leaving for the summer? List your place and interns moving to your city can message you.
          </EmptyState>
        )}
        <ul className="space-y-3">
          {listings?.map((l) => {
            const cover = [...(l.listing_photos ?? [])].sort((a, b) => a.position - b.position)[0];
            return (
              <li key={l.id} className="card flex gap-4 p-3">
                <div className="relative h-24 w-32 shrink-0 overflow-hidden rounded-lg bg-surface">
                  {cover && <Image src={photoUrl(cover.url)} alt="" fill sizes="128px" className="object-cover" />}
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2">
                    <Link href={`/listings/${l.id}`} className="font-semibold hover:underline">
                      ${l.price_monthly.toLocaleString()}/mo · {bedsLabel(l.bedrooms)}
                    </Link>
                    <span className={`badge ${l.hidden ? "bg-amber-100 text-amber-900" : l.status === "active" ? "bg-emerald-100 text-emerald-800" : "bg-surface text-muted ring-1 ring-border"}`}>
                      {l.hidden ? "Hidden: under review" : l.status === "active" ? "Live" : "Rented"}
                    </span>
                  </div>
                  <p className="truncate text-sm text-muted">{l.address}</p>
                  <p className="text-xs text-muted">{l.available_from} to {l.available_to}</p>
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
